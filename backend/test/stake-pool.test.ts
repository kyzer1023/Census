import assert from "node:assert/strict";
import { test } from "node:test";
import { parseConfig } from "../src/config.ts";
import { createServices } from "../src/tools/services.ts";

const pool = "pyZMBjpWsVjKANAYK5mpNbKiws2krjRPZ2N2UYCSnbP";
const program = "SP12tWFxD9oJsVWNavTTBZvMbA6gkAmxtVgxdqvyvhY";
const list = "6rVhWZ2JnWd8L7Ar7mJTSBAvDSixpuNSiLYrMMnyDm3d";
const reserve = "11111111111111111111111111111112";
const stakeProgram = "Stake11111111111111111111111111111111111111";
const mint = "sctmB7GPi5L2Q5G9tUSzXvhZ4YiDMEGcRov9KfArQpx";
const sol = 1_000_000_000n;

function poolBytes() {
  const bytes = Buffer.alloc(611);
  bytes[0] = 1;
  bytes.write("56f857fd1d7d9ccf8288bdb202ea167dc7d23dcb6b66176b8a05211f0f6cef48", 98, "hex");
  bytes[161] = 1;
  bytes.write("0cf79fc96a3cb737b7acd5482f9c403745a4a642f78f9e36722722f0bf235391", 162, "hex");
  bytes.writeBigUInt64LE(60n * sol, 258);
  bytes.writeBigUInt64LE(48n * sol, 266);
  bytes.writeBigUInt64LE(999n, 274);
  return bytes;
}

function listBytes() {
  const bytes = Buffer.alloc(9 + 12 * 73);
  bytes[0] = 2;
  bytes.writeUInt32LE(12, 1);
  bytes.writeUInt32LE(12, 5);
  const stakes = [0n, 5n, 1n, 12n, 4n, 1n, 10n, 5n, 1n, 9n, 1n, 1n];
  stakes.forEach((stake, index) => {
    const offset = 9 + 73 * index;
    const transient = index === 3 ? 2n : 0n;
    bytes.writeBigUInt64LE((stake - transient) * sol, offset);
    bytes.writeBigUInt64LE(transient * sol, offset + 8);
    bytes[offset + 40] = index === 2 ? 1 : 0;
    bytes.fill(index + 1, offset + 41, offset + 73);
  });
  return bytes;
}

function account(bytes: Buffer, owner = program) {
  return { owner, data: [bytes.toString("base64"), "base64"] };
}

function rpcResponse(value: unknown) {
  return Response.json({ jsonrpc: "2.0", id: 1, result: { context: { slot: 1234 }, value } });
}

function solanaFetch(
  poolAccount = account(poolBytes()),
  listAccount = account(listBytes()),
  reserveAccount = { owner: stakeProgram, lamports: 10_000_000_000 },
): typeof fetch {
  return async (_input, init) => {
    const { method, params } = JSON.parse(String(init?.body));
    if (method === "getEpochInfo") return Response.json({ jsonrpc: "2.0", id: 1, result: { absoluteSlot: 1235, epoch: 999 } });
    return rpcResponse(method === "getAccountInfo"
      ? poolAccount
      : [poolAccount, listAccount, reserveAccount].slice(0, params[0].length));
  };
}

test("decodes the pool and ranks validators using active plus transient lamports", async () => {
  const requests: unknown[] = [];
  const fetch = solanaFetch();
  const sources = createServices(parseConfig({}), {
    fetch: async (url, options) => {
      requests.push(JSON.parse(String(options?.body)));
      return fetch(url, options);
    },
  });
  const result = await sources.pool(pool);
  assert.deepEqual(requests, [
    {
      jsonrpc: "2.0", id: 1, method: "getAccountInfo",
      params: [pool, { encoding: "base64", commitment: "finalized" }],
    },
    {
      jsonrpc: "2.0", id: 1, method: "getMultipleAccounts",
      params: [[pool, list, reserve], { encoding: "base64", commitment: "finalized", minContextSlot: 1234 }],
    },
    { jsonrpc: "2.0", id: 1, method: "getEpochInfo", params: [{ commitment: "finalized", minContextSlot: 1234 }] },
  ]);
  assert.equal(result.status, "ok");
  const { data } = result;
  assert.equal(data.scope, "pool_wide");
  assert.equal(data.programId, program);
  assert.equal(data.validatorListAddress, list);
  assert.equal(data.poolMint, mint);
  assert.equal(data.lastUpdateEpoch, 999);
  assert.equal(data.currentEpoch, 999);
  assert.equal(data.epochStatus, "current");
  assert.equal(data.epochInfoSlot, 1235);
  assert.equal(data.slot, 1234);
  assert.equal(data.validatorStakeLamports, "50000000000");
  assert.equal(data.reserveLamports, 10_000_000_000);
  assert.equal(data.totalPoolSol, 60);
  assert.equal(data.poolTokenSupply, 48);
  assert.equal(data.solPerPoolToken, 1.25);
  assert.equal(data.validatorStakeSol, 50);
  assert.equal(data.reserveSol, 10);
  assert.equal(data.validatorCount, 12);
  assert.equal(data.activeValidatorCount, 10);
  assert.equal(data.concentration.topValidatorShare, 0.24);
  assert.equal(data.concentration.top5Share, 0.82);
  assert.ok(Math.abs(data.concentration.hhi - 0.1584) < 1e-12);
  assert.deepEqual(data.topValidators.map(({ stakeSol }) => stakeSol), [12, 10, 9, 5, 5, 4, 1, 1, 1, 1]);
  assert.equal(data.topValidators[0].share, 0.24);
  assert.ok(data.topValidators[0].explorerUrl.endsWith(data.topValidators[0].voteAccount));
});

test("a rejected epoch minimum falls back to the RPC's finalized epoch and preserves its separate slot", async () => {
  const config = parseConfig({});
  const fetch = solanaFetch();
  for (const [epoch, slotIndex, status] of [
    [999, 96, "current"], [999, 97, "unavailable"], [999, 98, "unavailable"],
    [999, undefined, "unavailable"], [1000, 97, "lagging"],
  ] as const) {
    const sources = createServices(config, { fetch: async (input, init) => {
      const { method, params } = JSON.parse(String(init?.body));
      if (method !== "getEpochInfo") return fetch(input, init);
      if (params[0].minContextSlot !== undefined) {
        return Response.json({ jsonrpc: "2.0", id: 1, error: { code: -32016, message: "Minimum context slot not reached" } });
      }
      assert.deepEqual(params, [{ commitment: "finalized" }]);
      return Response.json({ jsonrpc: "2.0", id: 1, result: { absoluteSlot: 1231, epoch, slotIndex, slotsInEpoch: 100 } });
    } });
    const result = await sources.pool(pool);
    assert.equal(result.status, "ok");
    assert.equal(result.data.epochStatus, status);
    assert.equal(result.data.currentEpoch, epoch);
    assert.equal(result.data.epochInfoSlot, 1231);
    assert.equal(result.data.slot, 1234);
  }
});

test("per-validator stake records reproduce all pool concentration inputs", async () => {
  const result = await createServices(parseConfig({}), { fetch: solanaFetch() }).pool(pool);
  assert.equal(result.status, "ok");
  const { validatorStakes, concentration } = result.data;
  assert.equal(validatorStakes.length, 12);
  assert.deepEqual(validatorStakes.find(row => row.voteAccount === result.data.topValidators[0].voteAccount), {
    voteAccount: result.data.topValidators[0].voteAccount, activeLamports: "10000000000", transientLamports: "2000000000", status: 0,
  });
  assert.equal(validatorStakes.filter(row => row.status === 1).length, 1);
  const stakes = validatorStakes.map(row => BigInt(row.activeLamports) + BigInt(row.transientLamports))
    .sort((left, right) => left > right ? -1 : left < right ? 1 : 0);
  const total = Number(stakes.reduce((sum, stake) => sum + stake, 0n));
  const shares = stakes.map(stake => Number(stake) / total);
  assert.equal(concentration.topValidatorShare, shares[0]);
  assert.ok(Math.abs(concentration.top5Share - shares.slice(0, 5).reduce((sum, share) => sum + share, 0)) < 1e-12);
  assert.equal(concentration.hhi, shares.reduce((sum, share) => sum + share ** 2, 0));
});

test("reads the reserve balance when updated validator stake exceeds the recorded pool total", async () => {
  const validators = listBytes();
  validators.writeBigUInt64LE(11n * sol, 9);
  const fetch = solanaFetch(undefined, account(validators), { owner: stakeProgram, lamports: 10_125_000_000 });
  const result = await createServices(parseConfig({}), { fetch }).pool(pool);
  assert.equal(result.status, "ok");
  assert.equal(result.data.validatorStakeSol, 61);
  assert.equal(result.data.totalPoolSol, 60);
  assert.equal(result.data.reserveSol, 10.125);
});

test("rejects invalid pool, validator list, and reserve accounts", async () => {
  const wrongTag = poolBytes();
  wrongTag[0] = 2;
  const wrongListTag = listBytes();
  wrongListTag[0] = 1;
  const cases = [
    solanaFetch(account(poolBytes(), "11111111111111111111111111111111")),
    solanaFetch(account(wrongTag)),
    solanaFetch(undefined, account(listBytes(), "SPoo1Ku8WFXoNDMHPsrGSTSG1Y47rzgn41SLUNakuHy")),
    solanaFetch(undefined, account(wrongListTag)),
    solanaFetch(undefined, undefined, { owner: program, lamports: 10_000_000_000 }),
  ];
  for (const fetch of cases) {
    const result = await createServices(parseConfig({}), { fetch }).pool(pool);
    assert.equal(result.status, "unavailable");
    assert.equal(result.error.code, "invalid_response");
  }
});

test("one deadline also aborts the second Solana RPC read", async () => {
  const signals: (AbortSignal | null | undefined)[] = [];
  const sources = createServices(parseConfig({}), {
    fetch: (_input, init) => {
      signals.push(init?.signal);
      if (signals.length === 1) return Promise.resolve(rpcResponse(account(poolBytes())));
      return new Promise(() => {});
    },
    timeoutMs: 20,
  });
  const result = await sources.pool(pool);
  assert.equal(result.status, "unavailable");
  assert.equal(result.error.code, "timeout");
  assert.equal(signals.length, 2);
  assert.equal(signals[0], signals[1]);
  assert.ok(signals[1]?.aborted);
});

test("the Solana cache is independent of the quote cache and expires after five minutes", async () => {
  let time = 0;
  let rpcCalls = 0;
  let quoteCalls = 0;
  const fetch = solanaFetch();
  const sources = createServices(parseConfig({}), {
    fetch: (url, init) => {
      if (String(url).includes("coingecko.com")) {
        quoteCalls += 1;
        return Promise.resolve(new Response(null, { status: 429 }));
      }
      rpcCalls += 1;
      return fetch(url, init);
    },
    now: () => time,
  });
  const [first, duplicate, rateLimited] = await Promise.all([
    sources.pool(pool), sources.pool(pool), sources.gecko.price(),
  ]);
  assert.equal(first.status, "ok");
  assert.deepEqual(duplicate, first);
  assert.equal(rateLimited.status, "unavailable");
  assert.equal(rpcCalls, 3);
  time = 299_999;
  assert.deepEqual(await sources.pool(pool), first);
  assert.equal((await sources.gecko.price()).status, "unavailable");
  assert.equal(quoteCalls, 2);
  assert.equal(rpcCalls, 3);
  time += 1;
  const updated = await sources.pool(pool);
  assert.equal(updated.status, "ok");
  assert.notEqual(updated.fetchedAt, first.fetchedAt);
  assert.equal(rpcCalls, 6);
});

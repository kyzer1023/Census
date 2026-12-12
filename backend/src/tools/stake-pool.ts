import type { Config } from "../config.ts";
import { fetchJson, isRecord, readLive, SourceError } from "./live.ts";
import type { LiveDependencies } from "./live.ts";
import { encodePublicKey } from "./solana-addresses.ts";

const stakePoolPrograms = new Set([
  "SPoo1Ku8WFXoNDMHPsrGSTSG1Y47rzgn41SLUNakuHy",
  "SP12tWFxD9oJsVWNavTTBZvMbA6gkAmxtVgxdqvyvhY",
  "SPMBzsVUuoHA4Jm6KunbsotaahvVikZs1JyTW6iJvbn",
]);
const stakeProgramId = "Stake11111111111111111111111111111111111111";
const lamportsPerSol = 1_000_000_000;
const explorer = "https://solana.fm/address/";

class RpcError extends SourceError {
  readonly rpcCode: unknown;
  constructor(rpcCode: unknown) {
    super(rpcCode === 429 ? "rate_limited" : "http_error");
    this.rpcCode = rpcCode;
  }
}

function accountBytes(account: unknown, programId: string): Buffer {
  if (!isRecord(account) || account.owner !== programId || !Array.isArray(account.data)) {
    throw new SourceError("invalid_response");
  }
  const [encoded, encoding] = account.data;
  if (typeof encoded !== "string" || encoding !== "base64") {
    throw new SourceError("invalid_response");
  }
  const bytes = Buffer.from(encoded, "base64");
  if (bytes.toString("base64") !== encoded) throw new SourceError("invalid_response");
  return bytes;
}

function decodePool(account: unknown) {
  const programId = isRecord(account) ? account.owner : undefined;
  if (typeof programId !== "string" || !stakePoolPrograms.has(programId)) {
    throw new SourceError("invalid_response");
  }
  const bytes = accountBytes(account, programId);
  if (bytes.length < 282 || bytes[0] !== 1) throw new SourceError("invalid_response");

  // Borsh starts with the account tag, three pubkeys, and the withdrawal bump.
  const validatorListAddress = encodePublicKey(bytes.subarray(98, 130));
  const reserveStakeAddress = encodePublicKey(bytes.subarray(130, 162));
  const poolMint = encodePublicKey(bytes.subarray(162, 194));
  const totalLamports = bytes.readBigUInt64LE(258);
  const tokenSupply = bytes.readBigUInt64LE(266);
  const lastUpdateEpoch = Number(bytes.readBigUInt64LE(274));
  if (tokenSupply === 0n || !Number.isSafeInteger(lastUpdateEpoch)) {
    throw new SourceError("invalid_response");
  }
  return { programId, validatorListAddress, reserveStakeAddress, poolMint, totalLamports, tokenSupply, lastUpdateEpoch };
}

function decodeValidators(bytes: Buffer) {
  // Borsh encodes tag, capacity, and vector length before the 73-byte records.
  if (bytes.length < 9 || bytes[0] !== 2) throw new SourceError("invalid_response");
  const count = bytes.readUInt32LE(5);
  if (count > bytes.readUInt32LE(1) || 9 + count * 73 > bytes.length) {
    throw new SourceError("invalid_response");
  }

  return Array.from({ length: count }, (_, index) => {
    const offset = 9 + index * 73;
    const activeLamports = bytes.readBigUInt64LE(offset);
    const transientLamports = bytes.readBigUInt64LE(offset + 8);
    return {
      voteAccount: encodePublicKey(bytes.subarray(offset + 41, offset + 73)),
      activeLamports,
      transientLamports,
      lamports: activeLamports + transientLamports,
      status: bytes[offset + 40],
    };
  });
}

export async function readStakePool(
  { solanaRpcUrl, stakePoolAddress }: Pick<Config, "solanaRpcUrl" | "stakePoolAddress">,
  deps: LiveDependencies,
) {
  const rpc = async (method: string, params: unknown[], signal: AbortSignal) => {
    const payload = await fetchJson(deps.fetch, solanaRpcUrl, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params }),
      signal,
    });
    if (!isRecord(payload) || payload.jsonrpc !== "2.0" || payload.id !== 1) {
      throw new SourceError("invalid_response");
    }
    if (isRecord(payload.error)) {
      throw new RpcError(payload.error.code);
    }
    return payload.result;
  };
  const reading = await readLive(async (signal) => {
    const accountRead = async (method: string, params: unknown[]) => {
      const result = await rpc(method, params, signal);
      const slot = isRecord(result) && isRecord(result.context) ? result.context.slot : undefined;
      if (!isRecord(result) || typeof slot !== "number" || !Number.isSafeInteger(slot) || slot < 0) {
        throw new SourceError("invalid_response");
      }
      return { slot, value: result.value };
    };

    const options = { encoding: "base64", commitment: "finalized" };
    const firstRead = await accountRead("getAccountInfo", [stakePoolAddress, options]);
    const { validatorListAddress, reserveStakeAddress } = decodePool(firstRead.value);

    // Read the pool again so the balances and validator list come from one RPC slot.
    const accounts = await accountRead("getMultipleAccounts", [
      [stakePoolAddress, validatorListAddress, reserveStakeAddress],
      { ...options, minContextSlot: firstRead.slot },
    ]);
    if (accounts.slot < firstRead.slot || !Array.isArray(accounts.value) || accounts.value.length !== 3) {
      throw new SourceError("invalid_response");
    }
    const [poolAccount, listAccount, reserveAccount] = accounts.value;
    const pool = decodePool(poolAccount);
    if (pool.validatorListAddress !== validatorListAddress || pool.reserveStakeAddress !== reserveStakeAddress) {
      throw new SourceError("invalid_response");
    }
    if (!isRecord(reserveAccount) || reserveAccount.owner !== stakeProgramId
      || typeof reserveAccount.lamports !== "number" || !Number.isSafeInteger(reserveAccount.lamports)
      || reserveAccount.lamports < 0) {
      throw new SourceError("invalid_response");
    }
    const validators = decodeValidators(accountBytes(listAccount, pool.programId));
    const totalStake = validators.reduce((sum, validator) => sum + validator.lamports, 0n);
    if (totalStake === 0n) throw new SourceError("invalid_response");

    const stakeShare = (lamports: bigint) => Number(lamports) / Number(totalStake);
    const ranked = validators.sort((a, b) => Number(b.lamports - a.lamports));
    const top5Stake = ranked.slice(0, 5).reduce((sum, validator) => sum + validator.lamports, 0n);
    return {
      scope: "pool_wide",
      poolAddress: stakePoolAddress,
      poolMint: pool.poolMint,
      validatorListAddress,
      reserveStakeAddress,
      programId: pool.programId,
      lastUpdateEpoch: pool.lastUpdateEpoch,
      slot: accounts.slot,
      totalPoolSol: Number(pool.totalLamports) / lamportsPerSol,
      poolTokenSupply: Number(pool.tokenSupply) / lamportsPerSol,
      solPerPoolToken: Number(pool.totalLamports) / Number(pool.tokenSupply),
      validatorStakeSol: Number(totalStake) / lamportsPerSol,
      validatorStakeLamports: totalStake.toString(),
      reserveSol: reserveAccount.lamports / lamportsPerSol,
      reserveLamports: reserveAccount.lamports,
      validatorCount: ranked.length,
      activeValidatorCount: ranked.filter(({ status, lamports }) => status === 0 && lamports > 0n).length,
      validatorStakes: ranked.map(({ voteAccount, activeLamports, transientLamports, status }) => ({
        voteAccount, activeLamports: activeLamports.toString(), transientLamports: transientLamports.toString(), status,
      })),
      concentration: {
        topValidatorShare: stakeShare(ranked[0].lamports),
        top5Share: stakeShare(top5Stake),
        hhi: ranked.reduce((sum, { lamports }) => sum + stakeShare(lamports) ** 2, 0),
      },
      topValidators: ranked.slice(0, 10).map(({ voteAccount, lamports }) => ({
        voteAccount,
        stakeSol: Number(lamports) / lamportsPerSol,
        share: stakeShare(lamports),
        explorerUrl: explorer + voteAccount,
      })),
      links: {
        pool: explorer + stakePoolAddress,
        mint: explorer + pool.poolMint,
        sanctum: "https://app.sanctum.so/explore/dfdvSOL",
      },
    };
  }, deps);
  if (reading.status !== "ok") return reading;

  const { slot, lastUpdateEpoch } = reading.data;
  const epochInfo = await readLive(async (signal) => {
    let minimum = slot;
    let result: unknown;
    try {
      result = await rpc("getEpochInfo", [{ commitment: "finalized", minContextSlot: slot }], signal);
    } catch (error) {
      if (!(error instanceof RpcError) || error.rpcCode !== -32016) throw error;
      minimum = 0;
      result = await rpc("getEpochInfo", [{ commitment: "finalized" }], signal);
    }
    if (!isRecord(result) || typeof result.epoch !== "number" || !Number.isSafeInteger(result.epoch) ||
      result.epoch < lastUpdateEpoch || typeof result.absoluteSlot !== "number" ||
      !Number.isSafeInteger(result.absoluteSlot) || result.absoluteSlot < minimum) throw new SourceError("invalid_response");
    const { absoluteSlot, epoch, slotIndex, slotsInEpoch } = result;
    const coversPoolSlot = absoluteSlot >= slot ||
      (typeof slotIndex === "number" && Number.isSafeInteger(slotIndex) && slotIndex >= 0 &&
        typeof slotsInEpoch === "number" && Number.isSafeInteger(slotsInEpoch) &&
        slot - absoluteSlot < slotsInEpoch - slotIndex);
    return { epoch, slot: absoluteSlot, coversPoolSlot };
  }, deps);
  const observation = epochInfo.status === "ok" ? epochInfo.data : null;
  const currentEpoch = observation?.epoch ?? null;
  const epochInfoSlot = observation?.slot ?? null;
  const epochStatus = observation && observation.epoch > lastUpdateEpoch ? "lagging"
    : observation?.coversPoolSlot ? "current" : "unavailable";
  return { ...reading, data: { ...reading.data, currentEpoch, epochStatus, epochInfoSlot } } as const;
}

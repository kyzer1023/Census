import type { Config } from "../config.ts";
import type { LiveSource, StakePoolEvidence } from "../report/types.ts";
import { fetchJson, isRecord, readLive, SourceError } from "./live.ts";
import type { LiveDependencies } from "./live.ts";
import { DFDVSOL_MINT, encodePublicKey } from "./solana-addresses.ts";

const stakePoolPrograms = new Set([
  "SPoo1Ku8WFXoNDMHPsrGSTSG1Y47rzgn41SLUNakuHy",
  "SP12tWFxD9oJsVWNavTTBZvMbA6gkAmxtVgxdqvyvhY",
  "SPMBzsVUuoHA4Jm6KunbsotaahvVikZs1JyTW6iJvbn",
]);
const stakeProgramId = "Stake11111111111111111111111111111111111111";
const lamportsPerSol = 1_000_000_000;
const explorer = "https://solana.fm/address/";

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
  if (poolMint !== DFDVSOL_MINT || tokenSupply === 0n || !Number.isSafeInteger(lastUpdateEpoch)) {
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
    return {
      voteAccount: encodePublicKey(bytes.subarray(offset + 41, offset + 73)),
      lamports: bytes.readBigUInt64LE(offset) + bytes.readBigUInt64LE(offset + 8),
      active: bytes[offset + 40] === 0,
    };
  });
}

export function readStakePool(
  { solanaRpcUrl, stakePoolAddress }: Pick<Config, "solanaRpcUrl" | "stakePoolAddress">,
  deps: LiveDependencies,
): Promise<LiveSource<StakePoolEvidence>> {
  return readLive(async (signal) => {
    const rpc = async (method: string, params: unknown[]) => {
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
        throw new SourceError(payload.error.code === 429 ? "rate_limited" : "http_error");
      }
      const result = payload.result;
      const slot = isRecord(result) && isRecord(result.context) ? result.context.slot : undefined;
      if (!isRecord(result) || typeof slot !== "number" || !Number.isSafeInteger(slot) || slot < 0) {
        throw new SourceError("invalid_response");
      }
      return { slot, value: result.value };
    };

    const options = { encoding: "base64", commitment: "finalized" };
    const firstRead = await rpc("getAccountInfo", [stakePoolAddress, options]);
    const { validatorListAddress, reserveStakeAddress } = decodePool(firstRead.value);

    // Read the pool again so the balances and validator list come from one RPC slot.
    const accounts = await rpc("getMultipleAccounts", [
      [stakePoolAddress, validatorListAddress, reserveStakeAddress],
      { ...options, minContextSlot: firstRead.slot },
    ]);
    if (!Array.isArray(accounts.value) || accounts.value.length !== 3) {
      throw new SourceError("invalid_response");
    }
    const [poolAccount, listAccount, reserveAccount] = accounts.value;
    const pool = decodePool(poolAccount);
    if (pool.validatorListAddress !== validatorListAddress || pool.reserveStakeAddress !== reserveStakeAddress) {
      throw new SourceError("invalid_response");
    }
    if (!isRecord(reserveAccount) || reserveAccount.owner !== stakeProgramId
      || typeof reserveAccount.lamports !== "number" || !Number.isInteger(reserveAccount.lamports)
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
      programId: pool.programId,
      lastUpdateEpoch: pool.lastUpdateEpoch,
      totalPoolSol: Number(pool.totalLamports) / lamportsPerSol,
      poolTokenSupply: Number(pool.tokenSupply) / lamportsPerSol,
      solPerPoolToken: Number(pool.totalLamports) / Number(pool.tokenSupply),
      validatorStakeSol: Number(totalStake) / lamportsPerSol,
      reserveSol: reserveAccount.lamports / lamportsPerSol,
      validatorCount: ranked.length,
      activeValidatorCount: ranked.filter(({ active, lamports }) => active && lamports > 0n).length,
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
}

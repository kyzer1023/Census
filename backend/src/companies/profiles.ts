import type { Config } from "../config.ts";
import type { CompanyRef } from "../report/types.ts";
import { DFDVSOL_MINT } from "../tools/solana-addresses.ts";

export interface CompanyProfile {
  company: CompanyRef;
  filingHints?: string[];
  stakePool?: { name?: string; address: string; mint: string; programId: string };
}

export const companyIdPattern = /^[a-z0-9][a-z0-9_-]{0,100}$/;

const q3 = "https://www.sec.gov/Archives/edgar/data/1805526/000180552626000166/";
export const dfdvCompany: CompanyRef = {
  id: "dfdv", name: "DeFi Development Corp.", ticker: "DFDV", secCik: "1805526", coingeckoEntityId: "defi-dev",
};
export const dfdvFilings = {
  earnings: q3 + "dfdv-exx991_3q26.htm",
  letter: q3 + "dfdvq32026shareholderlet.htm",
  update: "https://www.sec.gov/Archives/edgar/data/1805526/000180552626000199/dfdv-20261207.htm",
};

export function dfdvProfile(config: Pick<Config, "stakePoolAddress">): CompanyProfile {
  return {
    company: dfdvCompany,
    filingHints: Object.values(dfdvFilings),
    stakePool: {
      name: "dfdvSOL",
      address: config.stakePoolAddress, mint: DFDVSOL_MINT, programId: "SP12tWFxD9oJsVWNavTTBZvMbA6gkAmxtVgxdqvyvhY",
    },
  };
}

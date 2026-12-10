import type { DfdvReport, DfdvReportedNetMetric, FilingSnapshot, SourceLink } from "./types.ts";

const edgar = "https://www.sec.gov/Archives/edgar/data/1805526/000180552626000166";

export const sourceLinks = {
  results: {
    id: "dfdv-q3-results",
    title: "DFDV Q3 2026 results",
    publisher: "DeFi Development Corp. via SEC EDGAR",
    url: `${edgar}/dfdv-exx991_3q26.htm`,
  },
  letter: {
    id: "dfdv-q3-letter",
    title: "DFDV Q3 2026 shareholder letter and methodology",
    publisher: "DeFi Development Corp. via SEC EDGAR",
    url: `${edgar}/dfdvq32026shareholderlet.htm`,
  },
  treasuryUpdate: {
    id: "dfdv-treasury-update",
    title: "DFDV December 7, 2026 SOL treasury update",
    publisher: "DeFi Development Corp. via SEC EDGAR",
    url: "https://www.sec.gov/Archives/edgar/data/1805526/000180552626000199/dfdv-20261207.htm",
  },
  price: {
    id: "coingecko-sol-price",
    title: "Solana price",
    publisher: "CoinGecko",
    url: "https://www.coingecko.com/en/coins/solana",
  },
  pool: {
    id: "sanctum-dfdvsol",
    title: "DeFi Dev Corp joins the Sanctosphere",
    publisher: "Sanctum",
    url: "https://sanctum.so/blog/partnership-dfdv",
  },
} satisfies Record<string, SourceLink>;

export const company: DfdvReport["company"] = {
  name: "DeFi Development Corp.",
  ticker: "DFDV",
  secCik: "1805526",
};

export type FilingInput = Omit<FilingSnapshot, "grossSolPerAdjustedShare">;

export const filingInputs: [FilingInput, FilingInput] = [
  {
    asOf: "2026-08-12",
    solAndEquivalents: 2_311_523,
    adjustedCommonShares: 32_800_000,
    sourceIds: [sourceLinks.letter.id],
    verification: {
      status: "provisional",
      note: "The letter reports 2,311,523 SOL and equivalents to the unit and rounds adjusted common shares to 32.8 million. Selina will verify the inputs.",
    },
  },
  {
    asOf: "2026-09-30",
    solAndEquivalents: 2_549_137,
    adjustedCommonShares: 40_300_000,
    sourceIds: [sourceLinks.results.id, sourceLinks.letter.id],
    verification: {
      status: "provisional",
      note: "The earnings release reports 2,549,137 SOL and equivalents to the unit. The letter rounds adjusted common shares to 40.3 million. Selina will verify the inputs.",
    },
  },
];

export const latestDisclosedHoldings = {
  asOf: "2026-12-04",
  solAndEquivalents: 2_633_717,
  sourceId: sourceLinks.treasuryUpdate.id,
};

export const dfdvReportedNetMetric: DfdvReportedNetMetric = {
  label: "SOL per share (SPS)",
  reportedBy: "DFDV",
  relativeChange: 0.228,
  basis: "Constant SOL price of $117.99 on both dates, with convertible debt at outstanding principal",
  period: "From August 12 through September 30",
  methodologySourceId: sourceLinks.letter.id,
  note: "DFDV's net calculation includes cash and deducts debt and preferred claims. Census relays the reported result without recomputing it. The net and gross figures use different inputs and cannot be compared directly.",
};

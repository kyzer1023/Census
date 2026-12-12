/** A reviewed disclosure is evidence for a specific provider record, never
 * a date convention for an issuer. See docs/research/live-source-validation.md. */
export interface TreasuryDisclosure {
  entityId: string;
  recordDate: string;
  holdings: number;
  disclosureUrl: string;
  measuredAt: string;
  publishedAt: string;
  evidenceUrl: string;
}

export const reviewedDisclosures: readonly TreasuryDisclosure[] = [
  {
    entityId: "defi-dev", recordDate: "2026-08-12", holdings: 2311523,
    disclosureUrl: "https://www.globenewswire.com/news-release/2026/08/12/3344093/0/en/defi-development-corp-reports-q2-2026-results-grows-sol-per-share-24-year-over-year-outlines-q3-cost-efficiencies-and-capital-structure-simplification.html",
    measuredAt: "2026-08-12", publishedAt: "2026-08-12",
    evidenceUrl: "https://www.sec.gov/Archives/edgar/data/1805526/000180552626000052/dfdv-exx991_2q26.htm",
  },
  {
    entityId: "defi-dev", recordDate: "2026-09-28", holdings: 2538010,
    disclosureUrl: "https://www.globenewswire.com/news-release/2026/09/28/3369824/0/en/dfdv-grows-sol-treasury-10-in-just-6-weeks-surpassing-2-5-million-sol-held.html",
    measuredAt: "2026-09-25", publishedAt: "2026-09-28",
    evidenceUrl: "https://www.sec.gov/Archives/edgar/data/1805526/000180552626000119/dfdv-20260928.htm",
  },
  {
    entityId: "defi-dev", recordDate: "2026-11-02", holdings: 2600948,
    disclosureUrl: "https://www.globenewswire.com/news-release/2026/11/02/3393117/0/en/defi-development-corp-surpasses-2-6-million-sol-as-chad-s-14-annualized-dividend-rate-takes-effect.html",
    measuredAt: "2026-10-30", publishedAt: "2026-11-02",
    evidenceUrl: "https://www.sec.gov/Archives/edgar/data/1805526/000180552626000147/dfdv-20261102.htm",
  },
];

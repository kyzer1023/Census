import { dfdvFilings } from "../companies/profiles.ts";
import type { Figure, MeasureId, Unit, Verification } from "../report/types.ts";

interface ManualVerification {
  companyId: string;
  measure: MeasureId;
  unit: Unit;
  sources: readonly string[];
  measuredAt: string;
  value: string;
  verifiedAt: string;
  note: string;
}

export const manualVerifications: readonly ManualVerification[] = [
  {
    companyId: "dfdv",
    measure: "sol_holdings",
    unit: "SOL",
    sources: [dfdvFilings.letter, "https://www.sec.gov/Archives/edgar/data/1805526/000180552626000052/dfdv-exx991_2q26.htm"],
    measuredAt: "2026-08-12",
    value: "2311523",
    verifiedAt: "2026-12-12",
    note: "SOL and equivalents reported by DFDV, rounded to whole units.",
  },
  {
    companyId: "dfdv",
    measure: "sol_holdings",
    unit: "SOL",
    sources: [dfdvFilings.earnings, dfdvFilings.letter],
    measuredAt: "2026-09-30",
    value: "2549137",
    verifiedAt: "2026-12-12",
    note: "Quarter-end SOL and equivalents reported by DFDV.",
  },
  {
    companyId: "dfdv",
    measure: "adjusted_common_shares",
    unit: "shares",
    sources: [dfdvFilings.letter],
    measuredAt: "2026-08-12",
    value: "32800000",
    verifiedAt: "2026-12-12",
    note: "DFDV reported about 32.8 million adjusted common shares in August.",
  },
  {
    companyId: "dfdv",
    measure: "adjusted_common_shares",
    unit: "shares",
    sources: [dfdvFilings.letter],
    measuredAt: "2026-09-30",
    value: "40300000",
    verifiedAt: "2026-12-12",
    note: "DFDV reported about 40.3 million adjusted common shares at quarter-end.",
  },
  {
    companyId: "dfdv",
    measure: "net_sol_per_share_constant_price",
    unit: "percent",
    sources: [dfdvFilings.letter],
    measuredAt: "2026-09-30",
    value: "22.8",
    verifiedAt: "2026-12-12",
    note: "DFDV reported 22.8% growth using a fixed SOL price of $117.99. The reported figure and methodology were checked, but the result could not be independently reproduced.",
  },
];

/** Each registry entry represents one reviewed fact, even when several
 * successful filing extractions cite overlapping passages for it. */
export function reportBadges(companyId: string) {
  const awarded = new Set<ManualVerification>();
  const none = { status: "unverified" } as const;
  return (figure: Figure, saved?: Verification): Verification => {
    if (figure.kind !== "input" || figure.sourceKind !== "filing" || figure.tool !== "sec_filing") return none;
    const match = manualVerifications.find(row => row.companyId === companyId && row.measure === figure.measure &&
      row.unit === figure.unit && row.sources.includes(figure.source.url) &&
      row.measuredAt === figure.measuredAt && row.value === figure.value);
    if (!match || awarded.has(match)) return none;
    if (saved && (saved.status !== "verified" || saved.verifiedBy !== "Selina" ||
      saved.verifiedAt !== match.verifiedAt || saved.note !== match.note)) return none;
    awarded.add(match);
    return { status: "verified", verifiedBy: "Selina", verifiedAt: match.verifiedAt, note: match.note };
  };
}

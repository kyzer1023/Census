import type { Figure, MeasureId, Verification } from "../report/types.ts";

interface ManualVerification {
  companyId: string;
  measure: MeasureId;
  measuredAt: string;
  value: string;
  verifiedAt: string;
  note: string;
}

export const manualVerifications: readonly ManualVerification[] = [
  {
    companyId: "dfdv",
    measure: "sol_holdings",
    measuredAt: "2026-08-12",
    value: "2311523",
    verifiedAt: "2026-12-12",
    note: "SOL and equivalents reported by DFDV, rounded to whole units.",
  },
  {
    companyId: "dfdv",
    measure: "sol_holdings",
    measuredAt: "2026-09-30",
    value: "2549137",
    verifiedAt: "2026-12-12",
    note: "Quarter-end SOL and equivalents reported by DFDV.",
  },
  {
    companyId: "dfdv",
    measure: "adjusted_common_shares",
    measuredAt: "2026-08-12",
    value: "32800000",
    verifiedAt: "2026-12-12",
    note: "DFDV reported about 32.8 million adjusted common shares in August.",
  },
  {
    companyId: "dfdv",
    measure: "adjusted_common_shares",
    measuredAt: "2026-09-30",
    value: "40300000",
    verifiedAt: "2026-12-12",
    note: "DFDV reported about 40.3 million adjusted common shares at quarter-end.",
  },
  {
    companyId: "dfdv",
    measure: "net_sol_per_share_constant_price",
    measuredAt: "2026-09-30",
    value: "22.8",
    verifiedAt: "2026-12-12",
    note: "DFDV reported 22.8% growth using a fixed SOL price of $117.99. The reported figure and methodology were checked, but the result could not be independently reproduced.",
  },
];

export function verifyManually(companyId: string, figure: Figure): Verification {
  if (figure.kind === "input" && figure.sourceKind === "filing") {
    const match = manualVerifications.find(row => row.companyId === companyId && row.measure === figure.measure &&
      row.measuredAt === figure.measuredAt && row.value === figure.value);
    if (match) return { status: "verified", verifiedBy: "Selina", verifiedAt: match.verifiedAt, note: match.note };
  }
  return { status: "unverified" };
}

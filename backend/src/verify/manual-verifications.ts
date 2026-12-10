import type { Figure, MeasureId, Verification } from "../report/contract.ts";

interface ManualVerification {
  companyId: string;
  measure: MeasureId;
  measuredAt: string;
  value: string;
  verifiedAt: string;
  note: string;
}

export const manualVerifications: readonly ManualVerification[] = [];

export function verifyManually(companyId: string, figure: Figure): Verification {
  if (figure.kind === "input" && figure.sourceKind === "filing") {
    const match = manualVerifications.find(row => row.companyId === companyId && row.measure === figure.measure &&
      row.measuredAt === figure.measuredAt && row.value === figure.value);
    if (match) return { status: "verified", verifiedBy: "Selina", verifiedAt: match.verifiedAt, note: match.note };
  }
  return { status: "unverified" };
}

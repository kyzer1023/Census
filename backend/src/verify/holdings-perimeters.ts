import type { InputFigure } from "../report/types.ts";
import { secDocumentUrl } from "../tools/sec.ts";

type Disclosure = {
  date: string;
  value: string;
  perimeter: "native_sol" | "including_liquid_staked_sol" | "direct_sol" | "direct_and_indirect_sol_exposure";
} & ({ issuerCik: string } | { disclosureUrl: string });

const reviewedDisclosures: readonly Disclosure[] = [
  {
    issuerCik: "1846839",
    date: "2026-03-31",
    value: "441915",
    perimeter: "native_sol",
  },
  {
    disclosureUrl: "https://solstrategies.io/press-releases/sol-strategies-march-2026-monthly-business-update",
    date: "2026-03-31",
    value: "533040",
    perimeter: "including_liquid_staked_sol",
  },
  {
    issuerCik: "1610853",
    date: "2025-12-31",
    value: "2360083",
    perimeter: "direct_and_indirect_sol_exposure",
  },
  {
    disclosureUrl: "https://ir.solanacompany.co/static-files/2485a08c-807a-46c0-8c97-88e142ec24c3",
    date: "2025-12-31",
    value: "2064717",
    perimeter: "direct_sol",
  },
];

export function holdingsPerimeter(figure: InputFigure) {
  const cik = figure.sourceKind === "filing" ? secDocumentUrl(figure.source.url)?.cik : undefined;
  const disclosureUrl = figure.sourceKind === "coingecko_treasury" ? figure.source.disclosureUrl : undefined;
  return reviewedDisclosures.find(row =>
    row.date === figure.measuredAt && row.value === figure.value &&
    ("issuerCik" in row ? row.issuerCik === cik : row.disclosureUrl === disclosureUrl))?.perimeter;
}

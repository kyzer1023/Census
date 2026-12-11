import type { InputFigure } from "../report/types.ts";

type Disclosure = {
  url: string;
  date: string;
  value: string;
  perimeter: "native_sol" | "including_liquid_staked_sol" | "direct_sol" | "direct_and_indirect_sol_exposure";
};

const reviewedDisclosures: readonly Disclosure[] = [
  {
    url: "https://www.sec.gov/Archives/edgar/data/1846839/000110465926062847/tm2614311d1_ex99-1.htm",
    date: "2026-03-31",
    value: "441915",
    perimeter: "native_sol",
  },
  {
    url: "https://solstrategies.io/press-releases/sol-strategies-march-2026-monthly-business-update",
    date: "2026-03-31",
    value: "533040",
    perimeter: "including_liquid_staked_sol",
  },
  {
    url: "https://www.sec.gov/Archives/edgar/data/1610853/000110465926037194/hsdt-20251231x10k.htm",
    date: "2025-12-31",
    value: "2360083",
    perimeter: "direct_and_indirect_sol_exposure",
  },
  {
    url: "https://ir.solanacompany.co/static-files/2485a08c-807a-46c0-8c97-88e142ec24c3",
    date: "2025-12-31",
    value: "2064717",
    perimeter: "direct_sol",
  },
];

export function holdingsPerimeter(figure: InputFigure) {
  const url = figure.sourceKind === "filing" ? figure.source.url : figure.source.disclosureUrl;
  return reviewedDisclosures.find(row =>
    row.url === url && row.date === figure.measuredAt && row.value === figure.value)?.perimeter;
}

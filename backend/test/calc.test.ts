import assert from "node:assert/strict";
import { test } from "node:test";
import { evaluate } from "../src/calc/expression.ts";
import { decimal, display, serialize } from "../src/calc/rational.ts";
import type { Unit } from "../src/report/types.ts";

const amount = (value: string, unit: Unit = "fraction") => ({ value: decimal(value), unit });

test("arithmetic preserves exact decimals and order of operations", () => {
  const inputs = new Map([["a", amount("0.1")], ["b", amount("0.2")], ["c", amount("3")]]);
  assert.deepEqual(serialize(evaluate("-(a + b) * c", inputs, "fraction")), { value: "-0.9", exact: true });
  assert.deepEqual(serialize(decimal("1e-24")), { value: "0.000000000000000000000001", exact: true });
});

test("chained calculations keep the rational behind a rounded decimal", () => {
  const three = amount("3");
  const third = evaluate("one / three", new Map([["one", amount("1")], ["three", three]]), "fraction");
  assert.deepEqual(serialize(third), { value: "0.333333333333333333333333333333", exact: false });
  const inputs = new Map([["third", { value: third, unit: "fraction" as const }], ["three", three]]);
  assert.deepEqual(serialize(evaluate("third * three", inputs, "fraction")), {
    value: "1", exact: true,
  });
});

test("calculate rejects numeric literals, missing operands, and division by zero", () => {
  const operands = new Map([["zero", amount("0")]]);
  for (const expression of ["zero / zero", "zero + 2", "unknown", "zero; exit", "zero + (zero"]) {
    assert.throws(() => evaluate(expression, operands, "fraction"));
  }
});

test("calculations cancel dimensions and account for the scale of percent operands", () => {
  const holdings = amount("50000000", "SOL");
  const quote = amount("60", "USD_per_SOL");
  const shares = amount("25000000", "shares");
  const ratio = amount("0.2", "fraction");
  const percent = amount("40", "percent");
  assert.equal(serialize(evaluate("holdings * quote", new Map(Object.entries({ holdings, quote })), "USD")).value, "3000000000");
  assert.equal(serialize(evaluate("holdings / shares", new Map(Object.entries({ holdings, shares })), "SOL_per_share")).value, "2");
  assert.equal(serialize(evaluate("ratio + percent", new Map(Object.entries({ ratio, percent })), "percent")).value, "60");
  for (const expression of ["holdings + quote", "holdings - quote"]) {
    assert.throws(() => evaluate(expression, new Map(Object.entries({ holdings, quote })), "USD"));
  }
  assert.throws(() => evaluate("holdings + holdings", new Map(Object.entries({ holdings })), "USD"));
});

test("display preserves at least three significant digits for small ratios", () => {
  assert.equal(display(decimal("0.00008399555615806058"), "SOL_per_share"), "0.0000840");
  assert.equal(display(decimal("0.00000012345"), "SOL_per_share"), "0.000000123");
  assert.equal(display(decimal("0.00000012345"), "fraction"), "0.0000123%");
  assert.equal(display(decimal("0.00000012345"), "index"), "0.000000123");
  assert.equal(display(decimal("0.070473"), "SOL_per_share"), "0.0705");
});

import assert from "node:assert/strict";
import { test } from "node:test";
import { evaluate } from "../src/calc/expression.ts";
import { decimal, serialize } from "../src/calc/rational.ts";

test("arithmetic preserves exact decimals and order of operations", () => {
  const inputs = new Map([["a", decimal("0.1")], ["b", decimal("0.2")], ["c", decimal("3")]]);
  assert.deepEqual(serialize(evaluate("-(a + b) * c", inputs)), { value: "-0.9", exact: true });
  assert.deepEqual(serialize(decimal("1e-24")), { value: "0.000000000000000000000001", exact: true });
});

test("chained calculations keep the rational behind a rounded decimal", () => {
  const three = decimal("3");
  const third = evaluate("one / three", new Map([["one", decimal("1")], ["three", three]]));
  assert.deepEqual(serialize(third), { value: "0.333333333333333333333333333333", exact: false });
  assert.deepEqual(serialize(evaluate("third * three", new Map([["third", third], ["three", three]]))), {
    value: "1", exact: true,
  });
});

test("calculate rejects numeric literals, missing operands, and division by zero", () => {
  const operands = new Map([["zero", decimal("0")]]);
  for (const expression of ["zero / zero", "zero + 2", "unknown", "zero; exit", "zero + (zero"]) {
    assert.throws(() => evaluate(expression, operands));
  }
});

import { rational } from "./rational.ts";
import type { Rational } from "./rational.ts";
import type { Unit } from "../report/types.ts";

const token = /\s*([A-Za-z_][A-Za-z_0-9]*|[()+*/-])/y;

type Dimension = readonly [sol: number, shares: number, usd: number];
type Operand = { value: Rational; unit: Unit };
type Quantity = { value: Rational; dimension: Dimension };
const scalar = [0, 0, 0] as const;
const dimensions: Record<Unit, Dimension> = {
  SOL: [1, 0, 0],
  shares: [0, 1, 0],
  USD: [0, 0, 1],
  USD_per_SOL: [-1, 0, 1],
  SOL_per_share: [1, -1, 0],
  fraction: scalar,
  percent: scalar,
  count: scalar,
  index: scalar,
};
const sameDimension = (a: Dimension, b: Dimension) => a.every((power, i) => power === b[i]);

export function evaluate(expression: string, inputs: ReadonlyMap<string, Operand>, unit: Unit): Rational {
  if (expression.length > 300) throw new Error("Expression is too long.");
  expression = expression.trim();
  const tokens: string[] = [];
  token.lastIndex = 0;
  while (token.lastIndex < expression.length) {
    const match = token.exec(expression);
    if (!match) throw new Error("Use named operands and arithmetic operators only.");
    tokens.push(match[1]);
  }
  let index = 0;
  const used = new Set<string>();
  function primary(): Quantity {
    const next = tokens[index++];
    if (next === "-") {
      const { value, dimension } = primary();
      return { value: { ...value, numerator: -value.numerator }, dimension };
    }
    if (next === "(") {
      const value = sum();
      if (tokens[index++] !== ")") throw new Error("Expected a closing parenthesis.");
      return value;
    }
    const operand = inputs.get(next);
    if (!operand) throw new Error("Unknown operand.");
    used.add(next);
    const { value, unit } = operand;
    return {
      value: unit === "percent" ? rational(value.numerator, value.denominator * 100n) : value,
      dimension: dimensions[unit],
    };
  }
  function product(): Quantity {
    let left = primary();
    while (tokens[index] === "*" || tokens[index] === "/") {
      const op = tokens[index++];
      const { value: right, dimension } = primary();
      const { numerator, denominator } = left.value;
      const sign = op === "*" ? 1 : -1;
      const value = op === "*"
        ? rational(numerator * right.numerator, denominator * right.denominator)
        : rational(numerator * right.denominator, denominator * right.numerator);
      checkSize(value);
      left = { value, dimension: [
        left.dimension[0] + sign * dimension[0],
        left.dimension[1] + sign * dimension[1],
        left.dimension[2] + sign * dimension[2],
      ] };
    }
    return left;
  }
  function sum(): Quantity {
    let left = product();
    while (tokens[index] === "+" || tokens[index] === "-") {
      const op = tokens[index++];
      const { value: right, dimension } = product();
      if (!sameDimension(left.dimension, dimension)) throw new Error("Addition and subtraction require compatible units.");
      const { numerator, denominator } = left.value;
      const n = right.numerator * denominator;
      const value = rational(numerator * right.denominator + (op === "+" ? n : -n), denominator * right.denominator);
      checkSize(value);
      left = { value, dimension };
    }
    return left;
  }

  const { value, dimension } = sum();
  if (index !== tokens.length || used.size !== inputs.size) throw new Error("Use every supplied operand once or more.");
  if (!sameDimension(dimension, dimensions[unit])) throw new Error("The result does not match the declared unit.");
  return unit === "percent" ? rational(value.numerator * 100n, value.denominator) : value;
}

function checkSize(value: Rational) {
  if (value.numerator.toString().length > 2000 || value.denominator.toString().length > 2000) {
    throw new Error("Calculation exceeds the precision limit.");
  }
}

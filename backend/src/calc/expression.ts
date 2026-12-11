import { rational } from "./rational.ts";
import type { Rational } from "./rational.ts";

const token = /\s*([A-Za-z_][A-Za-z_0-9]*|[()+*/-])/y;

export function evaluate(expression: string, inputs: ReadonlyMap<string, Rational>): Rational {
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
  function primary(): Rational {
    const next = tokens[index++];
    if (next === "-") {
      const value = primary();
      return { ...value, numerator: -value.numerator };
    }
    if (next === "(") {
      const value = sum();
      if (tokens[index++] !== ")") throw new Error("Expected a closing parenthesis.");
      return value;
    }
    const value = inputs.get(next);
    if (!value) throw new Error("Unknown operand.");
    used.add(next);
    return value;
  }
  function product(): Rational {
    let left = primary();
    while (tokens[index] === "*" || tokens[index] === "/") {
      const op = tokens[index++];
      const right = primary();
      left = op === "*"
        ? rational(left.numerator * right.numerator, left.denominator * right.denominator)
        : rational(left.numerator * right.denominator, left.denominator * right.numerator);
      checkSize(left);
    }
    return left;
  }
  function sum(): Rational {
    let left = product();
    while (tokens[index] === "+" || tokens[index] === "-") {
      const op = tokens[index++];
      const right = product();
      const n = right.numerator * left.denominator;
      left = rational(left.numerator * right.denominator + (op === "+" ? n : -n), left.denominator * right.denominator);
      checkSize(left);
    }
    return left;
  }

  const result = sum();
  if (index !== tokens.length || used.size !== inputs.size) throw new Error("Use every supplied operand once or more.");
  return result;
}

function checkSize(value: Rational) {
  if (value.numerator.toString().length > 2000 || value.denominator.toString().length > 2000) {
    throw new Error("Calculation exceeds the precision limit.");
  }
}

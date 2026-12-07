import type { Children } from "@alloy-js/core";

import { BlockScope } from "./block-scope.jsx";

/**
 * Props for {@link IfExpression}.
 */
export interface IfExpressionProps {
  /**
   * Condition expression (supports both boolean conditions and `let pat = expr`
   * for `if let` expressions).
   */
  condition: Children;

  /**
   * Body of the `if` branch, rendered inside its own {@link BlockScope}.
   */
  children?: Children;
}

/**
 * Props for {@link ElseIfClause}.
 */
export interface ElseIfClauseProps {
  /**
   * Condition expression for the `else if` branch.
   */
  condition: Children;

  /**
   * Body of the `else if` branch, rendered inside its own {@link BlockScope}.
   */
  children?: Children;
}

/**
 * Props for {@link ElseClause}.
 */
export interface ElseClauseProps {
  /**
   * Body of the `else` branch, rendered inside its own {@link BlockScope}.
   */
  children?: Children;
}

/**
 * Renders a Rust `if condition { ... }` expression with its body wrapped in a
 * {@link BlockScope}.
 *
 * Compose with {@link ElseIfClause} and {@link ElseClause} as adjacent
 * siblings so each branch receives its own independent {@link RustLexicalScope}.
 *
 * @example
 * ```tsx
 * <FunctionDeclaration name="classify" parameters={[{ name: "n", type: "i32" }]} returnType="&'static str">
 *   <IfExpression condition="n > 0">"positive"</IfExpression>
 *   <ElseIfClause condition="n < 0">"negative"</ElseIfClause>
 *   <ElseClause>"zero"</ElseClause>
 * </FunctionDeclaration>
 * ```
 */
export function IfExpression(props: IfExpressionProps): Children {
  return (
    <>
      if {props.condition} <BlockScope>{props.children}</BlockScope>
    </>
  );
}

/**
 * Renders an `else if condition { ... }` clause following an
 * {@link IfExpression}, with its body wrapped in its own {@link BlockScope}.
 *
 * @example
 * ```tsx
 * <IfExpression condition="x > 0">1</IfExpression>
 * <ElseIfClause condition="x < 0">-1</ElseIfClause>
 * ```
 */
export function ElseIfClause(props: ElseIfClauseProps): Children {
  return (
    <>
      {" "}
      else if {props.condition} <BlockScope>{props.children}</BlockScope>
    </>
  );
}

/**
 * Renders an `else { ... }` clause following an {@link IfExpression} or
 * {@link ElseIfClause}, with its body wrapped in its own {@link BlockScope}.
 *
 * @example
 * ```tsx
 * <IfExpression condition="ready">start()</IfExpression>
 * <ElseClause>wait()</ElseClause>
 * ```
 */
export function ElseClause(props: ElseClauseProps): Children {
  return (
    <>
      {" "}
      else <BlockScope>{props.children}</BlockScope>
    </>
  );
}

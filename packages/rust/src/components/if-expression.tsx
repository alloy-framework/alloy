import {
  childrenArray,
  isComponentCreator,
  memo,
  Show,
  type Children,
} from "@alloy-js/core";

import { BlockScope } from "./block-scope.jsx";
import { filterNonWhitespaceChildren } from "./expression-utils.js";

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
   * Body of the `if` branch, rendered inside its own {@link BlockScope}. May
   * also contain trailing {@link ElseIfClause} and {@link ElseClause} children,
   * though sibling composition after `</IfExpression>` is also supported.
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

function isClauseChild(child: Children): boolean {
  return (
    isComponentCreator(child, ElseIfClause) ||
    isComponentCreator(child, ElseClause)
  );
}

/**
 * Renders a Rust `if condition { ... }` expression with its body wrapped in a
 * {@link BlockScope}.
 *
 * Compose with {@link ElseIfClause} and {@link ElseClause} either as adjacent
 * siblings or nested inside `<IfExpression>`. Each branch receives its own
 * independent {@link RustLexicalScope}.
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
  const split = memo(() => {
    const items = childrenArray(() => props.children, {
      preserveFragments: true,
    });
    const hasClauses = items.some(isClauseChild);

    if (!hasClauses) {
      return {
        hasClauses: false as const,
        body: undefined as Children,
        clauses: [] as Children[],
      };
    }

    const rawBody: Children[] = [];
    const clauses: Children[] = [];

    for (const child of items) {
      if (isClauseChild(child)) {
        clauses.push(child);
      } else {
        rawBody.push(child);
      }
    }

    const body = filterNonWhitespaceChildren(rawBody);
    return {
      hasClauses: true as const,
      body: body.length > 0 ? body : undefined,
      clauses,
    };
  });

  return (
    <>
      if {props.condition}{" "}
      <BlockScope>
        {() => (split().hasClauses ? split().body : props.children)}
      </BlockScope>
      <Show when={split().hasClauses}>{() => split().clauses}</Show>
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

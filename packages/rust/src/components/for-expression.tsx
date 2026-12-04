import {
  Declaration as CoreDeclaration,
  Name,
  onCleanup,
  Scope,
  Show,
  type Children,
  type Namekey,
  type Refkey,
} from "@alloy-js/core";

import { createLexicalScope } from "../scopes/factories.js";
import { createVariableSymbol } from "../symbols/factories.js";
import { BlockScope } from "./block-scope.jsx";
import { normalizeLabel } from "./expression-utils.js";

/**
 * Shared base props for {@link ForExpression}.
 */
export interface ForExpressionBaseProps {
  /**
   * Iterator expression evaluated in the enclosing (outer) scope after `in`.
   */
  iterator: Children;

  /**
   * Optional loop label (e.g., `"'outer"` or `"outer"` -> `'outer: for ...`).
   */
  label?: string;

  /**
   * Loop body rendered inside the loop's {@link BlockScope}.
   */
  children?: Children;
}

/**
 * Props for {@link ForExpression} with a symbol-backed loop variable.
 */
export interface ForExpressionWithNameProps extends ForExpressionBaseProps {
  /**
   * Loop variable name (or namekey), declared as a symbol inside the loop's
   * {@link RustLexicalScope} and formatted with the active Rust naming policy.
   */
  name: string | Namekey;

  /**
   * Refkey or array of refkeys used to reference the loop variable inside the
   * loop body.
   */
  refkey?: Refkey | Refkey[];

  /**
   * When `true`, declares a mutable loop binding (`for mut item in ...`).
   */
  mutable?: boolean;

  /**
   * Disallowed when `name` is provided.
   */
  pattern?: never;
}

/**
 * Props for {@link ForExpression} with a non-symbol destructuring pattern.
 */
export interface ForExpressionWithPatternProps extends ForExpressionBaseProps {
  /**
   * Destructuring pattern bound on each iteration (e.g., `"(idx, val)"`).
   */
  pattern: Children;

  /**
   * Disallowed when `pattern` is provided.
   */
  name?: never;

  /**
   * Disallowed when `pattern` is provided.
   */
  refkey?: never;

  /**
   * Disallowed when `pattern` is provided.
   */
  mutable?: never;
}

/**
 * Props for {@link ForExpression}.
 */
export type ForExpressionProps =
  | ForExpressionWithNameProps
  | ForExpressionWithPatternProps;

interface ForLoopVariableProps {
  name: string | Namekey;
  refkey?: Refkey | Refkey[];
  mutable?: boolean;
}

function ForLoopVariable(props: ForLoopVariableProps): Children {
  const loopVarSymbol = createVariableSymbol(props.name, {
    refkeys: props.refkey,
  });
  onCleanup(() => loopVarSymbol.delete());

  return (
    <CoreDeclaration symbol={loopVarSymbol}>
      {props.mutable && "mut "}
      <Name />
    </CoreDeclaration>
  );
}

/**
 * Renders a Rust `for pattern in iterator { ... }` loop expression.
 *
 * Evaluates `iterator` in the enclosing outer scope and establishes a
 * {@link RustLexicalScope} shared by the loop variable (when `name` is
 * provided) and the loop body.
 *
 * @example
 * ```tsx
 * <ForExpression name="item" refkey={itemRef} iterator="items.iter()" label="outer">
 *   {code`process(${itemRef});`}
 * </ForExpression>
 * ```
 */
export function ForExpression(props: ForExpressionProps): Children {
  const hasName = props.name !== undefined;
  const hasPattern = props.pattern !== undefined;

  if (hasName && hasPattern) {
    throw new Error("ForExpression cannot specify both `name` and `pattern`.");
  }

  if (!hasName && !hasPattern) {
    throw new Error(
      "ForExpression requires either a `name` or `pattern` prop.",
    );
  }

  const loopScope = createLexicalScope("for-loop");
  onCleanup(() => {
    loopScope.parent = undefined;
  });

  return (
    <>
      <Show when={props.label !== undefined}>
        {normalizeLabel(props.label!)}:{" "}
      </Show>
      for{" "}
      {hasName ? (
        <Scope value={loopScope}>
          <ForLoopVariable
            name={props.name!}
            refkey={props.refkey}
            mutable={props.mutable}
          />
        </Scope>
      ) : (
        props.pattern
      )}{" "}
      in {props.iterator}{" "}
      <BlockScope value={loopScope}>{props.children}</BlockScope>
    </>
  );
}

import { Show, type Children } from "@alloy-js/core";

import { BlockScope } from "./block-scope.jsx";
import { normalizeLabel } from "./expression-utils.js";

/**
 * Props for {@link ForExpression}.
 */
export interface ForExpressionProps {
  /**
   * Pattern bound on each iteration (e.g., `"item"`, `"(idx, val)"`).
   */
  pattern: Children;

  /**
   * Iterator expression evaluated after `in`.
   */
  iterator: Children;

  /**
   * Optional loop label (e.g., `"'outer"` or `"outer"` -> `'outer: for ...`).
   */
  label?: string;

  /**
   * Loop body rendered inside a {@link BlockScope}.
   */
  children?: Children;
}

/**
 * Renders a Rust `for pattern in iterator { ... }` loop expression wrapped in
 * a {@link BlockScope}.
 *
 * @example
 * ```tsx
 * <ForExpression pattern="item" iterator="items.iter()" label="outer">
 *   process(item);
 * </ForExpression>
 * ```
 */
export function ForExpression(props: ForExpressionProps): Children {
  return (
    <>
      <Show when={props.label !== undefined}>
        {normalizeLabel(props.label!)}:{" "}
      </Show>
      for {props.pattern} in {props.iterator}{" "}
      <BlockScope>{props.children}</BlockScope>
    </>
  );
}

import { Show, type Children } from "@alloy-js/core";

import { BlockScope } from "./block-scope.jsx";
import { normalizeLabel } from "./expression-utils.js";

/**
 * Props for {@link WhileExpression}.
 */
export interface WhileExpressionProps {
  /**
   * Loop condition expression (supports both boolean conditions and
   * `let pat = expr` for `while let` loops).
   */
  condition: Children;

  /**
   * Optional loop label (e.g., `"'outer"` or `"outer"` -> `'outer: while ...`).
   */
  label?: string;

  /**
   * Loop body rendered inside a {@link BlockScope}.
   */
  children?: Children;
}

/**
 * Renders a Rust `while condition { ... }` loop expression wrapped in a
 * {@link BlockScope}.
 *
 * @example
 * ```tsx
 * <WhileExpression condition="let Some(item) = iter.next()">
 *   handle(item);
 * </WhileExpression>
 * ```
 */
export function WhileExpression(props: WhileExpressionProps): Children {
  return (
    <>
      <Show when={props.label !== undefined}>
        {normalizeLabel(props.label!)}:{" "}
      </Show>
      while {props.condition} <BlockScope>{props.children}</BlockScope>
    </>
  );
}

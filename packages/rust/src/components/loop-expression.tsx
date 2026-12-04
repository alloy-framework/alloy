import { Show, type Children } from "@alloy-js/core";

import { BlockScope } from "./block-scope.jsx";
import { normalizeLabel } from "./expression-utils.js";

/**
 * Props for {@link LoopExpression}.
 */
export interface LoopExpressionProps {
  /**
   * Optional loop label (e.g., `"'outer"` or `"outer"` -> `'outer: loop ...`).
   */
  label?: string;

  /**
   * Loop body rendered inside a {@link BlockScope}.
   */
  children?: Children;
}

/**
 * Renders a Rust `loop { ... }` expression wrapped in a {@link BlockScope}.
 *
 * @example
 * ```tsx
 * <LoopExpression label="retry">
 *   <BreakExpression label="retry">42</BreakExpression>;
 * </LoopExpression>
 * ```
 */
export function LoopExpression(props: LoopExpressionProps): Children {
  return (
    <>
      <Show when={props.label !== undefined}>
        {normalizeLabel(props.label!)}:{" "}
      </Show>
      loop <BlockScope>{props.children}</BlockScope>
    </>
  );
}

import { Show, type Children } from "@alloy-js/core";

import { normalizeLabel } from "./expression-utils.js";

/**
 * Props for {@link ContinueExpression}.
 */
export interface ContinueExpressionProps {
  /**
   * Optional target loop label (e.g., `"'outer"` or `"outer"`).
   */
  label?: string;
}

/**
 * Renders a Rust `continue` expression (`continue` or `continue 'label`).
 *
 * @example
 * ```tsx
 * <ContinueExpression label="outer" />
 * ```
 */
export function ContinueExpression(props: ContinueExpressionProps): Children {
  return (
    <>
      continue
      <Show when={props.label !== undefined}>
        {" "}
        {normalizeLabel(props.label!)}
      </Show>
    </>
  );
}

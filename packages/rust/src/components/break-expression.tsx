import { Show, type Children } from "@alloy-js/core";

import { normalizeLabel } from "./expression-utils.js";

/**
 * Props for {@link BreakExpression}.
 */
export interface BreakExpressionProps {
  /**
   * Optional target loop or block label (e.g., `"'outer"` or `"outer"`).
   */
  label?: string;

  /**
   * Optional value yielded by the `break` expression (`break 'label value`).
   */
  children?: Children;
}

/**
 * Renders a Rust `break` expression (`break`, `break 'label`, `break value`,
 * or `break 'label value`).
 *
 * @example
 * ```tsx
 * <BreakExpression label="outer">found</BreakExpression>
 * ```
 */
export function BreakExpression(props: BreakExpressionProps): Children {
  return (
    <>
      break
      <Show when={props.label !== undefined}>
        {" "}
        {normalizeLabel(props.label!)}
      </Show>
      <Show when={props.children !== undefined}> {props.children}</Show>
    </>
  );
}

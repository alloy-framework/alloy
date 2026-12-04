import { Show, type Children } from "@alloy-js/core";

/**
 * Props for {@link ReturnExpression}.
 */
export interface ReturnExpressionProps {
  /**
   * Optional value expression returned from the enclosing function or closure.
   */
  children?: Children;
}

/**
 * Renders a Rust `return` expression (`return` or `return expr`).
 *
 * @example
 * ```tsx
 * <ReturnExpression>Ok(value)</ReturnExpression>
 * ```
 */
export function ReturnExpression(props: ReturnExpressionProps): Children {
  return (
    <>
      return
      <Show when={props.children !== undefined}> {props.children}</Show>
    </>
  );
}

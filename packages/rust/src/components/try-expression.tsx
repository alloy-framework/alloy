import type { Children } from "@alloy-js/core";

/**
 * Props for {@link TryExpression}.
 */
export interface TryExpressionProps {
  /**
   * `Result` or `Option` expression propagated with `?`.
   */
  children: Children;
}

/**
 * Renders a Rust postfix error-propagation expression (`expr?`).
 *
 * @example
 * ```tsx
 * <TryExpression>parse_config()</TryExpression>
 * ```
 */
export function TryExpression(props: TryExpressionProps): Children {
  return <>{props.children}?</>;
}

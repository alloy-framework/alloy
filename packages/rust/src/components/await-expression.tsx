import type { Children } from "@alloy-js/core";

/**
 * Props for {@link AwaitExpression}.
 */
export interface AwaitExpressionProps {
  /**
   * When `true`, appends `?` immediately after `.await` (`.await?`).
   */
  try?: boolean;

  /**
   * Future expression being awaited.
   */
  children: Children;
}

/**
 * Renders a Rust postfix `.await` (or `.await?`) expression.
 *
 * @example
 * ```tsx
 * <AwaitExpression try>client.send()</AwaitExpression>
 * ```
 */
export function AwaitExpression(props: AwaitExpressionProps): Children {
  return (
    <>
      {props.children}.await{props.try && "?"}
    </>
  );
}

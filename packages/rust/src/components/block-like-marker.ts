import { createContext, onCleanup, useContext } from "@alloy-js/core";

/**
 * Marker attached to block-like expression components (such as
 * `MatchExpression`) so sibling expression components can recognize them
 * without introducing circular imports or module-initialization TDZ cycles.
 *
 * @internal
 */
export const BLOCK_LIKE_COMPONENT = Symbol("alloy.rust.blockLikeComponent");

/**
 * Context carrying a registration callback provided by layout parents (such as
 * `FunctionCallExpression` and `MatchArm`) so rendered block-like expressions
 * (including those wrapped inside user components) report themselves without
 * remounting children.
 *
 * @internal
 */
export const BlockLikeArgContext = createContext<
  (() => () => void) | undefined
>(undefined);

/**
 * Notify the nearest enclosing {@link BlockLikeArgContext} that the current
 * component renders a block-like Rust expression, automatically unregistering
 * on cleanup.
 *
 * @internal
 */
export function useReportBlockLike(): void {
  const report = useContext(BlockLikeArgContext);
  if (report !== undefined) {
    onCleanup(report());
  }
}

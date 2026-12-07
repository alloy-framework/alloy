import { Show, type Children } from "@alloy-js/core";

import { BlockScope } from "./block-scope.jsx";
import { normalizeLabel } from "./expression-utils.js";

/**
 * Props for {@link BlockExpression}.
 */
export interface BlockExpressionProps {
  /**
   * Optional block label (e.g., `"'blk"` or `"blk"` -> `'blk: { ... }`),
   * enabling early exit via `break 'blk value;`.
   */
  label?: string;

  /**
   * When `true`, renders a `const { ... }` block expression.
   */
  const?: boolean;

  /**
   * When `true`, renders an `unsafe { ... }` block expression.
   */
  unsafe?: boolean;

  /**
   * When `true`, renders an `async { ... }` (or `async move { ... }`) block
   * expression.
   */
  async?: boolean;

  /**
   * When `true` (typically combined with `async`), emits `move` before the
   * block (`async move { ... }`).
   */
  move?: boolean;

  /**
   * Statements and optional trailing expression rendered inside the block's
   * {@link RustLexicalScope}.
   */
  children?: Children;
}

/**
 * Renders a Rust block expression (`{ ... }`, `unsafe { ... }`,
 * `async { ... }`, `async move { ... }`, `const { ... }`, or
 * `'label: { ... }`) wrapped in a {@link BlockScope} so local bindings are
 * lexically scoped to the block.
 *
 * @example
 * ```tsx
 * <FunctionDeclaration name="compute" returnType="i32">
 *   <BlockExpression unsafe>
 *     <LetStatement name="x" refkey={xRef}>*ptr</LetStatement>
 *     <hbr />
 *     {code`${xRef} * 2`}
 *   </BlockExpression>
 * </FunctionDeclaration>
 * ```
 */
export function BlockExpression(props: BlockExpressionProps): Children {
  return (
    <>
      <Show when={props.label !== undefined}>
        {normalizeLabel(props.label!)}:{" "}
      </Show>
      {props.const && "const "}
      {props.unsafe && "unsafe "}
      {props.async && "async "}
      {props.move && "move "}
      <BlockScope>{props.children}</BlockScope>
    </>
  );
}

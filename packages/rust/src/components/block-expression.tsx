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
   * Statements and optional trailing expression rendered inside the block's
   * {@link RustLexicalScope}.
   */
  children?: Children;
}

/**
 * Renders a Rust block expression (`{ ... }` or `'label: { ... }`) wrapped in
 * a {@link BlockScope} so local bindings are lexically scoped to the block.
 *
 * @example
 * ```tsx
 * <FunctionDeclaration name="compute" returnType="i32">
 *   <BlockExpression>
 *     <LetBinding name="x" refkey={xRef}>10</LetBinding>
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
      <BlockScope>{props.children}</BlockScope>
    </>
  );
}

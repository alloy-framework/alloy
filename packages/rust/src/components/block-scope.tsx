import {
  Block,
  splitProps,
  type BlockProps,
  type Children,
} from "@alloy-js/core";

import {
  BlockLikeArgContext,
  useReportBlockLike,
} from "./block-like-marker.jsx";
import {
  LexicalScope,
  type LexicalScopePropsWithInfo,
  type LexicalScopePropsWithValue,
} from "./lexical-scope.jsx";

/**
 * Props for {@link BlockScope} when supplying an existing {@link RustLexicalScope}.
 */
export interface BlockScopePropsWithValue
  extends LexicalScopePropsWithValue, BlockProps {}

/**
 * Props for {@link BlockScope} when creating a new {@link RustLexicalScope}.
 */
export interface BlockScopePropsWithInfo
  extends LexicalScopePropsWithInfo, BlockProps {}

/**
 * Props for {@link BlockScope}.
 */
export type BlockScopeProps =
  | BlockScopePropsWithValue
  | BlockScopePropsWithInfo;

/**
 * Renders a Rust curly-brace block wrapped in a {@link LexicalScope} for
 * nested local variable declarations.
 *
 * @example
 * ```tsx
 * <SourceFile path="lib.rs">
 *   fn demo() <BlockScope>let x = 1;</BlockScope>
 * </SourceFile>
 * ```
 */
export function BlockScope(props: BlockScopeProps): Children {
  useReportBlockLike();

  const [blockProps, scopeProps] = splitProps(props, [
    "opener",
    "closer",
    "newline",
    "children",
  ]);

  return (
    <BlockLikeArgContext.Provider value={undefined}>
      <LexicalScope {...scopeProps}>
        <Block {...blockProps}>{blockProps.children}</Block>
      </LexicalScope>
    </BlockLikeArgContext.Provider>
  );
}

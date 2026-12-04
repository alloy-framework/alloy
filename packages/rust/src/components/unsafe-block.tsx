import type { Children } from "@alloy-js/core";

import { BlockScope } from "./block-scope.jsx";

/**
 * Props for {@link UnsafeBlock}.
 */
export interface UnsafeBlockProps {
  /**
   * Statements and optional trailing expression rendered inside the `unsafe`
   * block's {@link RustLexicalScope}.
   */
  children?: Children;
}

/**
 * Renders a Rust `unsafe { ... }` block expression wrapped in a
 * {@link BlockScope}.
 *
 * @example
 * ```tsx
 * <FunctionDeclaration name="read_ptr" returnType="i32">
 *   <UnsafeBlock>*ptr</UnsafeBlock>
 * </FunctionDeclaration>
 * ```
 */
export function UnsafeBlock(props: UnsafeBlockProps): Children {
  return (
    <>
      unsafe <BlockScope>{props.children}</BlockScope>
    </>
  );
}

import {
  createSymbol,
  type NameConflictResolver,
  type NamePolicy,
} from "@alloy-js/core";
import { createTestWrapper, type TestWrapper } from "@alloy-js/core/testing";

import { SourceFile } from "#components/index.js";

import { RustOutputSymbol, useRustModuleScope } from "../src/index.js";

/**
 * Options for {@link createRustTestWrapper}.
 */
export interface CreateRustTestWrapperOptions {
  /**
   * Optional naming policy applied inside the wrapper's `<Output>`.
   */
  namePolicy?: NamePolicy<string>;

  /**
   * Optional name conflict resolver applied inside the wrapper's `<Output>`.
   */
  nameConflictResolver?: NameConflictResolver;
}

/**
 * Create a reusable test wrapper for testing Rust Alloy components.
 *
 * Wraps rendered output in `<Output>` and `<SourceFile path="test.rs">` and
 * provides a `defkey(name)` helper that pre-declares symbols in the file scope.
 *
 * @example
 * ```tsx
 * const { Wrapper, defkey } = createRustTestWrapper();
 * const userKey = defkey("User");
 * expect(<Wrapper>{userKey}</Wrapper>).toRenderTo("User");
 * ```
 */
export function createRustTestWrapper(
  options?: CreateRustTestWrapperOptions,
): TestWrapper {
  return createTestWrapper({
    filePath: "test.rs",
    useScope: useRustModuleScope,
    makeSymbol: (nk, scope) => createSymbol(RustOutputSymbol, nk, scope.spaces),
    SourceFile,
    namePolicy: options?.namePolicy,
    nameConflictResolver: options?.nameConflictResolver,
  });
}

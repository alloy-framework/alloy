import { Scope, type Children } from "@alloy-js/core";

import { createLexicalScope } from "../scopes/factories.js";
import { RustLexicalScope } from "../scopes/rust-lexical-scope.js";

/**
 * Props for {@link LexicalScope} when supplying an existing {@link RustLexicalScope}.
 */
export interface LexicalScopePropsWithValue {
  /**
   * An existing Rust lexical scope (such as {@link RustLexicalScope} or
   * {@link RustFunctionScope}).
   */
  value: RustLexicalScope;

  /**
   * Children rendered within the lexical scope.
   */
  children?: Children;
}

/**
 * Props for {@link LexicalScope} when creating a new {@link RustLexicalScope}.
 */
export interface LexicalScopePropsWithInfo {
  /**
   * Optional name for the created lexical scope.
   */
  name?: string;

  /**
   * Optional metadata attached to the created lexical scope.
   */
  metadata?: Record<string, unknown>;

  /**
   * Children rendered within the lexical scope.
   */
  children?: Children;
}

/**
 * Props for {@link LexicalScope}.
 */
export type LexicalScopeProps =
  | LexicalScopePropsWithValue
  | LexicalScopePropsWithInfo;

/**
 * Provides a Rust lexical scope for local variable bindings without emitting
 * surrounding curly braces.
 *
 * @example
 * ```tsx
 * <LexicalScope name="fn-body">
 *   <Declaration name="x">let <Name /> = 1;</Declaration>
 * </LexicalScope>
 * ```
 */
export function LexicalScope(props: LexicalScopeProps): Children {
  let scope: RustLexicalScope;

  if ("value" in props) {
    if (!(props.value instanceof RustLexicalScope)) {
      throw new Error(
        "LexicalScope value must be a RustLexicalScope instance.",
      );
    }
    scope = props.value;
  } else {
    scope = createLexicalScope(props.name, undefined, {
      metadata: props.metadata,
    });
  }

  return <Scope value={scope}>{props.children}</Scope>;
}

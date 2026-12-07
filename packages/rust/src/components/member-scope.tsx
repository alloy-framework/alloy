import { MemberScope as CoreMemberScope, type Children } from "@alloy-js/core";

import { createMemberScope } from "../scopes/factories.js";
import { RustMemberScope } from "../scopes/rust-member-scope.js";
import type { NamedTypeSymbol } from "../symbols/named-type-symbol.js";

/**
 * Props for {@link MemberScope} when supplying an existing {@link RustMemberScope}.
 */
export interface MemberScopePropsWithValue {
  /**
   * An existing Rust member scope (such as {@link RustMemberScope},
   * {@link RustImplScope}, or {@link RustTraitScope}).
   */
  value: RustMemberScope;

  /**
   * Children rendered within the member scope.
   */
  children?: Children;
}

/**
 * Props for {@link MemberScope} when creating a member scope from an owner symbol.
 */
export interface MemberScopePropsWithOwner {
  /**
   * The owning {@link NamedTypeSymbol} whose member spaces back this member scope.
   */
  ownerSymbol: NamedTypeSymbol;

  /**
   * Optional custom name for the created member scope.
   */
  name?: string;

  /**
   * Optional metadata attached to the created member scope.
   */
  metadata?: Record<string, unknown>;

  /**
   * Children rendered within the member scope.
   */
  children?: Children;
}

/**
 * Props for {@link MemberScope}.
 */
export type MemberScopeProps =
  | MemberScopePropsWithValue
  | MemberScopePropsWithOwner;

/**
 * Provides a Rust member scope for declaring and resolving members (fields,
 * enum variants, methods, and associated items) of an owning
 * {@link NamedTypeSymbol}.
 *
 * @example
 * ```tsx
 * <MemberScope ownerSymbol={structSym}>
 *   <MemberDeclaration name="name" pub>
 *     <MemberName />: String,
 *   </MemberDeclaration>
 * </MemberScope>
 * ```
 */
export function MemberScope(props: MemberScopeProps): Children {
  let scope: RustMemberScope;

  if ("value" in props) {
    if (!(props.value instanceof RustMemberScope)) {
      throw new Error("MemberScope value must be a RustMemberScope instance.");
    }
    scope = props.value;
  } else {
    scope = createMemberScope(props.ownerSymbol, undefined, {
      name: props.name,
      metadata: props.metadata,
    });
  }

  return <CoreMemberScope value={scope}>{props.children}</CoreMemberScope>;
}

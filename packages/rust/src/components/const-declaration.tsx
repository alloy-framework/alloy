import {
  computed,
  createContentSlot,
  createSymbolSlot,
  effect,
  MemberName,
  Name,
  onCleanup,
  type Children,
  type Namekey,
  type Refkey,
} from "@alloy-js/core";

import { useRustScope } from "../scopes/contexts.js";
import { RustImplScope } from "../scopes/rust-impl-scope.js";
import { RustTraitImplScope } from "../scopes/rust-trait-impl-scope.js";
import { RustTraitScope } from "../scopes/rust-trait-scope.js";
import { createConstSymbol } from "../symbols/factories.js";
import { normalizeAttributes, type AttributeInput } from "./attribute.jsx";
import { Declaration } from "./declaration.jsx";
import { toDocCommentNode } from "./doc-comment.jsx";
import { MemberDeclaration } from "./member-declaration.jsx";
import { applyVisibility, type RustVisibilityProps } from "./visibility.jsx";

/**
 * Props for {@link ConstDeclaration}.
 */
export interface ConstDeclarationProps extends RustVisibilityProps {
  /**
   * Constant name (or namekey), formatted as `SCREAMING_SNAKE_CASE` by the
   * default Rust naming policy.
   */
  name: string | Namekey;

  /**
   * Refkey or array of refkeys used to reference this constant.
   */
  refkey?: Refkey | Refkey[];

  /**
   * Explicit Rust type annotation (`const NAME: Type = ...;`). Captured via a
   * symbol slot so `memberRefkey()` resolves accesses on typed constants.
   */
  type: Children;

  /**
   * Outer attributes emitted above the constant.
   */
  attributes?: readonly AttributeInput[];

  /**
   * Outer documentation comment (`///`) emitted above the constant.
   */
  doc?: Children;

  /**
   * Constant initializer expression. May be omitted (or conditionally empty)
   * for abstract associated constants inside a {@link TraitDeclaration}.
   */
  children?: Children;
}

function assertNoTraitConstVisibility(pub: RustVisibilityProps["pub"]): void {
  if (pub !== undefined && pub !== false) {
    throw new Error(
      "Visibility modifiers (`pub`) are not allowed on items inside a trait declaration or trait impl block (Rust E0449).",
    );
  }
}

/**
 * Declares a Rust `const` item in a crate, module, or lexical/function scope,
 * or an associated constant inside an {@link ImplBlock} or
 * {@link TraitDeclaration}.
 *
 * @example
 * ```tsx
 * <ConstDeclaration name="max_retries" pub type="usize">
 *   3
 * </ConstDeclaration>
 * ```
 */
export function ConstDeclaration(props: ConstDeclarationProps): Children {
  const parentScope = useRustScope();
  const isInTrait = parentScope instanceof RustTraitScope;
  const isInTraitImpl = parentScope instanceof RustTraitImplScope;
  const isMember =
    parentScope instanceof RustImplScope || isInTrait || isInTraitImpl;

  if (isInTrait || isInTraitImpl) {
    assertNoTraitConstVisibility(props.pub);
  }

  const TypeSlot = createSymbolSlot();
  const constSymbol = createConstSymbol(props.name, {
    refkeys: props.refkey,
    type: TypeSlot.firstSymbol,
  });

  if (isInTrait || isInTraitImpl) {
    effect(() => {
      assertNoTraitConstVisibility(props.pub);
    });
  } else {
    applyVisibility(constSymbol, () => props.pub);
  }

  onCleanup(() => constSymbol.delete());

  const docNode = computed(() => toDocCommentNode(props.doc));
  const attrs = computed(() => normalizeAttributes(props.attributes));
  const InitSlot = createContentSlot();

  const content: Children = (
    <>
      const {isMember ? <MemberName /> : <Name />}
      {": "}
      <TypeSlot>{props.type}</TypeSlot>
      <InitSlot.WhenHasContent>{" = "}</InitSlot.WhenHasContent>
      <InitSlot>{() => props.children}</InitSlot>;
    </>
  );

  return isMember ? (
    <MemberDeclaration
      symbol={constSymbol}
      doc={docNode.value}
      attributes={attrs.value}
    >
      {content}
    </MemberDeclaration>
  ) : (
    <Declaration
      symbol={constSymbol}
      doc={docNode.value}
      attributes={attrs.value}
    >
      {content}
    </Declaration>
  );
}

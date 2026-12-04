import {
  onCleanup,
  Show,
  type Children,
  type Namekey,
  type Refkey,
} from "@alloy-js/core";

import { useRustScope } from "../scopes/contexts.js";
import { RustImplScope } from "../scopes/rust-impl-scope.js";
import { RustTraitScope } from "../scopes/rust-trait-scope.js";
import { createConstSymbol } from "../symbols/factories.js";
import { AttributeList } from "./attribute.jsx";
import { Declaration } from "./declaration.jsx";
import { DocCommentHeader } from "./doc-comment.jsx";
import { MemberDeclaration } from "./member-declaration.jsx";
import { Name } from "./name.jsx";
import type { RustVisibilityProps } from "./visibility.jsx";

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
   * Explicit Rust type annotation (`const NAME: Type = ...;`).
   */
  type: Children;

  /**
   * Outer attributes emitted above the constant.
   */
  attributes?: readonly Children[];

  /**
   * Outer documentation comment (`///`) emitted above the constant.
   */
  doc?: Children;

  /**
   * Constant initializer expression. May be omitted for abstract associated
   * constants inside a {@link TraitDeclaration}.
   */
  children?: Children;
}

/**
 * Declares a Rust `const` item in a crate/module scope, or an associated
 * constant inside an {@link ImplBlock} or {@link TraitDeclaration}.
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
  const isMember =
    parentScope instanceof RustImplScope ||
    parentScope instanceof RustTraitScope;

  const constSymbol = createConstSymbol(props.name, {
    refkeys: props.refkey,
    pub: props.pub,
  });
  onCleanup(() => constSymbol.delete());

  const content: Children = (
    <>
      const <Name />
      {": "}
      {props.type}
      <Show when={props.children !== undefined}>
        {" = "}
        {props.children}
      </Show>
      ;
    </>
  );

  return (
    <>
      <DocCommentHeader>{props.doc}</DocCommentHeader>
      <AttributeList attributes={props.attributes} endline />
      {isMember ? (
        <MemberDeclaration symbol={constSymbol}>{content}</MemberDeclaration>
      ) : (
        <Declaration symbol={constSymbol}>{content}</Declaration>
      )}
    </>
  );
}

import {
  Block,
  For,
  onCleanup,
  Show,
  type Children,
  type Namekey,
  type Refkey,
} from "@alloy-js/core";

import { createTraitScope } from "../scopes/factories.js";
import { createTraitSymbol } from "../symbols/factories.js";
import { AttributeList } from "./attribute.jsx";
import { Declaration } from "./declaration.jsx";
import { DocCommentHeader } from "./doc-comment.jsx";
import { MemberScope } from "./member-scope.jsx";
import { Name } from "./name.jsx";
import {
  TypeParameters,
  WhereClause,
  type TypeParameterInput,
} from "./type-parameters.jsx";
import type { RustVisibilityProps } from "./visibility.jsx";

/**
 * Props for {@link TraitDeclaration}.
 */
export interface TraitDeclarationProps extends RustVisibilityProps {
  /**
   * Trait name (or namekey), formatted using the active Rust naming policy.
   */
  name: string | Namekey;

  /**
   * Refkey or array of refkeys used to reference this trait.
   */
  refkey?: Refkey | Refkey[];

  /**
   * When `true`, declares an `unsafe trait`.
   */
  unsafe?: boolean;

  /**
   * Generic lifetimes, type parameters, and const generics for the trait.
   */
  typeParameters?: readonly TypeParameterInput[];

  /**
   * Supertrait bounds joined with ` + ` (e.g., `["Clone", "Debug"]`).
   */
  supertraits?: readonly Children[];

  /**
   * Optional `where` clause predicate content.
   */
  whereClause?: Children;

  /**
   * Outer attributes emitted above the trait.
   */
  attributes?: readonly Children[];

  /**
   * Outer documentation comment (`///`) emitted above the trait.
   */
  doc?: Children;

  /**
   * Trait items (associated types, associated constants, and methods).
   */
  children?: Children;
}

/**
 * Declares a Rust `trait` with a {@link RustTraitScope} for its generic
 * parameters, associated types, associated constants, and trait methods.
 *
 * @example
 * ```tsx
 * <TraitDeclaration name="Repository" pub supertraits={["Send", "Sync"]}>
 *   <List>
 *     <AssociatedType name="Item" />
 *     <FunctionDeclaration name="find" parameters={[{ name: "id", type: "u64" }]} returnType="Option<Self::Item>" />
 *   </List>
 * </TraitDeclaration>
 * ```
 */
export function TraitDeclaration(props: TraitDeclarationProps): Children {
  const traitSymbol = createTraitSymbol(props.name, {
    refkeys: props.refkey,
    pub: props.pub,
    isUnsafe: props.unsafe,
  });
  onCleanup(() => traitSymbol.delete());

  const traitScope = createTraitScope(traitSymbol);

  return (
    <>
      <DocCommentHeader>{props.doc}</DocCommentHeader>
      <AttributeList attributes={props.attributes} endline />
      <Declaration symbol={traitSymbol}>
        <MemberScope value={traitScope}>
          <group>
            {props.unsafe && "unsafe "}trait <Name />
            <TypeParameters params={props.typeParameters} />
            <Show
              when={Boolean(props.supertraits && props.supertraits.length > 0)}
            >
              {": "}
              <For each={props.supertraits!} joiner=" + ">
                {(supertrait) => supertrait}
              </For>
            </Show>
            <Show when={props.whereClause !== undefined}>
              <br />
              <WhereClause>{props.whereClause}</WhereClause>
              <br />
            </Show>
            <Show when={props.whereClause === undefined}> </Show>
          </group>
          <Block>{props.children}</Block>
        </MemberScope>
      </Declaration>
    </>
  );
}

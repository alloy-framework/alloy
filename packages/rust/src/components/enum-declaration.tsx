import {
  Block,
  childrenArray,
  For,
  Indent,
  onCleanup,
  Show,
  type Children,
  type Namekey,
  type Refkey,
} from "@alloy-js/core";

import { createMemberScope } from "../scopes/factories.js";
import { createEnumSymbol, createVariantSymbol } from "../symbols/factories.js";
import {
  AttributeList,
  DeriveAttribute,
  type AttributeTarget,
} from "./attribute.jsx";
import { Declaration } from "./declaration.jsx";
import { DocCommentHeader } from "./doc-comment.jsx";
import { MemberDeclaration } from "./member-declaration.jsx";
import { MemberScope } from "./member-scope.jsx";
import { Name } from "./name.jsx";
import {
  TypeParameters,
  WhereClause,
  type TypeParameterInput,
} from "./type-parameters.jsx";
import type { RustVisibilityProps } from "./visibility.jsx";

/**
 * Props for {@link EnumDeclaration}.
 */
export interface EnumDeclarationProps extends RustVisibilityProps {
  /**
   * Enum name (or namekey), formatted using the active Rust naming policy.
   */
  name: string | Namekey;

  /**
   * Refkey or array of refkeys used to reference this enum.
   */
  refkey?: Refkey | Refkey[];

  /**
   * Traits emitted in a `#[derive(...)]` attribute above the enum.
   */
  derives?: readonly AttributeTarget[];

  /**
   * Additional outer attributes emitted above the enum.
   */
  attributes?: readonly Children[];

  /**
   * Outer documentation comment (`///`) emitted above the enum.
   */
  doc?: Children;

  /**
   * Generic lifetimes, type parameters, and const generics for the enum.
   */
  typeParameters?: readonly TypeParameterInput[];

  /**
   * Optional `where` clause predicate content.
   */
  whereClause?: Children;

  /**
   * Enum variants (typically {@link EnumVariant} components).
   */
  children?: Children;
}

/**
 * Props for {@link EnumVariant}.
 */
export interface EnumVariantProps {
  /**
   * Variant name (or namekey), formatted using the active Rust naming policy.
   */
  name: string | Namekey;

  /**
   * Refkey or array of refkeys used to reference this variant (e.g., via
   * `memberRefkey(enumRef, variantRef)`).
   */
  refkey?: Refkey | Refkey[];

  /**
   * Outer attributes emitted above the variant.
   */
  attributes?: readonly Children[];

  /**
   * Outer documentation comment (`///`) emitted above the variant.
   */
  doc?: Children;

  /**
   * Explicit variant form: `"unit"`, `"tuple"`, or `"struct"`. When omitted,
   * inferred from `fields` (tuple), non-empty `children` (struct), or unit.
   */
  kind?: "unit" | "tuple" | "struct";

  /**
   * Element types for a tuple variant (`Variant(A, B),`).
   */
  fields?: readonly Children[];

  /**
   * Optional explicit discriminant value for a unit variant (`Red = 1,`).
   */
  discriminant?: Children;

  /**
   * Struct variant fields (typically {@link Field} components) or tuple
   * element children when `kind="tuple"`.
   */
  children?: Children;
}

function hasNonWhitespaceChildren(rawChildren: () => Children): boolean {
  const items = childrenArray(rawChildren);
  return items.some(
    (child) => !(typeof child === "string" && child.trim().length === 0),
  );
}

/**
 * Declares a Rust enum with a {@link MemberScope} for its generic parameters
 * and variants.
 *
 * @example
 * ```tsx
 * <EnumDeclaration name="Status" pub derives={["Debug", "Clone"]}>
 *   <List>
 *     <EnumVariant name="Active" />
 *     <EnumVariant name="Failed" fields={["String"]} />
 *   </List>
 * </EnumDeclaration>
 * ```
 */
export function EnumDeclaration(props: EnumDeclarationProps): Children {
  const enumSymbol = createEnumSymbol(props.name, {
    refkeys: props.refkey,
    pub: props.pub,
  });
  onCleanup(() => enumSymbol.delete());

  const enumScope = createMemberScope(enumSymbol);

  return (
    <>
      <DocCommentHeader>{props.doc}</DocCommentHeader>
      <Show when={Boolean(props.derives && props.derives.length > 0)}>
        <DeriveAttribute traits={props.derives!} />
        <hbr />
      </Show>
      <AttributeList attributes={props.attributes} endline />
      <Declaration symbol={enumSymbol}>
        <MemberScope value={enumScope}>
          <group>
            enum <Name />
            <TypeParameters params={props.typeParameters} />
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

/**
 * Declares a unit, tuple, or struct variant inside an {@link EnumDeclaration}.
 *
 * Struct variants automatically establish a {@link MemberScope} owned by the
 * variant symbol so {@link Field} components can be declared inside them.
 *
 * @example
 * ```tsx
 * <EnumVariant name="Move" kind="struct">
 *   <List>
 *     <Field name="x" type="i32" />
 *     <Field name="y" type="i32" />
 *   </List>
 * </EnumVariant>
 * ```
 */
export function EnumVariant(props: EnumVariantProps): Children {
  const variantSymbol = createVariantSymbol(props.name, {
    refkeys: props.refkey,
  });
  onCleanup(() => variantSymbol.delete());

  const tupleFields = props.fields ?? [];
  const hasChildren = hasNonWhitespaceChildren(() => props.children);
  const variantKind =
    props.kind ??
    (tupleFields.length > 0 ? "tuple" : hasChildren ? "struct" : "unit");

  const tupleItems =
    tupleFields.length > 0
      ? tupleFields
      : variantKind === "tuple"
        ? childrenArray(() => props.children).filter(
            (child) =>
              !(typeof child === "string" && child.trim().length === 0),
          )
        : [];

  return (
    <>
      <DocCommentHeader>{props.doc}</DocCommentHeader>
      <AttributeList attributes={props.attributes} endline />
      <MemberDeclaration symbol={variantSymbol}>
        <Name />
        <Show when={variantKind === "tuple"}>
          <group>
            (
            <Show when={tupleItems.length > 0}>
              <Indent softline trailingBreak>
                <For each={tupleItems} comma line ender={<ifBreak>,</ifBreak>}>
                  {(field) => field}
                </For>
              </Indent>
            </Show>
            )
          </group>
          ,
        </Show>
        <Show when={variantKind === "struct"}>
          {" "}
          <MemberScope ownerSymbol={variantSymbol}>
            <Block>{props.children}</Block>
          </MemberScope>
          ,
        </Show>
        <Show when={variantKind === "unit"}>
          <Show when={props.discriminant !== undefined}>
            {" = "}
            {props.discriminant}
          </Show>
          ,
        </Show>
      </MemberDeclaration>
    </>
  );
}

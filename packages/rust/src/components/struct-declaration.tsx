import {
  Block,
  For,
  Indent,
  onCleanup,
  Show,
  type Children,
  type Namekey,
  type Refkey,
} from "@alloy-js/core";

import { createMemberScope } from "../scopes/factories.js";
import { createFieldSymbol, createStructSymbol } from "../symbols/factories.js";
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
 * Props for {@link StructDeclaration}.
 */
export interface StructDeclarationProps extends RustVisibilityProps {
  /**
   * Struct name (or namekey), formatted using the active Rust naming policy.
   */
  name: string | Namekey;

  /**
   * Refkey or array of refkeys used to reference this struct.
   */
  refkey?: Refkey | Refkey[];

  /**
   * Traits emitted in a `#[derive(...)]` attribute above the struct.
   */
  derives?: readonly AttributeTarget[];

  /**
   * Additional outer attributes emitted above the struct.
   */
  attributes?: readonly Children[];

  /**
   * Outer documentation comment (`///`) emitted above the struct.
   */
  doc?: Children;

  /**
   * Generic lifetimes, type parameters, and const generics for the struct.
   */
  typeParameters?: readonly TypeParameterInput[];

  /**
   * Optional `where` clause predicate content.
   */
  whereClause?: Children;

  /**
   * When `true`, renders a unit struct (`struct Foo;`).
   */
  unit?: boolean;

  /**
   * When `true` (or when `types` is non-empty), renders a tuple struct
   * (`struct Foo(A, B);`).
   */
  tuple?: boolean;

  /**
   * Element types for a tuple struct (`struct Foo(T1, T2);`).
   */
  types?: readonly Children[];

  /**
   * Struct fields (typically {@link Field} components) for a named struct.
   */
  children?: Children;
}

/**
 * Props for {@link Field}.
 */
export interface FieldProps extends RustVisibilityProps {
  /**
   * Field name (or namekey), formatted using the active Rust naming policy.
   */
  name: string | Namekey;

  /**
   * Field type expression.
   */
  type: Children;

  /**
   * Refkey or array of refkeys used to reference this field (via `self.field`
   * inside `impl` scopes or `memberRefkey()` externally).
   */
  refkey?: Refkey | Refkey[];

  /**
   * Outer attributes emitted above the field.
   */
  attributes?: readonly Children[];

  /**
   * Outer documentation comment (`///`) emitted above the field.
   */
  doc?: Children;
}

/**
 * Declares a Rust struct (named, tuple, or unit), establishing a
 * {@link MemberScope} for its generic parameters and fields.
 *
 * @example
 * ```tsx
 * <StructDeclaration name="User" pub derives={["Debug", "Clone"]}>
 *   <List>
 *     <Field name="id" type="u64" pub />
 *     <Field name="name" type="String" pub />
 *   </List>
 * </StructDeclaration>
 * ```
 */
export function StructDeclaration(props: StructDeclarationProps): Children {
  const structSymbol = createStructSymbol(props.name, {
    refkeys: props.refkey,
    pub: props.pub,
  });
  onCleanup(() => structSymbol.delete());

  const structScope = createMemberScope(structSymbol);
  const isTuple = Boolean(
    props.tuple || (props.types && props.types.length > 0),
  );
  const tupleTypes = props.types ?? [];

  return (
    <>
      <DocCommentHeader>{props.doc}</DocCommentHeader>
      <Show when={Boolean(props.derives && props.derives.length > 0)}>
        <DeriveAttribute traits={props.derives!} />
        <hbr />
      </Show>
      <AttributeList attributes={props.attributes} endline />
      <Declaration symbol={structSymbol}>
        <MemberScope value={structScope}>
          <Show when={Boolean(props.unit)}>
            <group>
              struct <Name />
              <TypeParameters params={props.typeParameters} />
              <Show when={props.whereClause !== undefined}>
                <br />
                <WhereClause>{props.whereClause}</WhereClause>
              </Show>
              ;
            </group>
          </Show>
          <Show when={!props.unit && isTuple}>
            <group>
              struct <Name />
              <TypeParameters params={props.typeParameters} />
              <group>
                (
                <Show when={tupleTypes.length > 0}>
                  <Indent softline trailingBreak>
                    <For
                      each={tupleTypes}
                      comma
                      line
                      ender={<ifBreak>,</ifBreak>}
                    >
                      {(type) => type}
                    </For>
                  </Indent>
                </Show>
                )
              </group>
              <Show when={props.whereClause !== undefined}>
                <br />
                <WhereClause>{props.whereClause}</WhereClause>
              </Show>
              ;
            </group>
          </Show>
          <Show when={!props.unit && !isTuple}>
            <group>
              struct <Name />
              <TypeParameters params={props.typeParameters} />
              <Show when={props.whereClause !== undefined}>
                <br />
                <WhereClause>{props.whereClause}</WhereClause>
                <br />
              </Show>
              <Show when={props.whereClause === undefined}> </Show>
            </group>
            <Block>{props.children}</Block>
          </Show>
        </MemberScope>
      </Declaration>
    </>
  );
}

/**
 * Declares a field inside a {@link StructDeclaration} or a struct
 * {@link EnumVariant}, registering a member symbol in the owner's `fields`
 * space.
 *
 * @example
 * ```tsx
 * <Field name="email" type="String" pub doc="Primary email address." />
 * ```
 */
export function Field(props: FieldProps): Children {
  const fieldSymbol = createFieldSymbol(props.name, {
    refkeys: props.refkey,
    pub: props.pub,
  });
  onCleanup(() => fieldSymbol.delete());

  return (
    <>
      <DocCommentHeader>{props.doc}</DocCommentHeader>
      <AttributeList attributes={props.attributes} endline />
      <MemberDeclaration symbol={fieldSymbol}>
        <Name />
        {": "}
        {props.type},
      </MemberDeclaration>
    </>
  );
}

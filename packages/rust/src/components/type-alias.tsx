import {
  onCleanup,
  Show,
  type Children,
  type Namekey,
  type Refkey,
} from "@alloy-js/core";

import { createMemberScope } from "../scopes/factories.js";
import { createTypeAliasSymbol } from "../symbols/factories.js";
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
 * Props for {@link TypeAlias}.
 */
export interface TypeAliasProps extends RustVisibilityProps {
  /**
   * Type alias name (or namekey), formatted using the active Rust naming
   * policy.
   */
  name: string | Namekey;

  /**
   * Refkey or array of refkeys used to reference this type alias.
   */
  refkey?: Refkey | Refkey[];

  /**
   * Generic lifetimes, type parameters, and const generics for the alias.
   */
  typeParameters?: readonly TypeParameterInput[];

  /**
   * Optional `where` clause predicate content.
   */
  whereClause?: Children;

  /**
   * Outer attributes emitted above the type alias.
   */
  attributes?: readonly Children[];

  /**
   * Outer documentation comment (`///`) emitted above the type alias.
   */
  doc?: Children;

  /**
   * Aliased target type expression (`type Name<T> = Target;`).
   */
  children?: Children;
}

/**
 * Declares a Rust `type` alias, creating type parameter symbols in a
 * {@link MemberScope} so generic parameters can be referenced in the aliased
 * type expression.
 *
 * @example
 * ```tsx
 * <TypeAlias name="ServiceResult" pub typeParameters={[{ name: "T", refkey: tRef }]}>
 *   {code`Result<${tRef}, ServiceError>`}
 * </TypeAlias>
 * ```
 */
export function TypeAlias(props: TypeAliasProps): Children {
  const typeAliasSymbol = createTypeAliasSymbol(props.name, {
    refkeys: props.refkey,
    pub: props.pub,
  });
  onCleanup(() => typeAliasSymbol.delete());

  const aliasScope = createMemberScope(typeAliasSymbol);

  return (
    <>
      <DocCommentHeader>{props.doc}</DocCommentHeader>
      <AttributeList attributes={props.attributes} endline />
      <Declaration symbol={typeAliasSymbol}>
        <MemberScope value={aliasScope}>
          <group>
            type <Name />
            <TypeParameters params={props.typeParameters} />
            <Show when={props.whereClause !== undefined}>
              <br />
              <WhereClause>{props.whereClause}</WhereClause>
            </Show>
          </group>
          {" = "}
          {props.children};
        </MemberScope>
      </Declaration>
    </>
  );
}

import {
  onCleanup,
  Show,
  type Children,
  type Namekey,
  type Refkey,
} from "@alloy-js/core";

import { createAssociatedTypeSymbol } from "../symbols/factories.js";
import { AttributeList } from "./attribute.jsx";
import { DocCommentHeader } from "./doc-comment.jsx";
import { MemberDeclaration } from "./member-declaration.jsx";
import { Name } from "./name.jsx";

/**
 * Props for {@link AssociatedType}.
 */
export interface AssociatedTypeProps {
  /**
   * Associated type name (or namekey), formatted using the active Rust naming
   * policy.
   */
  name: string | Namekey;

  /**
   * Refkey or array of refkeys used to reference this associated type.
   */
  refkey?: Refkey | Refkey[];

  /**
   * Optional trait bound constraint (e.g., `"Display + Send"`).
   */
  constraint?: Children;

  /**
   * Optional outer attributes emitted above the associated type.
   */
  attributes?: readonly Children[];

  /**
   * Optional outer documentation comment (`///`).
   */
  doc?: Children;

  /**
   * Assigned concrete type (in an `impl` block) or default type (in a trait):
   * `type Item = String;`.
   */
  children?: Children;
}

/**
 * Declares an associated type inside a {@link TraitDeclaration} or
 * {@link ImplBlock}, registering it in the owner's `associated-types` member
 * space.
 *
 * @example
 * ```tsx
 * <AssociatedType name="Item" constraint="Display" />
 * <AssociatedType name="Item">String</AssociatedType>
 * ```
 */
export function AssociatedType(props: AssociatedTypeProps): Children {
  const associatedTypeSymbol = createAssociatedTypeSymbol(props.name, {
    refkeys: props.refkey,
  });
  onCleanup(() => associatedTypeSymbol.delete());

  return (
    <>
      <DocCommentHeader>{props.doc}</DocCommentHeader>
      <AttributeList attributes={props.attributes} endline />
      <MemberDeclaration symbol={associatedTypeSymbol}>
        type <Name />
        <Show when={props.constraint !== undefined}>
          {": "}
          {props.constraint}
        </Show>
        <Show when={props.children !== undefined}>
          {" = "}
          {props.children}
        </Show>
        ;
      </MemberDeclaration>
    </>
  );
}

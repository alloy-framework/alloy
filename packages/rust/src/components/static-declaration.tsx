import {
  onCleanup,
  Show,
  type Children,
  type Namekey,
  type Refkey,
} from "@alloy-js/core";

import { createStaticSymbol } from "../symbols/factories.js";
import { AttributeList } from "./attribute.jsx";
import { Declaration } from "./declaration.jsx";
import { DocCommentHeader } from "./doc-comment.jsx";
import { Name } from "./name.jsx";
import type { RustVisibilityProps } from "./visibility.jsx";

/**
 * Props for {@link StaticDeclaration}.
 */
export interface StaticDeclarationProps extends RustVisibilityProps {
  /**
   * Static item name (or namekey), formatted as `SCREAMING_SNAKE_CASE` by the
   * default Rust naming policy.
   */
  name: string | Namekey;

  /**
   * Refkey or array of refkeys used to reference this static item.
   */
  refkey?: Refkey | Refkey[];

  /**
   * When `true`, declares a `static mut` item.
   */
  mutable?: boolean;

  /**
   * Explicit Rust type annotation (`static NAME: Type = ...;`).
   */
  type: Children;

  /**
   * Outer attributes emitted above the static item.
   */
  attributes?: readonly Children[];

  /**
   * Outer documentation comment (`///`) emitted above the static item.
   */
  doc?: Children;

  /**
   * Static initializer expression.
   */
  children?: Children;
}

/**
 * Declares a Rust `static` or `static mut` item in the enclosing crate or
 * module scope.
 *
 * @example
 * ```tsx
 * <StaticDeclaration name="default_host" pub type="&str">
 *   "127.0.0.1"
 * </StaticDeclaration>
 * ```
 */
export function StaticDeclaration(props: StaticDeclarationProps): Children {
  const staticSymbol = createStaticSymbol(props.name, {
    refkeys: props.refkey,
    pub: props.pub,
  });
  onCleanup(() => staticSymbol.delete());

  return (
    <>
      <DocCommentHeader>{props.doc}</DocCommentHeader>
      <AttributeList attributes={props.attributes} endline />
      <Declaration symbol={staticSymbol}>
        static {props.mutable && "mut "}
        <Name />
        {": "}
        {props.type}
        <Show when={props.children !== undefined}>
          {" = "}
          {props.children}
        </Show>
        ;
      </Declaration>
    </>
  );
}

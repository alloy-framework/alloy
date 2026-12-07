import {
  computed,
  createContentSlot,
  createSymbolSlot,
  Name,
  onCleanup,
  type Children,
  type Namekey,
  type Refkey,
} from "@alloy-js/core";

import { createStaticSymbol } from "../symbols/factories.js";
import { normalizeAttributes, type AttributeInput } from "./attribute.jsx";
import { Declaration } from "./declaration.jsx";
import { toDocCommentNode } from "./doc-comment.jsx";
import { applyVisibility, type RustVisibilityProps } from "./visibility.jsx";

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
   * Explicit Rust type annotation (`static NAME: Type = ...;`). Captured via a
   * symbol slot so `memberRefkey()` resolves accesses on typed statics.
   */
  type: Children;

  /**
   * Outer attributes emitted above the static item.
   */
  attributes?: readonly AttributeInput[];

  /**
   * Outer documentation comment (`///`) emitted above the static item.
   */
  doc?: Children;

  /**
   * Static initializer expression. May be omitted (or conditionally empty) for
   * `extern` static declarations.
   */
  children?: Children;
}

/**
 * Declares a Rust `static` or `static mut` item in the enclosing crate,
 * module, or lexical scope.
 *
 * @example
 * ```tsx
 * <StaticDeclaration name="default_host" pub type="&str">
 *   "127.0.0.1"
 * </StaticDeclaration>
 * ```
 */
export function StaticDeclaration(props: StaticDeclarationProps): Children {
  const TypeSlot = createSymbolSlot();
  const staticSymbol = createStaticSymbol(props.name, {
    refkeys: props.refkey,
    type: TypeSlot.firstSymbol,
  });
  applyVisibility(staticSymbol, () => props.pub);
  onCleanup(() => staticSymbol.delete());

  const docNode = computed(() => toDocCommentNode(props.doc));
  const attrs = computed(() => normalizeAttributes(props.attributes));
  const InitSlot = createContentSlot();

  return (
    <Declaration
      symbol={staticSymbol}
      doc={docNode.value}
      attributes={attrs.value}
    >
      static {props.mutable && "mut "}
      <Name />
      {": "}
      <TypeSlot>{props.type}</TypeSlot>
      <InitSlot.WhenHasContent>{" = "}</InitSlot.WhenHasContent>
      <InitSlot>{() => props.children}</InitSlot>;
    </Declaration>
  );
}

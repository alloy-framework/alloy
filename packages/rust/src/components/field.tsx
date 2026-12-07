import {
  computed,
  createNamedContext,
  createSymbol,
  createSymbolSlot,
  effect,
  MemberName,
  onCleanup,
  useBinder,
  useContext,
  type Children,
  type ComponentContext,
  type Namekey,
  type Refkey,
} from "@alloy-js/core";

import { useRustNamePolicy } from "../name-policy.js";
import { useRustScope } from "../scopes/contexts.js";
import { RustLexicalScope } from "../scopes/rust-lexical-scope.js";
import { createFieldSymbol } from "../symbols/factories.js";
import { RustOutputSymbol } from "../symbols/rust-output-symbol.js";
import { normalizeAttributes, type AttributeInput } from "./attribute.jsx";
import { toDocCommentNode } from "./doc-comment.jsx";
import { MemberDeclaration } from "./member-declaration.jsx";
import { applyVisibility, type RustVisibilityProps } from "./visibility.jsx";

/**
 * Context indicating that {@link Field} is being rendered inside a struct
 * {@link EnumVariant}, where Rust forbids visibility modifiers (E0449) and
 * fields are scoped to the variant rather than a struct `NamedTypeSymbol`.
 *
 * @internal
 */
export const StructVariantFieldContext: ComponentContext<boolean> =
  createNamedContext("RustStructVariantField");

/**
 * Props for {@link Field}.
 */
export interface FieldProps extends RustVisibilityProps {
  /**
   * Field name (or namekey), formatted using the active Rust naming policy.
   */
  name: string | Namekey;

  /**
   * Field type expression. Captured via a symbol slot so chained
   * `memberRefkey()` accesses resolve through typed fields.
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
  attributes?: readonly AttributeInput[];

  /**
   * Outer documentation comment (`///`) emitted above the field.
   */
  doc?: Children;
}

function assertNoVariantFieldVisibility(pub: RustVisibilityProps["pub"]): void {
  if (pub !== undefined && pub !== false) {
    throw new Error(
      "Visibility modifiers (`pub`) are not allowed on fields inside a struct enum variant (Rust E0449).",
    );
  }
}

/**
 * Declares a field inside a {@link StructDeclaration} or a struct
 * {@link EnumVariant}, registering a field symbol with typed symbol flow.
 *
 * Does not emit a trailing comma; separate fields with
 * `<List comma hardline enderPunctuation>` or
 * `<For comma hardline enderPunctuation>`.
 *
 * @example
 * ```tsx
 * <StructDeclaration name="User" pub>
 *   <List comma hardline enderPunctuation>
 *     <Field name="id" type="u64" pub />
 *     <Field name="email" type="String" pub doc="Primary email address." />
 *   </List>
 * </StructDeclaration>
 * ```
 */
export function Field(props: FieldProps): Children {
  const TypeSlot = createSymbolSlot();
  const inStructVariant = Boolean(useContext(StructVariantFieldContext));

  let fieldSymbol: RustOutputSymbol;

  if (inStructVariant) {
    assertNoVariantFieldVisibility(props.pub);
    effect(() => {
      assertNoVariantFieldVisibility(props.pub);
    });

    const scope = useRustScope();
    if (!(scope instanceof RustLexicalScope)) {
      throw new Error(
        "Struct enum variant Field must be rendered inside a variant lexical scope.",
      );
    }
    const binder = scope.binder ?? useBinder();
    fieldSymbol = createSymbol(RustOutputSymbol, props.name, scope.values, {
      binder,
      refkeys: props.refkey,
      namePolicy: useRustNamePolicy().for("field"),
      symbolKind: "field",
      type: TypeSlot.firstSymbol,
    });
  } else {
    fieldSymbol = createFieldSymbol(props.name, {
      refkeys: props.refkey,
      type: TypeSlot.firstSymbol,
    });
    applyVisibility(fieldSymbol, () => props.pub);
  }

  onCleanup(() => fieldSymbol.delete());

  const docNode = computed(() => toDocCommentNode(props.doc));
  const attrs = computed(() => normalizeAttributes(props.attributes));

  return (
    <MemberDeclaration
      symbol={fieldSymbol}
      doc={docNode.value}
      attributes={attrs.value}
    >
      <MemberName />: <TypeSlot>{props.type}</TypeSlot>
    </MemberDeclaration>
  );
}

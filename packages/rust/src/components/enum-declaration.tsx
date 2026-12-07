import {
  Block,
  computed,
  createContentSlot,
  For,
  Indent,
  isComponentCreator,
  isRefkey,
  MemberName,
  Name,
  onCleanup,
  REFKEYABLE,
  Scope,
  Show,
  type Children,
  type Namekey,
  type Refkey,
} from "@alloy-js/core";

import {
  createGenericScope,
  createLexicalScope,
  createMemberScope,
} from "../scopes/factories.js";
import { createEnumSymbol, createVariantSymbol } from "../symbols/factories.js";
import {
  AttributeList,
  normalizeAttributes,
  type AttributeInput,
  type AttributeTarget,
} from "./attribute.jsx";
import { Declaration } from "./declaration.jsx";
import { DocCommentHeader, toDocCommentNode } from "./doc-comment.jsx";
import { StructVariantFieldContext } from "./field.jsx";
import { MemberDeclaration } from "./member-declaration.jsx";
import { MemberScope } from "./member-scope.jsx";
import {
  registerTypeWhereClause,
  TypeParameters,
  type TypeParameterInput,
} from "./type-parameters.jsx";
import { applyVisibility, type RustVisibilityProps } from "./visibility.jsx";
import {
  DeclarationWhereClause,
  hasWhereClauseContent,
  type WhereClauseInput,
} from "./where-clause.jsx";

/**
 * Structured element descriptor for a tuple enum variant field. Visibility
 * (`pub`) is intentionally omitted because Rust forbids visibility modifiers
 * on enum variant fields (E0449).
 */
export interface TupleVariantFieldDescriptor {
  /**
   * Tuple variant element type expression.
   */
  readonly type: Children;

  /**
   * Optional outer documentation comment (`///`) for the tuple element.
   */
  readonly doc?: Children;

  /**
   * Optional outer attributes for the tuple element.
   */
  readonly attributes?: readonly AttributeInput[];
}

/**
 * Element input accepted by {@link EnumVariantProps.tuple}: either a raw type
 * expression or a {@link TupleVariantFieldDescriptor}.
 */
export type TupleVariantFieldInput = Children | TupleVariantFieldDescriptor;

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
  attributes?: readonly AttributeInput[];

  /**
   * Outer documentation comment (`///`) emitted above the enum.
   */
  doc?: Children;

  /**
   * Generic lifetimes, type parameters, and const generics for the enum.
   */
  typeParameters?: readonly TypeParameterInput[];

  /**
   * Optional `where` clause predicate or list of predicates.
   */
  whereClause?: WhereClauseInput;

  /**
   * Enum variants (typically {@link EnumVariant} components separated with
   * `<List comma hardline enderPunctuation>`).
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
  attributes?: readonly AttributeInput[];

  /**
   * Outer documentation comment (`///`) emitted above the variant.
   */
  doc?: Children;

  /**
   * Explicit variant form: `"unit"` (`Variant`), `"tuple"` (`Variant(A, B)`),
   * or `"struct"` (`Variant { ... }`). When omitted, inferred from `tuple`
   * (tuple), non-empty `children` (struct), or unit.
   */
  kind?: "unit" | "tuple" | "struct";

  /**
   * Element types or descriptors for a tuple variant (`Variant(A, B)`).
   */
  tuple?: readonly TupleVariantFieldInput[];

  /**
   * Optional explicit discriminant value, supported on unit, tuple, and struct
   * variants (Rust 1.66+, e.g., `Red = 1`, `Code(u8) = 2`, `Move { x: i32 } = 3`).
   */
  discriminant?: Children;

  /**
   * Struct variant fields (typically {@link Field} components separated with
   * `<List comma hardline enderPunctuation>`).
   */
  children?: Children;
}

function isTupleVariantFieldDescriptor(
  value: TupleVariantFieldInput,
): value is TupleVariantFieldDescriptor {
  if (
    typeof value !== "object" ||
    value === null ||
    Array.isArray(value) ||
    isRefkey(value) ||
    REFKEYABLE in value ||
    isComponentCreator(value)
  ) {
    return false;
  }

  return "type" in value;
}

interface TupleVariantFieldEntryProps {
  field: TupleVariantFieldInput;
}

function TupleVariantFieldEntry(props: TupleVariantFieldEntryProps): Children {
  if (!isTupleVariantFieldDescriptor(props.field)) {
    return props.field;
  }

  const desc = props.field;
  return (
    <>
      <DocCommentHeader>{desc.doc}</DocCommentHeader>
      <AttributeList attributes={desc.attributes} endline />
      {desc.type}
    </>
  );
}

/**
 * Declares a Rust enum with a {@link RustGenericScope} for its generic
 * parameters and a {@link MemberScope} for its variants.
 *
 * @example
 * ```tsx
 * <EnumDeclaration name="Status" pub derives={["Debug", "Clone"]}>
 *   <List comma hardline enderPunctuation>
 *     <EnumVariant name="Active" />
 *     <EnumVariant name="Failed" tuple={["String"]} />
 *   </List>
 * </EnumDeclaration>
 * ```
 */
export function EnumDeclaration(props: EnumDeclarationProps): Children {
  const enumSymbol = createEnumSymbol(props.name, {
    refkeys: props.refkey,
  });
  applyVisibility(enumSymbol, () => props.pub);
  registerTypeWhereClause(enumSymbol, () => props.whereClause);
  onCleanup(() => enumSymbol.delete());

  const genericScope = createGenericScope(`${enumSymbol.name} generics`);
  const enumScope = createMemberScope(enumSymbol, genericScope);
  onCleanup(() => {
    enumScope.parent = undefined;
    genericScope.parent = undefined;
  });

  const docNode = computed(() => toDocCommentNode(props.doc));
  const attrs = computed(() =>
    normalizeAttributes(props.attributes, props.derives),
  );
  const hasWhere = computed(() => hasWhereClauseContent(props.whereClause));

  return (
    <Scope value={genericScope}>
      <Declaration
        symbol={enumSymbol}
        doc={docNode.value}
        attributes={attrs.value}
      >
        enum <Name />
        <TypeParameters
          parameters={props.typeParameters}
          ownerSymbol={enumSymbol}
        />
        <DeclarationWhereClause whereClause={props.whereClause} trailingComma />
        <Show when={hasWhere.value}>
          <hbr />
        </Show>
        <Show when={!hasWhere.value}> </Show>
        <MemberScope value={enumScope}>
          <Block>{props.children}</Block>
        </MemberScope>
      </Declaration>
    </Scope>
  );
}

/**
 * Declares a unit, tuple, or struct variant inside an {@link EnumDeclaration}.
 *
 * Does not emit a trailing comma; separate variants with
 * `<List comma hardline enderPunctuation>` or
 * `<For comma hardline enderPunctuation>`.
 *
 * Struct variants establish a scoped variant field context so {@link Field}
 * components can be declared inside them (while forbidding `pub` modifiers).
 *
 * @example
 * ```tsx
 * <EnumVariant name="Move" kind="struct">
 *   <List comma hardline enderPunctuation>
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

  const variantScope = createLexicalScope(`${variantSymbol.name} fields`);
  onCleanup(() => {
    variantScope.parent = undefined;
  });

  const docNode = computed(() => toDocCommentNode(props.doc));
  const attrs = computed(() => normalizeAttributes(props.attributes));
  const explicitKind = computed<"unit" | "tuple" | "struct" | "auto">(() => {
    if (props.kind !== undefined) {
      return props.kind;
    }
    if (props.tuple !== undefined) {
      return "tuple";
    }
    return "auto";
  });

  const tupleFields = computed(() => props.tuple ?? []);
  const BodySlot = createContentSlot();

  return (
    <MemberDeclaration
      symbol={variantSymbol}
      doc={docNode.value}
      attributes={attrs.value}
    >
      <MemberName />
      <Show when={explicitKind.value === "tuple"}>
        <group>
          (
          <Show when={tupleFields.value.length > 0}>
            <Indent softline trailingBreak>
              <For
                each={tupleFields.value}
                comma
                line
                ender={<ifBreak>,</ifBreak>}
              >
                {(field) => <TupleVariantFieldEntry field={field} />}
              </For>
            </Indent>
          </Show>
          )
        </group>
      </Show>
      <Show when={explicitKind.value === "struct"}>
        {" "}
        <Scope value={variantScope}>
          <StructVariantFieldContext.Provider value={true}>
            <Block>{props.children}</Block>
          </StructVariantFieldContext.Provider>
        </Scope>
      </Show>
      <Show when={explicitKind.value === "auto"}>
        <BodySlot.WhenHasContent>{" {"}</BodySlot.WhenHasContent>
        <Scope value={variantScope}>
          <StructVariantFieldContext.Provider value={true}>
            <Indent
              hardline={BodySlot.hasContent}
              nobreak={BodySlot.isEmpty}
              trailingBreak={BodySlot.hasContent}
            >
              <BodySlot>{() => props.children}</BodySlot>
            </Indent>
          </StructVariantFieldContext.Provider>
        </Scope>
        <BodySlot.WhenHasContent>{"}"}</BodySlot.WhenHasContent>
      </Show>
      <Show when={props.discriminant !== undefined}>
        {" = "}
        {props.discriminant}
      </Show>
    </MemberDeclaration>
  );
}

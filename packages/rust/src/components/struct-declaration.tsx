import {
  computed,
  createContentSlot,
  effect,
  For,
  Indent,
  isComponentCreator,
  isRefkey,
  Name,
  onCleanup,
  REFKEYABLE,
  Scope,
  shallowRef,
  Show,
  type Children,
  type Namekey,
  type Refkey,
} from "@alloy-js/core";

import { useRustScope } from "../scopes/contexts.js";
import { createGenericScope, createMemberScope } from "../scopes/factories.js";
import { RustLexicalScope } from "../scopes/rust-lexical-scope.js";
import { RustModuleScope } from "../scopes/rust-module-scope.js";
import { createStructSymbol } from "../symbols/factories.js";
import {
  AttributeList,
  normalizeAttributes,
  type AttributeInput,
  type AttributeTarget,
} from "./attribute.jsx";
import { DeclarationBlock } from "./declaration-block.jsx";
import { Declaration } from "./declaration.jsx";
import { DocCommentHeader, toDocCommentNode } from "./doc-comment.jsx";
import { MemberScope } from "./member-scope.jsx";
import {
  registerTypeWhereClause,
  TypeParameters,
  type TypeParameterInput,
} from "./type-parameters.jsx";
import {
  applyVisibility,
  VisibilityPrefix,
  type RustVisibilityProps,
} from "./visibility.jsx";
import {
  DeclarationWhereClause,
  hasWhereClauseContent,
  type WhereClauseInput,
} from "./where-clause.jsx";

/**
 * Structured element descriptor for a tuple struct field, allowing optional
 * visibility (`pub`), attributes, and documentation comments.
 */
export interface TupleFieldDescriptor extends RustVisibilityProps {
  /**
   * Tuple element type expression.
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
 * Element input accepted by {@link StructDeclarationProps.tuple}: either a raw
 * type expression or a {@link TupleFieldDescriptor}.
 */
export type TupleFieldInput = Children | TupleFieldDescriptor;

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
  attributes?: readonly AttributeInput[];

  /**
   * Outer documentation comment (`///`) emitted above the struct.
   */
  doc?: Children;

  /**
   * Generic lifetimes, type parameters, and const generics for the struct.
   */
  typeParameters?: readonly TypeParameterInput[];

  /**
   * Optional `where` clause predicate or list of predicates.
   */
  whereClause?: WhereClauseInput;

  /**
   * Explicit struct form: `"unit"` (`struct Foo;`), `"tuple"`
   * (`struct Foo(A, B);`), or `"struct"` (`struct Foo { ... }`). When omitted,
   * inferred from `tuple` (tuple), non-empty `children` (struct), or unit.
   */
  kind?: "unit" | "tuple" | "struct";

  /**
   * Element types or descriptors for a tuple struct (`struct Foo(pub T, u32);`).
   */
  tuple?: readonly TupleFieldInput[];

  /**
   * Struct fields (typically {@link Field} components separated with
   * `<List comma hardline enderPunctuation>`) for a named struct.
   */
  children?: Children;
}

function isTupleFieldDescriptor(
  value: TupleFieldInput,
): value is TupleFieldDescriptor {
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

interface TupleFieldEntryProps {
  field: TupleFieldInput;
}

function TupleFieldEntry(props: TupleFieldEntryProps): Children {
  if (!isTupleFieldDescriptor(props.field)) {
    return props.field;
  }

  const desc = props.field;
  return (
    <>
      <DocCommentHeader>{desc.doc}</DocCommentHeader>
      <AttributeList attributes={desc.attributes} endline />
      <VisibilityPrefix pub={desc.pub} />
      {desc.type}
    </>
  );
}

/**
 * Declares a Rust struct (named, tuple, or unit), establishing a
 * {@link RustGenericScope} for its generic parameters and a
 * {@link MemberScope} for its named fields.
 *
 * @example
 * ```tsx
 * <StructDeclaration name="User" pub derives={["Debug", "Clone"]}>
 *   <List comma hardline enderPunctuation>
 *     <Field name="id" type="u64" pub />
 *     <Field name="name" type="String" pub />
 *   </List>
 * </StructDeclaration>
 * ```
 */
export function StructDeclaration(props: StructDeclarationProps): Children {
  const parentScope = useRustScope();
  const initialHasValueConstructor =
    props.kind === "unit" ||
    props.kind === "tuple" ||
    (props.kind === undefined &&
      (props.tuple !== undefined || props.children === undefined));

  const structSymbol = createStructSymbol(props.name, {
    refkeys: props.refkey,
    hasValueConstructor: initialHasValueConstructor,
  });
  applyVisibility(structSymbol, () => props.pub);
  registerTypeWhereClause(structSymbol, () => props.whereClause);
  onCleanup(() => structSymbol.delete());

  const genericScope = createGenericScope(`${structSymbol.name} generics`);
  const structScope = createMemberScope(structSymbol, genericScope);
  onCleanup(() => {
    structScope.parent = undefined;
    genericScope.parent = undefined;
  });

  const docNode = computed(() => toDocCommentNode(props.doc));
  const attrs = computed(() =>
    normalizeAttributes(props.attributes, props.derives),
  );
  const hasWhere = computed(() => hasWhereClauseContent(props.whereClause));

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
  const bodyMounted = shallowRef(false);

  // Keep hasValueConstructor and namespace registration synced reactively when
  // `kind` / `tuple` / auto-detected body emptiness changes. Wait for BodySlot
  // to mount in `"auto"` mode so its default `isEmpty === false` never removes
  // a unit struct from `values` before sibling items register.
  effect(() => {
    const kind = explicitKind.value;
    if (kind === "auto" && !bodyMounted.value) {
      return;
    }

    const nextHasValueCtor =
      kind === "unit" || kind === "tuple"
        ? true
        : kind === "struct"
          ? false
          : BodySlot.isEmpty;

    if (nextHasValueCtor !== structSymbol.hasValueConstructor) {
      structSymbol.hasValueConstructor = nextHasValueCtor;
      if (
        parentScope instanceof RustModuleScope ||
        parentScope instanceof RustLexicalScope
      ) {
        structSymbol.spaces = nextHasValueCtor
          ? [parentScope.types, parentScope.values]
          : parentScope.types;
      }
    }
  });

  return (
    <Scope value={genericScope}>
      <Declaration
        symbol={structSymbol}
        doc={docNode.value}
        attributes={attrs.value}
      >
        <Show when={explicitKind.value === "unit"}>
          struct <Name />
          <TypeParameters
            parameters={props.typeParameters}
            ownerSymbol={structSymbol}
          />
          <DeclarationWhereClause
            whereClause={props.whereClause}
            trailingComma={false}
          />
          ;
        </Show>
        <Show when={explicitKind.value === "tuple"}>
          struct <Name />
          <TypeParameters
            parameters={props.typeParameters}
            ownerSymbol={structSymbol}
          />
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
                  {(field) => <TupleFieldEntry field={field} />}
                </For>
              </Indent>
            </Show>
            )
          </group>
          <DeclarationWhereClause
            whereClause={props.whereClause}
            trailingComma={false}
          />
          ;
        </Show>
        <Show when={explicitKind.value === "struct"}>
          struct <Name />
          <TypeParameters
            parameters={props.typeParameters}
            ownerSymbol={structSymbol}
          />
          <DeclarationWhereClause
            whereClause={props.whereClause}
            trailingComma
          />
          <MemberScope value={structScope}>
            <DeclarationBlock newline={hasWhere.value}>
              {props.children}
            </DeclarationBlock>
          </MemberScope>
        </Show>
        <Show when={explicitKind.value === "auto"}>
          struct <Name />
          <TypeParameters
            parameters={props.typeParameters}
            ownerSymbol={structSymbol}
          />
          <DeclarationWhereClause
            whereClause={props.whereClause}
            trailingComma={BodySlot.hasContent}
          />
          <BodySlot.WhenEmpty>;</BodySlot.WhenEmpty>
          <BodySlot.WhenHasContent>
            <Show when={hasWhere.value}>
              <hbr />
            </Show>
            <Show when={!hasWhere.value}> </Show>
            {"{"}
          </BodySlot.WhenHasContent>
          <MemberScope value={structScope}>
            <Indent
              hardline={BodySlot.hasContent}
              nobreak={BodySlot.isEmpty}
              trailingBreak={BodySlot.hasContent}
            >
              <BodySlot>
                {() => {
                  bodyMounted.value = true;
                  return props.children;
                }}
              </BodySlot>
            </Indent>
          </MemberScope>
          <BodySlot.WhenHasContent>{"}"}</BodySlot.WhenHasContent>
        </Show>
      </Declaration>
    </Scope>
  );
}

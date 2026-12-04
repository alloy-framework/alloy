import {
  computed,
  createSymbolSlot,
  Name,
  onCleanup,
  Scope,
  Show,
  type Children,
  type Namekey,
  type Refkey,
} from "@alloy-js/core";

import { createGenericScope } from "../scopes/factories.js";
import { createTypeAliasSymbol } from "../symbols/factories.js";
import { normalizeAttributes, type AttributeInput } from "./attribute.jsx";
import { Declaration } from "./declaration.jsx";
import { toDocCommentNode } from "./doc-comment.jsx";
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
   * Optional `where` clause predicate or list of predicates (rendered before
   * `= Target` as required for free type aliases in stable Rust).
   */
  whereClause?: WhereClauseInput;

  /**
   * Outer attributes emitted above the type alias.
   */
  attributes?: readonly AttributeInput[];

  /**
   * Outer documentation comment (`///`) emitted above the type alias.
   */
  doc?: Children;

  /**
   * Aliased target type expression (`type Name<T> = Target;`). Tracked via a
   * symbol slot so `memberRefkey()` and typed parameter/field member accesses
   * resolve transparently through the alias while preserving the alias name.
   */
  children: Children;
}

/**
 * Declares a Rust `type` alias, creating generic parameter symbols in a
 * {@link RustGenericScope} and tracking its aliased target symbol so member
 * resolution (`Alias::new`, `param.field` for `param: Alias`) works
 * transparently while preserving the alias name.
 *
 * @example
 * ```tsx
 * <TypeAlias name="ServiceResult" pub typeParameters={[{ name: "T", refkey: tRef }]}>
 *   {code`Result<${tRef}, ServiceError>`}
 * </TypeAlias>
 * ```
 */
export function TypeAlias(props: TypeAliasProps): Children {
  const TargetSlot = createSymbolSlot();
  const typeAliasSymbol = createTypeAliasSymbol(props.name, {
    refkeys: props.refkey,
    type: TargetSlot.firstSymbol,
  });
  applyVisibility(typeAliasSymbol, () => props.pub);
  registerTypeWhereClause(typeAliasSymbol, () => props.whereClause);
  onCleanup(() => typeAliasSymbol.delete());

  const genericScope = createGenericScope(`${typeAliasSymbol.name} generics`);
  onCleanup(() => {
    genericScope.parent = undefined;
  });

  const docNode = computed(() => toDocCommentNode(props.doc));
  const attrs = computed(() => normalizeAttributes(props.attributes));
  const hasWhere = computed(() => hasWhereClauseContent(props.whereClause));

  return (
    <Scope value={genericScope}>
      <Declaration
        symbol={typeAliasSymbol}
        doc={docNode.value}
        attributes={attrs.value}
      >
        type <Name />
        <TypeParameters
          parameters={props.typeParameters}
          ownerSymbol={typeAliasSymbol}
        />
        <DeclarationWhereClause whereClause={props.whereClause} trailingComma />
        <Show when={hasWhere.value}>
          <hbr />
          {"= "}
        </Show>
        <Show when={!hasWhere.value}>{" = "}</Show>
        <TargetSlot>{props.children}</TargetSlot>;
      </Declaration>
    </Scope>
  );
}

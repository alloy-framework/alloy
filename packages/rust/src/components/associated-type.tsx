import {
  computed,
  createContentSlot,
  createSymbolSlot,
  MemberName,
  onCleanup,
  Scope,
  Show,
  type Children,
  type Namekey,
  type Refkey,
} from "@alloy-js/core";

import { createGenericScope } from "../scopes/factories.js";
import { createAssociatedTypeSymbol } from "../symbols/factories.js";
import { normalizeAttributes, type AttributeInput } from "./attribute.jsx";
import { toDocCommentNode } from "./doc-comment.jsx";
import { MemberDeclaration } from "./member-declaration.jsx";
import {
  renderBounds,
  TypeParameters,
  type TypeBoundInput,
  type TypeParameterInput,
} from "./type-parameters.jsx";
import {
  DeclarationWhereClause,
  type WhereClauseInput,
} from "./where-clause.jsx";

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
   * Optional generic lifetimes, type parameters, and const generics for
   * Generic Associated Types (GATs), e.g., `type Item<'a> where Self: 'a;`.
   */
  typeParameters?: readonly TypeParameterInput[];

  /**
   * Optional trait bound(s). Pass a single string or refkey, or an explicit
   * array of bound expressions joined with ` + ` (e.g., `["Display", "Send"]`
   * or `[code\`${iteratorRef}<Item = String>\`]`).
   */
  bounds?: TypeBoundInput;

  /**
   * Optional `where` clause predicate or list of predicates (rendered after
   * `= Target` when assigned, matching canonical Rust GAT syntax).
   */
  whereClause?: WhereClauseInput;

  /**
   * Optional outer attributes emitted above the associated type.
   */
  attributes?: readonly AttributeInput[];

  /**
   * Optional outer documentation comment (`///`).
   */
  doc?: Children;

  /**
   * Assigned concrete type (in an `impl` block) or default type (in a trait):
   * `type Item = String;`. Captured via a symbol slot so `memberRefkey()`
   * resolves through associated-type-typed parameters and paths.
   */
  children?: Children;
}

/**
 * Declares an associated type (including Generic Associated Types / GATs)
 * inside a {@link TraitDeclaration} or {@link ImplBlock}, registering it in
 * the enclosing trait or impl's associated-type space.
 *
 * @example
 * ```tsx
 * <AssociatedType
 *   name="Item"
 *   typeParameters={[{ lifetime: "'a", refkey: aRef }]}
 *   bounds={["Display", "Send"]}
 *   whereClause={[code`Self: ${aRef}`]}
 * />
 * ```
 */
export function AssociatedType(props: AssociatedTypeProps): Children {
  const TargetSymbolSlot = createSymbolSlot();
  const associatedTypeSymbol = createAssociatedTypeSymbol(props.name, {
    refkeys: props.refkey,
    type: TargetSymbolSlot.firstSymbol,
  });
  onCleanup(() => associatedTypeSymbol.delete());

  const genericScope = createGenericScope(
    `${associatedTypeSymbol.name} generics`,
  );
  onCleanup(() => {
    genericScope.parent = undefined;
  });

  const docNode = computed(() => toDocCommentNode(props.doc));
  const attrs = computed(() => normalizeAttributes(props.attributes));
  const renderedBounds = computed(() => renderBounds(props.bounds));
  const TargetContentSlot = createContentSlot();

  return (
    <Scope value={genericScope}>
      <MemberDeclaration
        symbol={associatedTypeSymbol}
        doc={docNode.value}
        attributes={attrs.value}
      >
        type <MemberName />
        <TypeParameters parameters={props.typeParameters} />
        <Show when={renderedBounds.value !== undefined}>
          {": "}
          {renderedBounds.value}
        </Show>
        <TargetContentSlot.WhenHasContent>
          {" = "}
        </TargetContentSlot.WhenHasContent>
        <TargetSymbolSlot>
          <TargetContentSlot>{() => props.children}</TargetContentSlot>
        </TargetSymbolSlot>
        <DeclarationWhereClause
          whereClause={props.whereClause}
          trailingComma={false}
        />
        ;
      </MemberDeclaration>
    </Scope>
  );
}

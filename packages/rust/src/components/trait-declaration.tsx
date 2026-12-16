import {
  computed,
  effect,
  For,
  Indent,
  Name,
  onCleanup,
  Scope,
  Show,
  type Children,
  type Namekey,
  type Refkey,
} from "@alloy-js/core";

import { createGenericScope, createTraitScope } from "../scopes/factories.js";
import { createTraitSymbol } from "../symbols/factories.js";
import { normalizeAttributes, type AttributeInput } from "./attribute.jsx";
import { DeclarationBlock } from "./declaration-block.jsx";
import { Declaration } from "./declaration.jsx";
import { toDocCommentNode } from "./doc-comment.jsx";
import { MemberScope } from "./member-scope.jsx";
import { TypeParameters, type TypeParameterInput } from "./type-parameters.jsx";
import { applyVisibility, type RustVisibilityProps } from "./visibility.jsx";
import {
  DeclarationWhereClause,
  hasWhereClauseContent,
  type WhereClauseInput,
} from "./where-clause.jsx";

/**
 * Props for {@link TraitDeclaration}.
 */
export interface TraitDeclarationProps extends RustVisibilityProps {
  /**
   * Trait name (or namekey), formatted using the active Rust naming policy.
   */
  name: string | Namekey;

  /**
   * Refkey or array of refkeys used to reference this trait.
   */
  refkey?: Refkey | Refkey[];

  /**
   * When `true`, declares an `unsafe trait`.
   */
  unsafe?: boolean;

  /**
   * Generic lifetimes, type parameters, and const generics for the trait.
   */
  typeParameters?: readonly TypeParameterInput[];

  /**
   * Supertrait bounds joined with ` + ` (e.g., `["Clone", "Debug"]`), wrapped
   * onto indented lines when `printWidth` is narrow.
   */
  supertraits?: readonly Children[];

  /**
   * Optional `where` clause predicate or list of predicates.
   */
  whereClause?: WhereClauseInput;

  /**
   * Outer attributes emitted above the trait.
   */
  attributes?: readonly AttributeInput[];

  /**
   * Outer documentation comment (`///`) emitted above the trait.
   */
  doc?: Children;

  /**
   * Trait items (associated types, associated constants, and methods).
   */
  children?: Children;
}

/**
 * Declares a Rust `trait` with a {@link RustGenericScope} for its generic
 * parameters and a {@link RustTraitScope} for its associated types, associated
 * constants, and trait methods.
 *
 * @example
 * ```tsx
 * <TraitDeclaration name="Repository" pub supertraits={["Send", "Sync"]}>
 *   <List>
 *     <AssociatedType name="Item" refkey={itemRef} />
 *     <FunctionDeclaration
 *       name="find"
 *       receiver="&self"
 *       parameters={[{ name: "id", type: "u64" }]}
 *       returnType={code`Option<${itemRef}>`}
 *     />
 *   </List>
 * </TraitDeclaration>
 * ```
 */
export function TraitDeclaration(props: TraitDeclarationProps): Children {
  const traitSymbol = createTraitSymbol(props.name, {
    refkeys: props.refkey,
    isUnsafe: props.unsafe,
  });
  applyVisibility(traitSymbol, () => props.pub);
  effect(() => {
    traitSymbol.isUnsafe = Boolean(props.unsafe);
  });
  onCleanup(() => traitSymbol.delete());

  const genericScope = createGenericScope(`${traitSymbol.name} generics`);
  const traitScope = createTraitScope(traitSymbol, genericScope);
  onCleanup(() => {
    traitScope.parent = undefined;
    genericScope.parent = undefined;
  });

  const docNode = computed(() => toDocCommentNode(props.doc));
  const attrs = computed(() => normalizeAttributes(props.attributes));
  const hasSupertraits = computed(() =>
    Boolean(props.supertraits && props.supertraits.length > 0),
  );
  const hasWhere = computed(() => hasWhereClauseContent(props.whereClause));
  const headerGroupId = Symbol("trait-header");

  return (
    <Scope value={genericScope}>
      <Declaration
        symbol={traitSymbol}
        doc={docNode.value}
        attributes={attrs.value}
      >
        <group id={headerGroupId}>
          {traitSymbol.isUnsafe && "unsafe "}trait <Name />
          <TypeParameters
            parameters={props.typeParameters}
            ownerSymbol={traitSymbol}
          />
          <Show when={hasSupertraits.value}>
            :
            <Indent line>
              <group>
                <For
                  each={props.supertraits!}
                  joiner={
                    <>
                      <br />
                      {"+ "}
                    </>
                  }
                >
                  {(supertrait) => supertrait}
                </For>
              </group>
            </Indent>
          </Show>
        </group>
        <DeclarationWhereClause whereClause={props.whereClause} trailingComma />
        <MemberScope value={traitScope}>
          <DeclarationBlock
            headerGroupId={hasWhere.value ? undefined : headerGroupId}
            newline={hasWhere.value}
            newlineEmptyBraces={hasWhere.value}
          >
            {props.children}
          </DeclarationBlock>
        </MemberScope>
      </Declaration>
    </Scope>
  );
}

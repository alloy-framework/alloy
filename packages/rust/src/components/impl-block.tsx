import {
  computed,
  createContentSlot,
  createSymbol,
  createSymbolSlot,
  For,
  Indent,
  isRefkey,
  memo,
  namekey,
  onCleanup,
  REFKEYABLE,
  resolve,
  Scope,
  shallowRef,
  Show,
  untrack,
  type Children,
  type Refkey,
  type RefkeyableObject,
} from "@alloy-js/core";

import { useRustScope } from "../scopes/contexts.js";
import {
  createGenericScope,
  createImplScope,
  createMemberScope,
  createTraitImplScope,
} from "../scopes/factories.js";
import { RustModuleScope } from "../scopes/rust-module-scope.js";
import type { RustScopeBase } from "../scopes/rust-scope.js";
import { NamedTypeSymbol } from "../symbols/named-type-symbol.js";
import { memberResolver, ref as rustRef } from "../symbols/reference.jsx";
import { RustOutputSymbol } from "../symbols/rust-output-symbol.js";
import { AttributeList, type AttributeInput } from "./attribute.jsx";
import { DeclarationBlock } from "./declaration-block.jsx";
import { DocCommentHeader } from "./doc-comment.jsx";
import { MemberScope } from "./member-scope.jsx";
import { InferredGenericRefkeyContext } from "./reference.jsx";
import {
  getTypeGenerics,
  getTypeWhereClause,
  TypeParameters,
  type DeclaredGenericParam,
  type TypeParameterInput,
  type TypeParameterProp,
} from "./type-parameters.jsx";
import {
  DeclarationWhereClause,
  toWherePredicates,
  WrappableWherePredicate,
  type WhereClauseInput,
} from "./where-clause.jsx";

/**
 * Props for {@link ImplBlock}.
 */
export interface ImplBlockProps {
  /**
   * The target type being implemented for. Accepts a `Refkey`, a
   * `RefkeyableObject`, or arbitrary `Children`.
   *
   * Forward references and cross-module refkeys are resolved reactively and
   * automatically register any required `use` imports.
   */
  type: Refkey | RefkeyableObject | Children;

  /**
   * Explicit generic type arguments applied to `type` (e.g.,
   * `typeArguments={["String"]}` for `impl Wrapper<String>`, or
   * `typeArguments={[tRef]}` for `impl<T, U> From<U> for Wrapper<T>`).
   *
   * When omitted and `type` is a bare refkey targeting a generic
   * {@link NamedTypeSymbol}, type arguments are forwarded automatically from
   * `typeParameters` or inferred from the target type.
   */
  typeArguments?: readonly Children[];

  /**
   * Optional trait being implemented (`impl Trait for Type`). Accepts a
   * `Refkey`, `RefkeyableObject`, or arbitrary `Children`.
   *
   * Trait `impl` blocks run inside an isolated {@link RustTraitImplScope} so
   * multiple trait implementations on the same type never collide, while still
   * resolving `self.<field>` against the target type.
   */
  trait?: Refkey | RefkeyableObject | Children;

  /**
   * When `true`, renders an `unsafe impl` block.
   */
  unsafe?: boolean;

  /**
   * Explicit generic lifetimes, type parameters, and const generics for the
   * `impl<...>` header. When omitted and `type` is a bare refkey resolving to
   * a generic {@link NamedTypeSymbol} (without `typeArguments`), generic
   * parameters are inferred reactively from the target type.
   */
  typeParameters?: readonly TypeParameterInput[];

  /**
   * Optional `where` clause predicate or list of predicates.
   */
  whereClause?: WhereClauseInput;

  /**
   * Outer attributes emitted above the `impl` block.
   */
  attributes?: readonly AttributeInput[];

  /**
   * Outer documentation comment (`///`) emitted above the `impl` block.
   */
  doc?: Children;

  /**
   * Methods, associated functions, associated constants, and associated types
   * inside the `impl` block.
   */
  children?: Children;
}

interface ImplBlockContentProps extends ImplBlockProps {
  parentScope: RustScopeBase;
  genericScope: RustScopeBase;
}

function isRefkeyTarget(value: unknown): value is Refkey | RefkeyableObject {
  return (
    isRefkey(value) ||
    ((typeof value === "object" || typeof value === "function") &&
      value !== null &&
      REFKEYABLE in value)
  );
}

function toRefkey(target: Refkey | RefkeyableObject): Refkey {
  return isRefkey(target) ? target : target[REFKEYABLE]();
}

function findInlineTypeSymbol(
  value: Children,
  scope: RustScopeBase,
): NamedTypeSymbol | undefined {
  if (typeof value !== "string") {
    return undefined;
  }

  const moduleScope = scope.enclosingModule;
  if (!(moduleScope instanceof RustModuleScope)) {
    return undefined;
  }

  for (const candidate of moduleScope.types) {
    if (candidate instanceof NamedTypeSymbol && candidate.name === value) {
      return candidate;
    }
  }

  return undefined;
}

function dealiasRustSymbol(sym: unknown): RustOutputSymbol | undefined {
  if (!(sym instanceof RustOutputSymbol)) {
    return undefined;
  }
  const dealiased = sym.dealias();
  return dealiased instanceof RustOutputSymbol ? dealiased : sym;
}

function ImplBlockContent(props: ImplBlockContentProps): Children {
  const isBareTypeRef = computed(() => isRefkeyTarget(props.type));
  const resolvedBareTypeRef = memo(() =>
    isBareTypeRef.value
      ? rustRef(toRefkey(props.type as Refkey | RefkeyableObject))
      : undefined,
  );
  // Resolve target/trait symbols directly via binder `resolve()` rather than
  // `rustRef()` so symbol lookups do not subscribe to `genericScope.types`
  // shadowing checks when inferred generic parameters are added to the scope.
  const bareTypeResolution = memo(() =>
    isBareTypeRef.value
      ? resolve<RustScopeBase, RustOutputSymbol>(
          toRefkey(props.type as Refkey | RefkeyableObject),
          { memberResolver },
        )
      : undefined,
  );

  const isBareTraitRef = computed(() => isRefkeyTarget(props.trait));
  const resolvedBareTraitRef = memo(() =>
    isBareTraitRef.value
      ? rustRef(toRefkey(props.trait as Refkey | RefkeyableObject))
      : undefined,
  );
  const bareTraitResolution = memo(() =>
    isBareTraitRef.value
      ? resolve<RustScopeBase, RustOutputSymbol>(
          toRefkey(props.trait as Refkey | RefkeyableObject),
          { memberResolver },
        )
      : undefined,
  );

  const TypeSlot = createSymbolSlot();
  const TraitSlot = createSymbolSlot();
  const firstTypeSlotSymbol = TypeSlot.firstSymbol;
  const firstTraitSlotSymbol = TraitSlot.firstSymbol;

  const resolvedTarget = computed<RustOutputSymbol | undefined>(() => {
    const bare = bareTypeResolution();
    if (bare) {
      return dealiasRustSymbol(bare.value?.symbol);
    }

    const captured = firstTypeSlotSymbol.value;
    if (captured) {
      return dealiasRustSymbol(captured);
    }

    if (typeof props.type === "string") {
      return findInlineTypeSymbol(props.type, props.parentScope);
    }

    return undefined;
  });

  const targetNamedType = computed<NamedTypeSymbol | undefined>(() => {
    const sym = resolvedTarget.value;
    return sym instanceof NamedTypeSymbol ? sym : undefined;
  });

  const memberOwnerNamedType = computed<NamedTypeSymbol | undefined>(() => {
    let current = targetNamedType.value;
    const visited = new Set<NamedTypeSymbol>();
    while (
      current &&
      current.typeKind === "type-alias" &&
      current.hasTypeSymbol &&
      current.type instanceof NamedTypeSymbol &&
      !visited.has(current)
    ) {
      visited.add(current);
      current = current.type;
    }
    return current;
  });

  const resolvedTrait = computed<RustOutputSymbol | undefined>(() => {
    const bare = bareTraitResolution();
    if (bare) {
      return dealiasRustSymbol(bare.value?.symbol);
    }

    const captured = firstTraitSlotSymbol.value;
    if (captured) {
      return dealiasRustSymbol(captured);
    }

    return undefined;
  });

  const resolvedTraitNamedType = computed<NamedTypeSymbol | undefined>(() => {
    const sym = resolvedTrait.value;
    return sym instanceof NamedTypeSymbol ? sym : undefined;
  });

  const isTraitImpl = computed(() => props.trait !== undefined);
  const hasExplicitTypeParams = computed(() =>
    Boolean(props.typeParameters && props.typeParameters.length > 0),
  );
  const hasExplicitTypeArgs = computed(() => props.typeArguments !== undefined);
  const isInferringGenerics = computed(
    () =>
      isBareTypeRef.value &&
      !hasExplicitTypeParams.value &&
      !hasExplicitTypeArgs.value,
  );
  const declaredImplGenerics = shallowRef<readonly DeclaredGenericParam[]>([]);
  const declaredInferredGenerics = shallowRef<readonly DeclaredGenericParam[]>(
    [],
  );

  const targetGenerics = computed<readonly DeclaredGenericParam[]>(() => {
    if (!isBareTypeRef.value) {
      return [];
    }
    return getTypeGenerics(targetNamedType.value);
  });

  const inferredTypeParams = computed<TypeParameterProp[]>(() => {
    if (!isInferringGenerics.value) {
      return [];
    }

    return targetGenerics.value.map((entry): TypeParameterProp => {
      if (entry.symbol.symbolKind === "lifetime") {
        return {
          lifetime: entry.symbol.name,
          get bounds() {
            return entry.param.bounds;
          },
        };
      }
      const exactName = namekey(entry.symbol.name, { ignoreNamePolicy: true });
      if (entry.symbol.isConst) {
        return {
          name: exactName,
          get constType() {
            return entry.param.constType;
          },
        };
      }
      return {
        name: exactName,
        get bounds() {
          return entry.param.bounds;
        },
      };
    });
  });

  const substitutionMap = computed<ReadonlyMap<Refkey, RustOutputSymbol>>(
    () => {
      const map = new Map<Refkey, RustOutputSymbol>();
      if (!isInferringGenerics.value) {
        return map;
      }
      const targetParams = targetGenerics.value;
      const implParams = declaredInferredGenerics.value;
      for (let i = 0; i < targetParams.length; i++) {
        const targetSym = targetParams[i].symbol;
        const replacement = implParams[i]?.symbol ?? targetSym;
        for (const rk of targetSym.refkeys) {
          map.set(rk, replacement);
        }
      }
      return map;
    },
  );

  const effectiveTypeArgs = computed<readonly Children[]>(() => {
    if (props.typeArguments !== undefined) {
      return props.typeArguments;
    }

    if (!isBareTypeRef.value) {
      return [];
    }

    const generics = targetGenerics.value;
    if (generics.length === 0) {
      return [];
    }

    if (hasExplicitTypeParams.value) {
      const implGenerics = declaredImplGenerics.value;
      if (implGenerics.length === generics.length) {
        return implGenerics.map((entry) => entry.symbol.name);
      }
    }

    return generics.map((entry) => entry.symbol.name);
  });

  const effectiveWhereClause = computed<WhereClauseInput | undefined>(() => {
    const inferred = isInferringGenerics.value
      ? toWherePredicates(getTypeWhereClause(targetNamedType.value))
      : [];
    const explicit = toWherePredicates(props.whereClause);
    const combined = [...inferred, ...explicit];
    return combined.length > 0 ? combined : undefined;
  });

  const fallbackSymbol = createSymbol(
    NamedTypeSymbol,
    "__impl_target__",
    undefined,
    "struct",
    {
      binder: props.parentScope.binder,
      symbolKind: "struct",
    },
  );
  onCleanup(() => fallbackSymbol.delete());

  const BodySlot = createContentSlot();
  const headerGroupId = Symbol("impl-header");
  const wherePredicates = computed(() =>
    toWherePredicates(effectiveWhereClause.value),
  );
  const useSingleLineWhere = computed(
    () => BodySlot.isEmpty && wherePredicates.value.length === 1,
  );
  const hasMultiLineWhere = computed(
    () => wherePredicates.value.length > 0 && !useSingleLineWhere.value,
  );

  const scopedChildren = memo(() => {
    const bareType = isBareTypeRef.value;
    const bareTrait = isBareTraitRef.value;
    const resolved = resolvedTarget.value;
    const ownerTarget = memberOwnerNamedType.value;
    const traitImpl = isTraitImpl.value;
    const traitResolved = resolvedTrait.value;
    const traitSym = resolvedTraitNamedType.value;

    // Wait for bare type/trait refkeys to resolve before mounting children so
    // member symbols are never transiently attached to a fallback owner.
    // Waiting on `resolved` (any RustOutputSymbol, not only NamedTypeSymbol)
    // ensures blanket impls like `impl<T> MyTrait for T` mount their body.
    if ((bareType && !resolved) || (bareTrait && !traitResolved)) {
      return undefined;
    }

    return untrack(() => {
      if (traitImpl) {
        if (ownerTarget) {
          const memberScope = createMemberScope(
            ownerTarget,
            props.genericScope,
          );
          const traitImplScope = createTraitImplScope(
            ownerTarget,
            memberScope,
            {
              traitSymbol: traitSym,
            },
          );
          onCleanup(() => {
            traitImplScope.parent = undefined;
            memberScope.parent = undefined;
          });
          return (
            <MemberScope value={memberScope}>
              <Scope value={traitImplScope}>{props.children}</Scope>
            </MemberScope>
          );
        }

        const traitImplScope = createTraitImplScope(
          undefined,
          props.genericScope,
          {
            traitSymbol: traitSym,
          },
        );
        onCleanup(() => {
          traitImplScope.parent = undefined;
        });
        return <Scope value={traitImplScope}>{props.children}</Scope>;
      }

      const owner = ownerTarget ?? fallbackSymbol;
      const implScope = createImplScope(owner, props.genericScope);
      onCleanup(() => {
        implScope.parent = undefined;
      });
      return <MemberScope value={implScope}>{props.children}</MemberScope>;
    });
  });

  return (
    <InferredGenericRefkeyContext.Provider value={substitutionMap}>
      <DocCommentHeader>{props.doc}</DocCommentHeader>
      <AttributeList attributes={props.attributes} endline />
      <group id={headerGroupId}>
        {props.unsafe && "unsafe "}impl
        <Show when={hasExplicitTypeParams.value}>
          <TypeParameters
            parameters={props.typeParameters}
            declaredRef={declaredImplGenerics}
          />
        </Show>
        <Show when={!hasExplicitTypeParams.value}>
          <TypeParameters
            parameters={inferredTypeParams.value}
            declaredRef={declaredInferredGenerics}
          />
        </Show>{" "}
        <Show when={isTraitImpl.value}>
          {memo(() => {
            const bare = resolvedBareTraitRef();
            return bare ? bare()[0] : <TraitSlot>{props.trait}</TraitSlot>;
          })}{" "}
          for{" "}
        </Show>
        {memo(() => {
          const bare = resolvedBareTypeRef();
          return bare ? bare()[0] : <TypeSlot>{props.type}</TypeSlot>;
        })}
        <Show when={effectiveTypeArgs.value.length > 0}>
          <group>
            {"<"}
            <Indent softline trailingBreak>
              <For
                each={effectiveTypeArgs.value}
                comma
                line
                ender={<ifBreak>,</ifBreak>}
              >
                {(arg) => arg}
              </For>
            </Indent>
            {">"}
          </group>
        </Show>
        <Show when={useSingleLineWhere.value}>
          {" where"}
          <Indent line>
            <WrappableWherePredicate predicate={wherePredicates.value[0]} />
          </Indent>
        </Show>
      </group>
      <Show when={hasMultiLineWhere.value}>
        <DeclarationWhereClause
          whereClause={effectiveWhereClause.value}
          trailingComma
        />
      </Show>
      <DeclarationBlock
        slot={BodySlot}
        headerGroupId={useSingleLineWhere.value ? headerGroupId : undefined}
        newline={hasMultiLineWhere.value}
        newlineEmptyBraces={hasMultiLineWhere.value}
      >
        {scopedChildren}
      </DeclarationBlock>
    </InferredGenericRefkeyContext.Provider>
  );
}

/**
 * Declares an inherent or trait Rust `impl` block (`impl Type { ... }` or
 * `impl Trait for Type { ... }`).
 *
 * Resolves `type` and `trait` reactively so forward references and cross-module
 * refkeys work seamlessly, automatically infers or forwards generic parameters
 * for bare generic type refkeys, isolates trait impl items in
 * {@link RustTraitImplScope} while preserving `self.<field>` access, and
 * attaches inherent impl members to the target type's {@link RustImplScope}.
 *
 * @example
 * ```tsx
 * <ImplBlock type={userRef}>
 *   <FunctionDeclaration name="greet" pub receiver="&self" returnType="String">
 *     self.name.clone()
 *   </FunctionDeclaration>
 * </ImplBlock>
 * ```
 */
export function ImplBlock(props: ImplBlockProps): Children {
  const parentScope = useRustScope();
  const genericScope = createGenericScope("impl generic scope", parentScope);
  onCleanup(() => {
    genericScope.parent = undefined;
  });

  return (
    <Scope value={genericScope}>
      <ImplBlockContent
        type={props.type}
        typeArguments={props.typeArguments}
        trait={props.trait}
        unsafe={props.unsafe}
        typeParameters={props.typeParameters}
        whereClause={props.whereClause}
        attributes={props.attributes}
        doc={props.doc}
        parentScope={parentScope}
        genericScope={genericScope}
      >
        {props.children}
      </ImplBlockContent>
    </Scope>
  );
}

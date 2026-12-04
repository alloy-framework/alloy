import {
  computed,
  Declaration as CoreDeclaration,
  effect,
  For,
  Indent,
  memo,
  Name,
  onCleanup,
  shallowRef,
  Show,
  untrack,
  type Children,
  type Namekey,
  type Ref,
  type Refkey,
  type RefkeyableObject,
} from "@alloy-js/core";

import {
  createLifetimeSymbol,
  createTypeParameterSymbol,
} from "../symbols/factories.js";
import type { NamedTypeSymbol } from "../symbols/named-type-symbol.js";
import type { RustOutputSymbol } from "../symbols/rust-output-symbol.js";
import type { WhereClauseInput } from "./where-clause.jsx";

/**
 * Input accepted by `bounds` props on generic type parameters and associated
 * types: a single string bound (`"Clone"`), a single trait/lifetime refkey or
 * refkeyable object (`traitRef`), or an explicit array of bound expressions
 * joined with ` + ` (e.g., `["::core::fmt::Debug", "Send"]` or
 * `[code\`${iteratorRef}<Item = String>\`]`).
 */
export type TypeBoundInput =
  | string
  | Refkey
  | RefkeyableObject
  | readonly Children[];

/**
 * Describes a Rust generic parameter: a lifetime (`'a`), a type parameter
 * (`T: Clone = String`), or a const generic parameter (`const N: usize = 8`).
 */
export interface TypeParameterProp {
  /**
   * Name (or namekey) of a type parameter or const generic parameter.
   */
  readonly name?: string | Namekey;

  /**
   * Lifetime parameter name (e.g., `"'a"` or `"a"`). Lifetimes are always
   * ordered before type and const parameters in rendered output.
   */
  readonly lifetime?: string;

  /**
   * Optional trait or lifetime bound(s). Pass a single string or refkey, or
   * an explicit array of bound expressions joined with ` + ` (wrap composed
   * `code\`...\`` expressions in an array, e.g.,
   * `[code\`${iteratorRef}<Item = String>\`]`).
   */
  readonly bounds?: TypeBoundInput;

  /**
   * Optional default type or const value (e.g., `"String"` or `"16"`).
   */
  readonly default?: Children;

  /**
   * Type for a const generic parameter (`const N: <constType>`). When
   * provided, the parameter is rendered as a const generic.
   */
  readonly constType?: Children;

  /**
   * Optional refkey or array of refkeys allowing this generic parameter to be
   * referenced inside the declaring scope.
   */
  readonly refkey?: Refkey | Refkey[];
}

/**
 * Shorthand union accepted by generic declaration components: either a
 * {@link TypeParameterProp} or a bare parameter string (`"T"` or `"'a"`).
 */
export type TypeParameterInput = TypeParameterProp | string;

/**
 * Record of a declared generic parameter symbol tracked on a type declaration
 * or `impl` block so generic names, const types, and bounds can be forwarded
 * reactively.
 *
 * @internal
 */
export interface DeclaredGenericParam {
  readonly symbol: RustOutputSymbol;
  readonly param: TypeParameterProp;
}

/**
 * Props for {@link TypeParameters}.
 */
export interface TypeParametersProps {
  /**
   * Generic parameters (lifetimes, type parameters, and const generics).
   */
  parameters?: readonly TypeParameterInput[];

  /**
   * When `true` (default), declares symbols for each generic parameter in the
   * enclosing {@link RustGenericScope} or {@link RustFunctionScope} so they
   * can be referenced via `refkey`. Set to `false` when rendering non-declaring
   * parameter lists.
   */
  declare?: boolean;

  /**
   * Optional owning {@link NamedTypeSymbol} to associate declared generic
   * symbols with so `ImplBlock` can reactively infer and forward them.
   *
   * @internal
   */
  ownerSymbol?: NamedTypeSymbol;

  /**
   * Optional reactive ref populated with the declared generic symbols for this
   * parameter list.
   *
   * @internal
   */
  declaredRef?: Ref<readonly DeclaredGenericParam[]>;
}

interface TypeGenericsState {
  parameters: Ref<readonly DeclaredGenericParam[]>;
  whereClause: Ref<WhereClauseInput | undefined>;
}

const typeGenericsRegistry = new WeakMap<NamedTypeSymbol, TypeGenericsState>();

function getOrCreateTypeGenericsState(
  owner: NamedTypeSymbol,
): TypeGenericsState {
  let state = typeGenericsRegistry.get(owner);
  if (!state) {
    state = {
      parameters: shallowRef<readonly DeclaredGenericParam[]>([]),
      whereClause: shallowRef<WhereClauseInput | undefined>(undefined),
    };
    typeGenericsRegistry.set(owner, state);
  }
  return state;
}

/**
 * Reactively retrieve the generic parameter symbols declared on `owner`.
 *
 * @internal
 */
export function getTypeGenerics(
  owner: NamedTypeSymbol | undefined,
): readonly DeclaredGenericParam[] {
  if (!owner) {
    return [];
  }
  return getOrCreateTypeGenericsState(owner).parameters.value;
}

/**
 * Reactively register a declaration's `whereClause` on its owning
 * {@link NamedTypeSymbol} so inferred {@link ImplBlock}s can forward it.
 *
 * @internal
 */
export function registerTypeWhereClause(
  owner: NamedTypeSymbol,
  getter: () => WhereClauseInput | undefined,
): void {
  const state = getOrCreateTypeGenericsState(owner);
  state.whereClause.value = getter();
  effect(() => {
    state.whereClause.value = getter();
  });
  onCleanup(() => {
    state.whereClause.value = undefined;
  });
}

/**
 * Reactively retrieve the `whereClause` registered on `owner`.
 *
 * @internal
 */
export function getTypeWhereClause(
  owner: NamedTypeSymbol | undefined,
): WhereClauseInput | undefined {
  if (!owner) {
    return undefined;
  }
  return getOrCreateTypeGenericsState(owner).whereClause.value;
}

/**
 * Normalize a lifetime string so it always begins with `'`.
 *
 * @internal
 */
export function normalizeLifetime(lifetime: string): string {
  return lifetime.startsWith("'") ? lifetime : `'${lifetime}`;
}

/**
 * Normalize shorthand string entries and sort lifetimes ahead of type and
 * const parameters as required by Rust grammar.
 *
 * @internal
 */
export function normalizeTypeParameters(
  parameters: readonly TypeParameterInput[],
): TypeParameterProp[] {
  const lifetimes: TypeParameterProp[] = [];
  const otherParams: TypeParameterProp[] = [];

  for (const entry of parameters) {
    const param: TypeParameterProp =
      typeof entry === "string"
        ? entry.startsWith("'")
          ? { lifetime: entry }
          : { name: entry }
        : entry;

    if (param.lifetime !== undefined) {
      lifetimes.push(param);
      continue;
    }

    if (param.name !== undefined) {
      otherParams.push(param);
      continue;
    }

    throw new Error(
      "TypeParameters entries must include either `lifetime` or `name`.",
    );
  }

  return [...lifetimes, ...otherParams];
}

/**
 * Render a single bound or ` + `-joined array of bounds. Arrays are always
 * treated as lists of distinct bounds (wrap composed `code\`...\`` bounds in a
 * single-element array).
 *
 * @internal
 */
export function renderBounds(bounds: TypeBoundInput | undefined): Children {
  if (bounds === undefined) {
    return undefined;
  }
  if (Array.isArray(bounds)) {
    const filtered = (bounds as readonly Children[]).filter(
      (b) => b !== undefined && b !== null && b !== false && b !== "",
    );
    if (filtered.length === 0) {
      return undefined;
    }
    return (
      <For each={filtered} joiner=" + ">
        {(bound) => bound}
      </For>
    );
  }
  if (typeof bounds === "string" && bounds.length === 0) {
    return undefined;
  }
  return bounds as Children;
}

interface DeclaredParamItem {
  param: TypeParameterProp;
  symbol?: RustOutputSymbol;
}

interface TypeParameterEntryProps {
  item: DeclaredParamItem;
}

function TypeParameterEntry(props: TypeParameterEntryProps): Children {
  const sym = props.item.symbol;
  const hasConstType = computed(() => props.item.param.constType !== undefined);
  const boundsContent = computed(() => renderBounds(props.item.param.bounds));
  const hasDefault = computed(() => props.item.param.default !== undefined);

  const renderedName: Children = sym ? (
    <Name />
  ) : props.item.param.lifetime !== undefined ? (
    normalizeLifetime(props.item.param.lifetime)
  ) : typeof props.item.param.name === "string" ? (
    props.item.param.name
  ) : (
    props.item.param.name?.name
  );

  const body: Children = (
    <>
      {hasConstType.value && "const "}
      {renderedName}
      <Show when={hasConstType.value}>
        {": "}
        {props.item.param.constType}
      </Show>
      <Show when={!hasConstType.value && boundsContent.value !== undefined}>
        {": "}
        {boundsContent.value}
      </Show>
      <Show when={hasDefault.value}>
        {" = "}
        {props.item.param.default}
      </Show>
    </>
  );

  if (!sym) {
    return body;
  }

  return <CoreDeclaration symbol={sym}>{body}</CoreDeclaration>;
}

/**
 * Renders a Rust generic parameter list (`<'a, T: Clone, const N: usize = 8>`),
 * ordering lifetimes before type and const parameters, declaring parameter
 * symbols in the enclosing {@link RustGenericScope} or
 * {@link RustFunctionScope}, and wrapping across lines with trailing commas
 * when `printWidth` is narrow.
 *
 * @example
 * ```tsx
 * <TypeParameters
 *   parameters={[
 *     { name: "T", bounds: ["Clone", "Debug"], refkey: tRef },
 *     { lifetime: "'a", refkey: aRef },
 *   ]}
 * />
 * ```
 */
export function TypeParameters(props: TypeParametersProps): Children {
  const orderedParams = computed<TypeParameterProp[]>(() => {
    if (!props.parameters || props.parameters.length === 0) {
      return [];
    }
    return normalizeTypeParameters(props.parameters);
  });

  const shouldDeclare = computed(() => props.declare ?? true);

  const declaredItems = memo<DeclaredParamItem[]>(() => {
    const params = orderedParams.value;
    const declare = shouldDeclare.value;

    return untrack(() => {
      const items: DeclaredParamItem[] = [];
      const declaredRecords: DeclaredGenericParam[] = [];
      const createdSymbols: RustOutputSymbol[] = [];

      for (const param of params) {
        let symbol: RustOutputSymbol | undefined;
        if (declare) {
          if (param.lifetime !== undefined) {
            symbol = createLifetimeSymbol(param.lifetime, {
              refkeys: param.refkey,
            });
          } else if (param.name !== undefined) {
            symbol = createTypeParameterSymbol(param.name, {
              refkeys: param.refkey,
              isConst: param.constType !== undefined,
            });
          }
          if (symbol) {
            createdSymbols.push(symbol);
            declaredRecords.push({
              symbol,
              param,
            });
          }
        }
        items.push({ param, symbol });
      }

      const owner = props.ownerSymbol;
      if (owner && declare) {
        getOrCreateTypeGenericsState(owner).parameters.value = declaredRecords;
      }
      const targetRef = props.declaredRef;
      if (targetRef && declare) {
        targetRef.value = declaredRecords;
      }

      onCleanup(() => {
        for (const symbol of createdSymbols) {
          symbol.delete();
        }
        if (owner && declare) {
          getOrCreateTypeGenericsState(owner).parameters.value = [];
        }
        if (targetRef && declare) {
          targetRef.value = [];
        }
      });

      return items;
    });
  });

  return (
    <Show when={declaredItems().length > 0}>
      <group>
        {"<"}
        <Indent softline trailingBreak>
          <For each={declaredItems()} comma line ender={<ifBreak>,</ifBreak>}>
            {(item) => <TypeParameterEntry item={item} />}
          </For>
        </Indent>
        {">"}
      </group>
    </Show>
  );
}

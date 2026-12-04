import {
  Declaration as CoreDeclaration,
  For,
  Indent,
  onCleanup,
  Show,
  type Children,
  type Namekey,
  type Refkey,
} from "@alloy-js/core";

import {
  createLifetimeSymbol,
  createTypeParameterSymbol,
} from "../symbols/factories.js";
import type { RustOutputSymbol } from "../symbols/rust-output-symbol.js";
import { Name, RustActiveDeclarationContext } from "./name.jsx";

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
   * Optional trait or lifetime bound (e.g., `"Clone + Debug"` or `"'static"`).
   */
  readonly constraint?: Children;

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
 * Props for {@link TypeParameters}.
 */
export interface TypeParametersProps {
  /**
   * Generic parameters (lifetimes, type parameters, and const generics).
   */
  params?: readonly TypeParameterInput[];

  /**
   * When `true` (default), declares symbols for each generic parameter in the
   * enclosing scope so they can be referenced via `refkey`. Set to `false`
   * when rendering inferred `impl` parameters whose symbols already exist on
   * the target type.
   */
  declare?: boolean;
}

/**
 * Props for {@link WhereClause}.
 */
export interface WhereClauseProps {
  /**
   * Structured list of `where` predicates (e.g., `["T: Clone", "U: Debug"]`),
   * formatted with rustfmt-style wrapping when narrow.
   */
  predicates?: readonly Children[];

  /**
   * Freeform `where` predicate content (e.g., `"T: Clone + Debug"`).
   */
  children?: Children;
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
  params: readonly TypeParameterInput[],
): TypeParameterProp[] {
  const lifetimes: TypeParameterProp[] = [];
  const otherParams: TypeParameterProp[] = [];

  for (const entry of params) {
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

interface TypeParameterEntryProps {
  param: TypeParameterProp;
  declare: boolean;
}

function TypeParameterEntry(props: TypeParameterEntryProps): Children {
  const param = props.param;
  let sym: RustOutputSymbol | undefined;

  if (props.declare) {
    if (param.lifetime !== undefined) {
      sym = createLifetimeSymbol(param.lifetime, {
        refkeys: param.refkey,
      });
    } else if (param.name !== undefined) {
      sym = createTypeParameterSymbol(param.name, {
        refkeys: param.refkey,
        isConst: param.constType !== undefined,
        metadata:
          param.constType !== undefined
            ? { constType: param.constType }
            : undefined,
      });
    }

    if (sym) {
      const created = sym;
      onCleanup(() => created.delete());
    }
  }

  const renderedName: Children = sym ? (
    <Name />
  ) : param.lifetime !== undefined ? (
    normalizeLifetime(param.lifetime)
  ) : typeof param.name === "string" ? (
    param.name
  ) : (
    param.name?.name
  );

  const body: Children = (
    <>
      {param.constType !== undefined && "const "}
      {renderedName}
      <Show when={param.constType !== undefined}>
        {": "}
        {param.constType}
      </Show>
      <Show
        when={param.constType === undefined && param.constraint !== undefined}
      >
        {": "}
        {param.constraint}
      </Show>
      <Show when={param.default !== undefined}>
        {" = "}
        {param.default}
      </Show>
    </>
  );

  if (!sym) {
    return body;
  }

  return (
    <CoreDeclaration symbol={sym}>
      <RustActiveDeclarationContext.Provider value={sym}>
        {body}
      </RustActiveDeclarationContext.Provider>
    </CoreDeclaration>
  );
}

/**
 * Renders a Rust generic parameter list (`<'a, T: Clone, const N: usize = 8>`),
 * ordering lifetimes before type and const parameters, declaring parameter
 * symbols in the enclosing scope, and wrapping across lines with trailing
 * commas when `printWidth` is narrow.
 *
 * @example
 * ```tsx
 * <TypeParameters
 *   params={[
 *     { name: "T", constraint: "Clone", refkey: tRef },
 *     { lifetime: "'a", refkey: aRef },
 *   ]}
 * />
 * ```
 */
export function TypeParameters(props: TypeParametersProps): Children {
  if (!props.params || props.params.length === 0) {
    return <></>;
  }

  const orderedParams = normalizeTypeParameters(props.params);
  const shouldDeclare = props.declare ?? true;

  return (
    <group>
      {"<"}
      <Indent softline trailingBreak>
        <For each={orderedParams} comma line ender={<ifBreak>,</ifBreak>}>
          {(param) => (
            <TypeParameterEntry param={param} declare={shouldDeclare} />
          )}
        </For>
      </Indent>
      {">"}
    </group>
  );
}

/**
 * Renders a Rust `where` clause (`where T: Clone, U: Debug`), wrapping
 * predicates onto indented lines when `printWidth` is narrow.
 *
 * @example
 * ```tsx
 * <WhereClause predicates={["T: Clone", "U: Debug"]} />
 * ```
 */
export function WhereClause(props: WhereClauseProps): Children {
  const hasPredicates = Boolean(
    props.predicates && props.predicates.length > 0,
  );
  if (!hasPredicates && props.children === undefined) {
    return <></>;
  }

  return (
    <group>
      where
      <Indent line>
        <Show when={hasPredicates}>
          <For each={props.predicates!} comma line ender={<ifBreak>,</ifBreak>}>
            {(predicate) => predicate}
          </For>
        </Show>
        <Show when={!hasPredicates}>{props.children}</Show>
      </Indent>
    </group>
  );
}

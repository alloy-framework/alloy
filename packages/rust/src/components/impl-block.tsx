import {
  Block,
  computed,
  createSymbol,
  createSymbolSlot,
  For,
  Indent,
  isRefkey,
  memo,
  onCleanup,
  REFKEYABLE,
  Scope,
  Show,
  type Children,
  type Refkey,
  type RefkeyableObject,
} from "@alloy-js/core";

import { useRustScope } from "../scopes/contexts.js";
import { createGenericScope, createImplScope } from "../scopes/factories.js";
import { RustModuleScope } from "../scopes/rust-module-scope.js";
import type { RustScopeBase } from "../scopes/rust-scope.js";
import { NamedTypeSymbol } from "../symbols/named-type-symbol.js";
import { ref as rustRef } from "../symbols/reference.jsx";
import { RustOutputSymbol } from "../symbols/rust-output-symbol.js";
import { AttributeList } from "./attribute.jsx";
import { DocCommentHeader } from "./doc-comment.jsx";
import { MemberScope } from "./member-scope.jsx";
import { Reference } from "./reference.jsx";
import {
  normalizeLifetime,
  normalizeTypeParameters,
  TypeParameters,
  WhereClause,
  type TypeParameterInput,
  type TypeParameterProp,
} from "./type-parameters.jsx";

/**
 * Props for {@link ImplBlock}.
 */
export interface ImplBlockProps {
  /**
   * The target type being implemented for. Accepts a `Refkey`, a
   * `RefkeyableObject`, or arbitrary `Children` (such as a specialized generic
   * type expression like `` code`${containerRef}<String>` ``).
   *
   * Forward references and cross-module refkeys are resolved reactively and
   * automatically register any required `use` imports.
   */
  type: Refkey | RefkeyableObject | Children;

  /**
   * Optional trait being implemented (`impl Trait for Type`). Accepts a
   * `Refkey`, `RefkeyableObject`, or arbitrary `Children`.
   */
  trait?: Refkey | RefkeyableObject | Children;

  /**
   * When `true`, renders an `unsafe impl` block.
   */
  unsafe?: boolean;

  /**
   * Explicit generic lifetimes, type parameters, and const generics for the
   * `impl<...>` header. When omitted and `type` is a bare refkey resolving to
   * a generic {@link NamedTypeSymbol}, type parameters are inferred reactively
   * from the target type.
   */
  typeParameters?: readonly TypeParameterInput[];

  /**
   * Optional `where` clause predicate content.
   */
  whereClause?: Children;

  /**
   * Outer attributes emitted above the `impl` block.
   */
  attributes?: readonly Children[];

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

interface ImplBlockContentProps {
  type: Refkey | RefkeyableObject | Children;
  trait?: Refkey | RefkeyableObject | Children;
  unsafe?: boolean;
  typeParameters?: readonly TypeParameterInput[];
  whereClause?: Children;
  hasExplicitTypeParams: boolean;
  parentScope: RustScopeBase;
  scopeParent: RustScopeBase;
  children?: Children;
}

function isRefkeyTarget(value: unknown): value is Refkey | RefkeyableObject {
  return (
    isRefkey(value) ||
    (typeof value === "object" && value !== null && REFKEYABLE in value)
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

function renderTraitExpression(
  target: Refkey | RefkeyableObject | Children,
): Children {
  return isRefkeyTarget(target) ? <Reference refkey={target} /> : target;
}

function dealiasRustSymbol(sym: unknown): RustOutputSymbol | undefined {
  if (!(sym instanceof RustOutputSymbol)) {
    return undefined;
  }
  const dealiased = sym.dealias();
  return dealiased instanceof RustOutputSymbol ? dealiased : sym;
}

function ImplBlockContent(props: ImplBlockContentProps): Children {
  const initialType = props.type;
  const isBareTypeRef = isRefkeyTarget(initialType);
  const resolvedBareRef = isBareTypeRef
    ? rustRef(toRefkey(initialType))
    : undefined;

  const TypeSlot = createSymbolSlot();
  const firstSlotSymbol = isBareTypeRef ? undefined : TypeSlot.firstSymbol;

  const resolvedTarget = computed<RustOutputSymbol | undefined>(() => {
    if (resolvedBareRef) {
      return dealiasRustSymbol(resolvedBareRef()[1]);
    }

    const captured = firstSlotSymbol?.value;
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

  const inferredTypeParams = computed<TypeParameterProp[]>(() => {
    if (!isBareTypeRef || props.typeParameters !== undefined) {
      return [];
    }

    const target = targetNamedType.value;
    if (!target) {
      return [];
    }

    const params: TypeParameterProp[] = [];
    for (const tp of target.typeParameters) {
      if (!(tp instanceof RustOutputSymbol)) {
        continue;
      }
      if (tp.symbolKind === "lifetime") {
        params.push({ lifetime: tp.name });
      } else if (tp.isConst) {
        const constType = tp.metadata?.constType as Children | undefined;
        params.push({ name: tp.name, constType });
      } else {
        params.push({ name: tp.name });
      }
    }
    return params;
  });

  const targetTypeArgs = computed<Children[]>(() => {
    if (!isBareTypeRef) {
      return [];
    }

    const target = targetNamedType.value;
    if (!target || target.typeParameters.size === 0) {
      return [];
    }

    if (props.typeParameters !== undefined) {
      const normalized = normalizeTypeParameters(props.typeParameters);
      if (normalized.length === target.typeParameters.size) {
        return normalized.map((param) =>
          param.lifetime !== undefined
            ? normalizeLifetime(param.lifetime)
            : typeof param.name === "string"
              ? param.name
              : param.name!.name,
        );
      }
    }

    const args: Children[] = [];
    for (const tp of target.typeParameters) {
      if (tp instanceof RustOutputSymbol) {
        args.push(tp.name);
      }
    }
    return args;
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

  const renderedInferredTypeParams = memo(() => {
    const params = inferredTypeParams.value;
    if (params.length === 0) {
      return <></>;
    }

    return <TypeParameters params={params} declare={false} />;
  });

  const renderedTargetTypeArgs = memo(() => {
    const args = targetTypeArgs.value;
    if (args.length === 0) {
      return <></>;
    }

    return (
      <group>
        {"<"}
        <Indent softline trailingBreak>
          <For each={args} comma line ender={<ifBreak>,</ifBreak>}>
            {(arg) => arg}
          </For>
        </Indent>
        {">"}
      </group>
    );
  });

  const body = memo(() => {
    const resolved = resolvedTarget.value;
    // Wait for bare type refkeys to resolve before mounting children so
    // member symbols are never transiently attached to a fallback owner.
    if (isBareTypeRef && !resolved) {
      return <Block />;
    }

    const owner = resolved ?? fallbackSymbol;
    const implScope = createImplScope(owner, props.scopeParent);
    return (
      <MemberScope value={implScope}>
        <Block>{props.children}</Block>
      </MemberScope>
    );
  });

  return (
    <>
      <group>
        {props.unsafe && "unsafe "}impl
        <Show when={props.hasExplicitTypeParams}>
          <TypeParameters params={props.typeParameters} />
        </Show>
        <Show when={!props.hasExplicitTypeParams}>
          {renderedInferredTypeParams}
        </Show>{" "}
        <Show when={props.trait !== undefined}>
          {renderTraitExpression(props.trait)} for{" "}
        </Show>
        {resolvedBareRef ? (
          resolvedBareRef()[0]
        ) : (
          <TypeSlot>{props.type}</TypeSlot>
        )}
        {renderedTargetTypeArgs}
        <Show when={props.whereClause !== undefined}>
          <br />
          <WhereClause>{props.whereClause}</WhereClause>
          <br />
        </Show>
        <Show when={props.whereClause === undefined}> </Show>
      </group>
      {body}
    </>
  );
}

/**
 * Declares an inherent or trait Rust `impl` block (`impl Type { ... }` or
 * `impl Trait for Type { ... }`).
 *
 * Resolves `type` and `trait` reactively so forward references and cross-module
 * refkeys work seamlessly, automatically infers generic parameters for bare
 * generic type refkeys, and establishes a {@link RustImplScope} via
 * {@link MemberScope} so declared methods attach to the target type's member
 * space.
 *
 * @example
 * ```tsx
 * <ImplBlock type={userRef}>
 *   <FunctionDeclaration name="greet" pub returnType="String">
 *     self.name.clone()
 *   </FunctionDeclaration>
 * </ImplBlock>
 * ```
 */
export function ImplBlock(props: ImplBlockProps): Children {
  const parentScope = useRustScope();
  const hasExplicitTypeParams = Boolean(
    props.typeParameters && props.typeParameters.length > 0,
  );
  const genericScope = hasExplicitTypeParams
    ? createGenericScope("impl generic scope", parentScope)
    : undefined;
  const scopeParent: RustScopeBase = genericScope ?? parentScope;

  return (
    <>
      <DocCommentHeader>{props.doc}</DocCommentHeader>
      <AttributeList attributes={props.attributes} endline />
      <Show when={genericScope !== undefined}>
        <Scope value={genericScope!}>
          <ImplBlockContent
            type={props.type}
            trait={props.trait}
            unsafe={props.unsafe}
            typeParameters={props.typeParameters}
            whereClause={props.whereClause}
            hasExplicitTypeParams={hasExplicitTypeParams}
            parentScope={parentScope}
            scopeParent={scopeParent}
          >
            {props.children}
          </ImplBlockContent>
        </Scope>
      </Show>
      <Show when={genericScope === undefined}>
        <ImplBlockContent
          type={props.type}
          trait={props.trait}
          unsafe={props.unsafe}
          typeParameters={props.typeParameters}
          whereClause={props.whereClause}
          hasExplicitTypeParams={hasExplicitTypeParams}
          parentScope={parentScope}
          scopeParent={scopeParent}
        >
          {props.children}
        </ImplBlockContent>
      </Show>
    </>
  );
}

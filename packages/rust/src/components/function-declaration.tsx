import {
  Block,
  computed,
  createContentSlot,
  effect,
  Indent,
  MemberName,
  Name,
  onCleanup,
  Scope,
  Show,
  type Children,
  type Namekey,
  type Refkey,
} from "@alloy-js/core";

import { useRustScope } from "../scopes/contexts.js";
import { createFunctionScope } from "../scopes/factories.js";
import { RustImplScope } from "../scopes/rust-impl-scope.js";
import { RustTraitImplScope } from "../scopes/rust-trait-impl-scope.js";
import { RustTraitScope } from "../scopes/rust-trait-scope.js";
import {
  createFunctionSymbol,
  createMethodSymbol,
} from "../symbols/factories.js";
import { normalizeAttributes, type AttributeInput } from "./attribute.jsx";
import { Declaration } from "./declaration.jsx";
import { toDocCommentNode } from "./doc-comment.jsx";
import { MemberDeclaration } from "./member-declaration.jsx";
import { Parameters, type FunctionParameterDescriptor } from "./parameters.jsx";
import { TypeParameters, type TypeParameterInput } from "./type-parameters.jsx";
import { applyVisibility, type RustVisibilityProps } from "./visibility.jsx";
import {
  DeclarationWhereClause,
  hasWhereClauseContent,
  type WhereClauseInput,
} from "./where-clause.jsx";

/**
 * Standard receiver syntax for Rust methods (`&self`, `&mut self`, `self`,
 * `mut self`). Custom receivers (such as `"&'a self"` or `code` expressions)
 * may also be passed via `Children`.
 */
export type RustReceiver = "&self" | "&mut self" | "self" | "mut self";

/**
 * Props for {@link FunctionDeclaration}.
 */
export interface FunctionDeclarationProps extends RustVisibilityProps {
  /**
   * Function or method name (or namekey), formatted using the active Rust
   * naming policy.
   */
  name: string | Namekey;

  /**
   * Refkey or array of refkeys used to reference this function or method.
   */
  refkey?: Refkey | Refkey[];

  /**
   * When `true`, declares a `const fn`.
   */
  const?: boolean;

  /**
   * When `true`, declares an `async fn`.
   */
  async?: boolean;

  /**
   * When `true`, declares an `unsafe fn`.
   */
  unsafe?: boolean;

  /**
   * Optional ABI specification: `true` renders `extern fn`, while a string
   * (e.g., `"C"`) renders `extern "C" fn`.
   */
  extern?: boolean | string;

  /**
   * Opt-in method receiver (e.g., `"&self"`, `"&mut self"`, `"self"`, or
   * custom `Children` like `code\`&${aRef} self\``). Omitting `receiver`
   * declares a free or associated function without `self`. Specifying
   * `receiver` on a free function outside an `impl` or `trait` throws an
   * error.
   */
  receiver?: RustReceiver | Children;

  /**
   * Typed function or method parameter descriptors, declared as symbols inside
   * the function's {@link RustFunctionScope}.
   */
  parameters?: readonly FunctionParameterDescriptor[];

  /**
   * Optional return type expression (`-> ReturnType`).
   */
  returnType?: Children;

  /**
   * Generic lifetimes, type parameters, and const generics for the function.
   */
  typeParameters?: readonly TypeParameterInput[];

  /**
   * Optional `where` clause predicate or list of predicates.
   */
  whereClause?: WhereClauseInput;

  /**
   * Outer attributes emitted above the function.
   */
  attributes?: readonly AttributeInput[];

  /**
   * Outer documentation comment (`///`) emitted above the function.
   */
  doc?: Children;

  /**
   * Function body. Inside a {@link TraitDeclaration}, omitting or rendering
   * empty `children` emits an abstract method signature ending in `;`;
   * elsewhere, omitting `children` emits an empty `{}` body.
   */
  children?: Children;
}

function assertNoTraitItemVisibility(pub: RustVisibilityProps["pub"]): void {
  if (pub !== undefined && pub !== false) {
    throw new Error(
      "Visibility modifiers (`pub`) are not allowed on items inside a trait declaration or trait impl block (Rust E0449).",
    );
  }
}

function assertReceiverAllowed(
  isMethod: boolean,
  receiver: RustReceiver | Children | undefined,
): void {
  if (!isMethod && receiver !== undefined) {
    throw new Error(
      "Method receiver is only allowed on functions inside an impl block or trait declaration.",
    );
  }
}

/**
 * Declares a Rust free function, associated function, inherent method, or
 * trait method.
 *
 * Inside an {@link ImplBlock} or {@link TraitDeclaration}, registers a method
 * symbol via {@link MemberDeclaration}; otherwise registers a free function
 * via {@link Declaration}. Method receivers are strictly opt-in: omit
 * `receiver` for associated functions (`fn new()`), or pass `receiver="&self"`
 * / `"&mut self"` / `"self"` for instance methods.
 *
 * Establishes a lexical {@link RustFunctionScope} (without an `ownerSymbol`)
 * so parameters and local variables resolve cleanly as bare identifiers.
 *
 * @example
 * ```tsx
 * <FunctionDeclaration
 *   name="greet"
 *   pub
 *   parameters={[{ name: "name", type: "&str", refkey: nameRef }]}
 *   returnType="String"
 * >
 *   {code`format!("Hello, {}!", ${nameRef})`}
 * </FunctionDeclaration>
 * ```
 */
export function FunctionDeclaration(props: FunctionDeclarationProps): Children {
  const parentScope = useRustScope();
  const isInTrait = parentScope instanceof RustTraitScope;
  const isInTraitImpl = parentScope instanceof RustTraitImplScope;
  const isMethod =
    parentScope instanceof RustImplScope || isInTrait || isInTraitImpl;

  assertReceiverAllowed(isMethod, props.receiver);
  if (isInTrait || isInTraitImpl) {
    assertNoTraitItemVisibility(props.pub);
  }

  const fnSymbol = isMethod
    ? createMethodSymbol(props.name, {
        refkeys: props.refkey,
        isAsync: props.async,
        isUnsafe: props.unsafe,
        isConst: props.const,
        receiverType: props.receiver,
      })
    : createFunctionSymbol(props.name, {
        refkeys: props.refkey,
        isAsync: props.async,
        isUnsafe: props.unsafe,
        isConst: props.const,
      });

  if (isInTrait || isInTraitImpl) {
    effect(() => {
      assertNoTraitItemVisibility(props.pub);
    });
  } else {
    applyVisibility(fnSymbol, () => props.pub);
  }

  effect(() => {
    assertReceiverAllowed(isMethod, props.receiver);
    fnSymbol.isConst = Boolean(props.const);
    fnSymbol.isAsync = Boolean(props.async);
    fnSymbol.isUnsafe = Boolean(props.unsafe);
    fnSymbol.receiverType = props.receiver;
  });

  onCleanup(() => fnSymbol.delete());

  const fnScope = createFunctionScope(fnSymbol.name, parentScope);
  onCleanup(() => {
    fnScope.parent = undefined;
  });

  const docNode = computed(() => toDocCommentNode(props.doc));
  const attrs = computed(() => normalizeAttributes(props.attributes));
  const hasWhere = computed(() => hasWhereClauseContent(props.whereClause));
  const externPrefix = computed(() => {
    if (props.extern === true) {
      return "extern ";
    }
    if (typeof props.extern === "string" && props.extern.length > 0) {
      return `extern "${props.extern}" `;
    }
    return "";
  });

  const BodySlot = createContentSlot();

  const signatureAndBody: Children = (
    <>
      {fnSymbol.isConst && "const "}
      {fnSymbol.isAsync && "async "}
      {fnSymbol.isUnsafe && "unsafe "}
      {externPrefix.value}
      fn {isMethod ? <MemberName /> : <Name />}
      <TypeParameters parameters={props.typeParameters} />
      <Parameters
        receiver={fnSymbol.receiverType}
        parameters={props.parameters}
      />
      <Show when={props.returnType !== undefined}>
        {" -> "}
        {props.returnType}
      </Show>
      <Show when={isInTrait}>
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
        <Indent
          hardline={BodySlot.hasContent}
          nobreak={BodySlot.isEmpty}
          trailingBreak={BodySlot.hasContent}
        >
          <BodySlot>{() => props.children}</BodySlot>
        </Indent>
        <BodySlot.WhenHasContent>{"}"}</BodySlot.WhenHasContent>
      </Show>
      <Show when={!isInTrait}>
        <DeclarationWhereClause whereClause={props.whereClause} trailingComma />
        <Show when={hasWhere.value}>
          <hbr />
        </Show>
        <Show when={!hasWhere.value}> </Show>
        <Block>{props.children}</Block>
      </Show>
    </>
  );

  return (
    <Scope value={fnScope}>
      {isMethod ? (
        <MemberDeclaration
          symbol={fnSymbol}
          doc={docNode.value}
          attributes={attrs.value}
        >
          {signatureAndBody}
        </MemberDeclaration>
      ) : (
        <Declaration
          symbol={fnSymbol}
          doc={docNode.value}
          attributes={attrs.value}
        >
          {signatureAndBody}
        </Declaration>
      )}
    </Scope>
  );
}

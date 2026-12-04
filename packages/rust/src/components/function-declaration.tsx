import {
  Block,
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
import { RustTraitScope } from "../scopes/rust-trait-scope.js";
import {
  createFunctionSymbol,
  createMethodSymbol,
} from "../symbols/factories.js";
import { AttributeList } from "./attribute.jsx";
import { Declaration } from "./declaration.jsx";
import { DocCommentHeader } from "./doc-comment.jsx";
import { MemberDeclaration } from "./member-declaration.jsx";
import { Name } from "./name.jsx";
import { Parameters, type ParameterInput } from "./parameters.jsx";
import {
  TypeParameters,
  WhereClause,
  type TypeParameterInput,
} from "./type-parameters.jsx";
import type { RustVisibilityProps } from "./visibility.jsx";

/**
 * Receiver syntax for Rust methods (`&self`, `&mut self`, `self`, `mut self`,
 * `"none"` for associated functions, or a custom receiver such as `"&'a self"`).
 */
export type RustReceiver =
  | "&self"
  | "&mut self"
  | "self"
  | "mut self"
  | "none"
  | (string & {});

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
   * Method receiver when declared inside an {@link ImplBlock} or
   * {@link TraitDeclaration}. Defaults to `"&self"` inside `impl`/`trait`
   * scopes; pass `"none"` for associated functions (`fn new()`). Ignored for
   * free functions.
   */
  receiver?: RustReceiver;

  /**
   * Function or method parameters, declared as symbols inside the function's
   * {@link RustFunctionScope}.
   */
  parameters?: readonly ParameterInput[];

  /**
   * Optional return type expression (`-> ReturnType`).
   */
  returnType?: Children;

  /**
   * Generic lifetimes, type parameters, and const generics for the function.
   */
  typeParameters?: readonly TypeParameterInput[];

  /**
   * Optional `where` clause predicate content.
   */
  whereClause?: Children;

  /**
   * Outer attributes emitted above the function.
   */
  attributes?: readonly Children[];

  /**
   * Outer documentation comment (`///`) emitted above the function.
   */
  doc?: Children;

  /**
   * Function body. Inside a {@link TraitDeclaration}, omitting `children`
   * emits an abstract method signature ending in `;`; elsewhere, omitting
   * `children` emits an empty `{}` body.
   */
  children?: Children;
}

/**
 * Declares a Rust free function, associated function, inherent method, or
 * trait method.
 *
 * Inside an {@link ImplBlock} or {@link TraitDeclaration}, registers a method
 * symbol via {@link MemberDeclaration}; otherwise registers a free function
 * via {@link Declaration}. Establishes a lexical {@link RustFunctionScope}
 * (without an `ownerSymbol`) so parameters and local variables resolve cleanly
 * as bare identifiers.
 *
 * @example
 * ```tsx
 * <FunctionDeclaration
 *   name="greet"
 *   pub
 *   parameters={[{ name: "name", type: "str", refType: "&", refkey: nameRef }]}
 *   returnType="String"
 * >
 *   {code`format!("Hello, {}!", ${nameRef})`}
 * </FunctionDeclaration>
 * ```
 */
export function FunctionDeclaration(props: FunctionDeclarationProps): Children {
  const parentScope = useRustScope();
  const isInTrait = parentScope instanceof RustTraitScope;
  const isMethod = parentScope instanceof RustImplScope || isInTrait;
  const effectiveReceiver = isMethod ? (props.receiver ?? "&self") : "none";
  const receiverValue =
    effectiveReceiver === "none" ? undefined : effectiveReceiver;

  const fnSymbol = isMethod
    ? createMethodSymbol(props.name, {
        refkeys: props.refkey,
        pub: props.pub,
        isAsync: props.async,
        isUnsafe: props.unsafe,
        isConst: props.const,
        receiverType: receiverValue,
      })
    : createFunctionSymbol(props.name, {
        refkeys: props.refkey,
        pub: props.pub,
        isAsync: props.async,
        isUnsafe: props.unsafe,
        isConst: props.const,
      });
  onCleanup(() => fnSymbol.delete());

  const fnScope = createFunctionScope(fnSymbol.name, parentScope);
  const isAbstractTraitMethod = isInTrait && props.children === undefined;

  const declarationContent: Children = (
    <Scope value={fnScope}>
      <group>
        {props.const && "const "}
        {props.async && "async "}
        {props.unsafe && "unsafe "}
        fn <Name />
        <TypeParameters params={props.typeParameters} />
        <Parameters receiver={receiverValue} parameters={props.parameters} />
        <Show when={props.returnType !== undefined}>
          {" -> "}
          {props.returnType}
        </Show>
        <Show when={props.whereClause !== undefined}>
          <br />
          <WhereClause>{props.whereClause}</WhereClause>
          <Show when={!isAbstractTraitMethod}>
            <br />
          </Show>
        </Show>
        <Show when={props.whereClause === undefined && !isAbstractTraitMethod}>
          {" "}
        </Show>
      </group>
      {isAbstractTraitMethod ? ";" : <Block>{props.children}</Block>}
    </Scope>
  );

  return (
    <>
      <DocCommentHeader>{props.doc}</DocCommentHeader>
      <AttributeList attributes={props.attributes} endline />
      {isMethod ? (
        <MemberDeclaration symbol={fnSymbol}>
          {declarationContent}
        </MemberDeclaration>
      ) : (
        <Declaration symbol={fnSymbol}>{declarationContent}</Declaration>
      )}
    </>
  );
}

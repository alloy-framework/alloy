import {
  createSymbolSlot,
  Declaration as CoreDeclaration,
  onCleanup,
  Show,
  type Children,
  type Namekey,
  type Refkey,
} from "@alloy-js/core";

import { createVariableSymbol } from "../symbols/factories.js";
import { Name, RustActiveDeclarationContext } from "./name.jsx";

/**
 * Props for {@link LetBinding}.
 */
export interface LetBindingProps {
  /**
   * Local variable name (or namekey), registered as a symbol in the enclosing
   * {@link RustLexicalScope} and formatted using the active Rust naming policy.
   */
  name?: string | Namekey;

  /**
   * Non-symbol destructuring pattern (e.g., `"(a, b)"` or `"User { id, .. }"`)
   * used instead of `name` when binding a pattern rather than a single
   * identifier.
   */
  pattern?: Children;

  /**
   * Refkey or array of refkeys used to reference this local variable when
   * `name` is provided.
   */
  refkey?: Refkey | Refkey[];

  /**
   * When `true`, renders a mutable binding (`let mut ...`).
   */
  mutable?: boolean;

  /**
   * Optional explicit type annotation (`: Type`).
   */
  type?: Children;

  /**
   * Optional initializer expression (`= <children>`).
   */
  children?: Children;
}

/**
 * Renders a Rust `let` binding statement (`let [mut] name[: Type] [= expr];`).
 *
 * When `name` is provided, registers a local variable symbol in the enclosing
 * {@link RustLexicalScope} (or {@link RustFunctionScope}) via
 * {@link createVariableSymbol} so the binding can be referenced with `refkey`,
 * formatted with the active Rust naming policy, and deconflicted automatically.
 * Pass `pattern` instead of `name` for destructuring bindings such as
 * `let (a, b) = pair;`.
 *
 * @example
 * ```tsx
 * <FunctionDeclaration name="demo">
 *   <LetBinding name="totalCount" mutable type="usize" refkey={countRef}>
 *     0
 *   </LetBinding>
 *   <hbr />
 *   {code`${countRef} += 1;`}
 * </FunctionDeclaration>
 * ```
 */
export function LetBinding(props: LetBindingProps): Children {
  if (props.name !== undefined && props.pattern !== undefined) {
    throw new Error("LetBinding cannot specify both `name` and `pattern`.");
  }

  if (props.name === undefined && props.pattern === undefined) {
    throw new Error("LetBinding requires either a `name` or `pattern` prop.");
  }

  if (props.name !== undefined) {
    const TypeSlot = createSymbolSlot();
    const varSymbol = createVariableSymbol(props.name, {
      refkeys: props.refkey,
      ...(props.type !== undefined ? { type: TypeSlot.firstSymbol } : {}),
    });
    onCleanup(() => varSymbol.delete());

    return (
      <CoreDeclaration symbol={varSymbol}>
        <RustActiveDeclarationContext.Provider value={varSymbol}>
          let {props.mutable && "mut "}
          <Name />
          <Show when={props.type !== undefined}>
            {": "}
            <TypeSlot>{props.type}</TypeSlot>
          </Show>
          <Show when={props.children !== undefined}>
            {" = "}
            {props.children}
          </Show>
          ;
        </RustActiveDeclarationContext.Provider>
      </CoreDeclaration>
    );
  }

  return (
    <>
      let {props.mutable && "mut "}
      {props.pattern}
      <Show when={props.type !== undefined}>
        {": "}
        {props.type}
      </Show>
      <Show when={props.children !== undefined}>
        {" = "}
        {props.children}
      </Show>
      ;
    </>
  );
}

import {
  childrenArray,
  computed,
  Declaration as CoreDeclaration,
  createSymbolSlot,
  isComponentCreator,
  Name,
  onCleanup,
  Show,
  type Children,
  type Namekey,
  type Refkey,
} from "@alloy-js/core";

import { createVariableSymbol } from "../symbols/factories.js";
import { BlockExpression } from "./block-expression.jsx";
import { BlockScope } from "./block-scope.jsx";
import { ClosureExpression } from "./closure-expression.jsx";
import { flattenMeaningfulChildren } from "./expression-utils.js";
import { ForExpression } from "./for-expression.jsx";
import { ElseClause, ElseIfClause, IfExpression } from "./if-expression.jsx";
import { LoopExpression } from "./loop-expression.jsx";
import { MacroCall, type MacroCallProps } from "./macro-call.jsx";
import { MatchExpression } from "./match-expression.jsx";
import { StructExpression } from "./struct-expression.jsx";
import { WhileExpression } from "./while-expression.jsx";

/**
 * Shared base props for {@link LetStatement}.
 */
export interface LetStatementBaseProps {
  /**
   * Optional explicit type annotation (`: Type`). Captured via a symbol slot
   * so `memberRefkey()` resolves field and method accesses on the variable.
   */
  type?: Children;

  /**
   * Optional initializer expression (`= <initializer>`). When omitted, falls
   * back to `children`. Also captured via a symbol slot for type inference
   * (e.g., from {@link StructExpression}).
   */
  initializer?: Children;

  /**
   * Optional diverging `else` block for Rust `let ... else { ... };`
   * statements (Rust 1.65+), wrapped in a {@link BlockScope}.
   */
  else?: Children;

  /**
   * Optional initializer expression when `initializer` is not specified.
   */
  children?: Children;
}

/**
 * Props for {@link LetStatement} when declaring a single symbol-backed local
 * variable identifier.
 */
export interface LetStatementWithNameProps extends LetStatementBaseProps {
  /**
   * Local variable name (or namekey), registered as a symbol in the enclosing
   * {@link RustLexicalScope} and formatted using the active Rust naming policy.
   */
  name: string | Namekey;

  /**
   * When `true`, renders a mutable binding (`let mut name ...`).
   */
  mutable?: boolean;

  /**
   * Refkey or array of refkeys used to reference this local variable.
   */
  refkey?: Refkey | Refkey[];

  /**
   * Disallowed when `name` is provided.
   */
  pattern?: never;
}

/**
 * Props for {@link LetStatement} when binding a non-symbol destructuring or
 * refutable pattern (e.g., `"(a, b)"`, `"Some(x)"`, `"User { id, .. }"`).
 */
export interface LetStatementWithPatternProps extends LetStatementBaseProps {
  /**
   * Destructuring or refutable pattern bound by this `let` statement.
   */
  pattern: Children;

  /**
   * Disallowed when `pattern` is provided.
   */
  name?: never;

  /**
   * Disallowed when `pattern` is provided; place `mut` on individual bindings
   * inside `pattern` instead (e.g., `"(mut a, mut b)"`).
   */
  mutable?: never;

  /**
   * Disallowed when `pattern` is provided.
   */
  refkey?: never;
}

/**
 * Props for {@link LetStatement}.
 */
export type LetStatementProps =
  | LetStatementWithNameProps
  | LetStatementWithPatternProps;

function endsWithBraceExpression(items: Children[]): boolean {
  const meaningful = flattenMeaningfulChildren(items);
  const last = meaningful.at(-1);
  if (last === undefined) {
    return false;
  }

  if (
    isComponentCreator(last, BlockExpression) ||
    isComponentCreator(last, BlockScope) ||
    isComponentCreator(last, IfExpression) ||
    isComponentCreator(last, ElseIfClause) ||
    isComponentCreator(last, ElseClause) ||
    isComponentCreator(last, MatchExpression) ||
    isComponentCreator(last, ForExpression) ||
    isComponentCreator(last, WhileExpression) ||
    isComponentCreator(last, LoopExpression) ||
    isComponentCreator(last, StructExpression) ||
    isComponentCreator(last, ClosureExpression)
  ) {
    return true;
  }

  if (isComponentCreator(last, MacroCall)) {
    const macroProps = last.props as MacroCallProps | undefined;
    return macroProps?.delimiter === "brace";
  }

  if (typeof last === "string") {
    return last.trimEnd().endsWith("}");
  }

  return false;
}

/**
 * Renders a Rust `let` statement
 * (`let [mut] name|pattern[: Type] [= expr] [else { ... }];`).
 *
 * When `name` is provided, registers a local variable symbol in the enclosing
 * {@link RustLexicalScope} (or {@link RustFunctionScope}) via
 * {@link createVariableSymbol} and captures symbol flow from `type` and the
 * initializer so `memberRefkey(localRef, fieldRef)` resolves cleanly. Pass
 * `pattern` instead of `name` for destructuring or `let ... else` bindings.
 *
 * When `else` is provided and the initializer ends with a brace expression
 * (such as {@link BlockExpression} or {@link IfExpression}), automatically
 * parenthesizes the initializer (`let Some(x) = ({ ... }) else { ... };`) as
 * required by Rust's `let-else` grammar.
 *
 * @example
 * ```tsx
 * <FunctionDeclaration name="demo">
 *   <List>
 *     <LetStatement name="user" type={userRef} refkey={uRef} initializer="load_user()" />
 *     <LetStatement pattern="Some(id)" initializer="maybe_id" else="return;" />
 *     {code`log(${memberRefkey(uRef, nameFieldRef)}, id);`}
 *   </List>
 * </FunctionDeclaration>
 * ```
 */
export function LetStatement(props: LetStatementProps): Children {
  const hasName = props.name !== undefined;
  const hasPattern = props.pattern !== undefined;

  if (hasName && hasPattern) {
    throw new Error("LetStatement cannot specify both `name` and `pattern`.");
  }

  if (!hasName && !hasPattern) {
    throw new Error("LetStatement requires either a `name` or `pattern` prop.");
  }

  if (hasPattern && (props as { mutable?: boolean }).mutable) {
    throw new Error(
      "LetStatement cannot specify `mutable` with `pattern`; place `mut` on individual bindings inside `pattern` instead.",
    );
  }

  const initializer = computed(() =>
    props.initializer !== undefined ? props.initializer : props.children,
  );
  const parenthesizeInit = computed(() => {
    if (props.else === undefined || initializer.value === undefined) {
      return false;
    }
    return endsWithBraceExpression(childrenArray(() => initializer.value));
  });

  if (hasName) {
    const TypeSlot = createSymbolSlot();
    const ValueSlot = createSymbolSlot();
    const variableType = computed(() => {
      const explicitType = TypeSlot.firstSymbol.value;
      if (explicitType) {
        return explicitType;
      }
      const initSym = ValueSlot.firstSymbol.value;
      if (!initSym) {
        return undefined;
      }
      return initSym.hasTypeSymbol ? initSym.type : initSym;
    });

    const varSymbol = createVariableSymbol(props.name!, {
      refkeys: props.refkey,
      type: variableType,
    });
    onCleanup(() => varSymbol.delete());

    return (
      <CoreDeclaration symbol={varSymbol}>
        let {props.mutable && "mut "}
        <Name />
        <Show when={props.type !== undefined}>
          {": "}
          <TypeSlot>{props.type}</TypeSlot>
        </Show>
        <Show when={initializer.value !== undefined}>
          {" = "}
          {parenthesizeInit.value && "("}
          <ValueSlot>{initializer.value}</ValueSlot>
          {parenthesizeInit.value && ")"}
        </Show>
        <Show when={props.else !== undefined}>
          {" else "}
          <BlockScope>{props.else}</BlockScope>
        </Show>
        ;
      </CoreDeclaration>
    );
  }

  return (
    <>
      let {props.pattern}
      <Show when={props.type !== undefined}>
        {": "}
        {props.type}
      </Show>
      <Show when={initializer.value !== undefined}>
        {" = "}
        {parenthesizeInit.value && "("}
        {initializer.value}
        {parenthesizeInit.value && ")"}
      </Show>
      <Show when={props.else !== undefined}>
        {" else "}
        <BlockScope>{props.else}</BlockScope>
      </Show>
      ;
    </>
  );
}

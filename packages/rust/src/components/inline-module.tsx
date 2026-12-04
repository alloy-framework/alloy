import {
  Block,
  createSymbol,
  onCleanup,
  Scope,
  Show,
  useBinder,
  type Children,
  type Namekey,
  type Refkey,
} from "@alloy-js/core";

import { useRustNamePolicy } from "../name-policy.js";
import { useRustScope } from "../scopes/contexts.js";
import { createModuleScope } from "../scopes/factories.js";
import { RustCrateScope } from "../scopes/rust-crate-scope.js";
import { RustModuleScope } from "../scopes/rust-module-scope.js";
import { RustOutputSymbol } from "../symbols/rust-output-symbol.js";
import { AttributeList } from "./attribute.jsx";
import { Declaration } from "./declaration.jsx";
import { DocCommentHeader } from "./doc-comment.jsx";
import { Name } from "./name.jsx";
import { UseStatements } from "./use-statements.jsx";
import { applyVisibility, type RustVisibilityProps } from "./visibility.jsx";

/**
 * Props for {@link InlineModule}.
 */
export interface InlineModuleProps extends RustVisibilityProps {
  /**
   * Module name (or namekey), formatted as `snake_case` by the default Rust
   * naming policy.
   */
  name: string | Namekey;

  /**
   * Optional refkey or array of refkeys identifying this module (useful as a
   * `pub(in ...)` visibility target).
   */
  refkey?: Refkey | Refkey[];

  /**
   * Outer attributes emitted above the inline module (e.g., `#[cfg(test)]`).
   */
  attributes?: readonly Children[];

  /**
   * Outer documentation comment (`///`) emitted above the inline module.
   */
  doc?: Children;

  /**
   * Items declared inside the inline module's {@link RustModuleScope}.
   */
  children?: Children;
}

/**
 * Declares an inline Rust module (`mod name { ... }`), establishing a nested
 * {@link RustModuleScope} with automatic `use` statement collection.
 *
 * @example
 * ```tsx
 * <InlineModule name="tests" attributes={[<Attribute name="cfg" args="test" />]}>
 *   <FunctionDeclaration name="works" attributes={[<Attribute name="test" />]}>
 *     assert_eq!(1 + 1, 2);
 *   </FunctionDeclaration>
 * </InlineModule>
 * ```
 */
export function InlineModule(props: InlineModuleProps): Children {
  const parentScope = useRustScope();
  if (
    !(parentScope instanceof RustCrateScope) &&
    !(parentScope instanceof RustModuleScope)
  ) {
    throw new Error(
      "InlineModule can only be declared inside a crate or module scope.",
    );
  }

  const modSymbol = createSymbol(
    RustOutputSymbol,
    props.name,
    parentScope.types,
    {
      binder: parentScope.binder ?? useBinder(),
      refkeys: props.refkey,
      namePolicy: useRustNamePolicy().for("module"),
      symbolKind: "module",
    },
  );
  applyVisibility(modSymbol, props.pub);
  onCleanup(() => modSymbol.delete());

  const modScope = createModuleScope(modSymbol.name, parentScope, {
    binder: parentScope.binder,
    moduleSegments: [modSymbol.name],
  });

  return (
    <>
      <DocCommentHeader>{props.doc}</DocCommentHeader>
      <AttributeList attributes={props.attributes} endline />
      <Declaration symbol={modSymbol}>
        mod <Name />{" "}
        <Scope value={modScope}>
          <Block>
            <Show when={modScope.imports.size > 0}>
              <UseStatements />
              <Show when={props.children !== undefined}>
                <hbr />
                <hbr />
              </Show>
            </Show>
            {props.children}
          </Block>
        </Scope>
      </Declaration>
    </>
  );
}

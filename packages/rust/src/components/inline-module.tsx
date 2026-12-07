import {
  Block,
  computed,
  createContentSlot,
  effect,
  For,
  Name,
  onCleanup,
  Scope,
  Show,
  type Children,
  type Namekey,
  type Refkey,
} from "@alloy-js/core";

import { useRustScope } from "../scopes/contexts.js";
import { createModuleScope } from "../scopes/factories.js";
import { RustModuleScope } from "../scopes/rust-module-scope.js";
import { createModuleSymbol } from "../symbols/factories.js";
import {
  normalizeAttributes,
  normalizeInnerAttributes,
  type AttributeInput,
  type InnerAttributeInput,
} from "./attribute.jsx";
import { Declaration } from "./declaration.jsx";
import { InnerDocComment, toDocCommentNode } from "./doc-comment.jsx";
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
   * Outer attributes emitted above `mod <name>` (e.g., `#[cfg(test)]`).
   */
  attributes?: readonly AttributeInput[];

  /**
   * Inner attributes emitted inside `mod <name> { ... }` before `use`
   * statements (e.g., `#![allow(dead_code)]`).
   */
  innerAttributes?: readonly InnerAttributeInput[];

  /**
   * Outer documentation comment (`///`) emitted above `mod <name>`.
   */
  doc?: Children;

  /**
   * Inner documentation comment (`//!`) emitted at the top of the module body,
   * before inner attributes and `use` statements.
   */
  innerDoc?: Children;

  /**
   * Items declared inside the inline module's {@link RustModuleScope}.
   */
  children?: Children;
}

/**
 * Declares an inline Rust module (`mod name { ... }`), establishing a nested
 * {@link RustModuleScope} with reactive module path segments, inner doc
 * comments (`//!`), inner attributes (`#![...]`), and automatic `use`
 * statement collection in canonical Rust order.
 *
 * @example
 * ```tsx
 * <InlineModule
 *   name="tests"
 *   attributes={[{ name: "cfg", args: "test" }]}
 *   innerAttributes={[{ name: "allow", args: "unused_imports" }]}
 * >
 *   <FunctionDeclaration name="works" attributes={["test"]}>
 *     assert_eq!(1 + 1, 2);
 *   </FunctionDeclaration>
 * </InlineModule>
 * ```
 */
export function InlineModule(props: InlineModuleProps): Children {
  const parentScope = useRustScope();
  if (!(parentScope instanceof RustModuleScope)) {
    throw new Error(
      "InlineModule can only be declared inside a crate or module scope.",
    );
  }

  const modSymbol = createModuleSymbol(props.name, {
    refkeys: props.refkey,
  });
  const modScope = createModuleScope(modSymbol.name, parentScope, {
    binder: parentScope.binder,
    moduleSegments: [modSymbol.name],
  });

  effect(() => {
    modScope.moduleSegments = [modSymbol.name];
  });

  applyVisibility([modSymbol, modScope], () => props.pub, {
    declaringModule: parentScope,
    scope: parentScope,
  });

  onCleanup(() => {
    modScope.parent = undefined;
    modSymbol.delete();
  });

  const docNode = computed(() => toDocCommentNode(props.doc));
  const attrs = computed(() => normalizeAttributes(props.attributes));
  const innerAttrs = computed(() =>
    normalizeInnerAttributes(props.innerAttributes),
  );
  const hasInnerDoc = computed(
    () =>
      props.innerDoc !== undefined &&
      props.innerDoc !== null &&
      props.innerDoc !== false &&
      props.innerDoc !== "",
  );
  const hasInnerAttrs = computed(() => innerAttrs.value !== undefined);
  const hasImports = computed(() => modScope.imports.size > 0);
  const BodySlot = createContentSlot();

  return (
    <Declaration
      symbol={modSymbol}
      doc={docNode.value}
      attributes={attrs.value}
    >
      mod <Name />{" "}
      <Scope value={modScope}>
        <Block>
          <Show when={hasInnerDoc.value}>
            <InnerDocComment>{props.innerDoc}</InnerDocComment>
            <Show
              when={
                hasInnerAttrs.value || hasImports.value || BodySlot.hasContent
              }
            >
              <hbr />
              <hbr />
            </Show>
          </Show>
          <Show when={hasInnerAttrs.value}>
            <For each={innerAttrs.value!} hardline>
              {(attr) => attr}
            </For>
            <Show when={hasImports.value || BodySlot.hasContent}>
              <hbr />
              <hbr />
            </Show>
          </Show>
          <Show when={hasImports.value}>
            <UseStatements />
            <Show when={BodySlot.hasContent}>
              <hbr />
              <hbr />
            </Show>
          </Show>
          <BodySlot>{() => props.children}</BodySlot>
        </Block>
      </Scope>
    </Declaration>
  );
}

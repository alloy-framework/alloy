import { code, For, memo, Show, type Children } from "@alloy-js/core";

import { escapeRustIdentifier } from "../name-policy.js";
import type { RustModuleScope } from "../scopes/rust-module-scope.js";
import { VisibilityPrefix, type RustVisibilityProps } from "./visibility.jsx";

interface ModDeclarationLineProps extends RustVisibilityProps {
  name: string;
  pathAttribute?: string;
  attributes?: Children[];
}

/**
 * Props for {@link ModDeclarations}.
 */
export interface ModDeclarationsProps {
  /**
   * The crate or module scope whose registered child modules should be emitted
   * as sorted `mod <name>;` declarations.
   */
  scope: RustModuleScope;
}

function ModDeclarationLine(props: ModDeclarationLineProps): Children {
  return (
    <>
      <Show when={props.pathAttribute !== undefined}>
        {code`#[path = "${props.pathAttribute}"]`}
        <hbr />
      </Show>
      <Show when={Boolean(props.attributes && props.attributes.length > 0)}>
        <For each={props.attributes!} hardline>
          {(attr) => attr}
        </For>
        <hbr />
      </Show>
      <VisibilityPrefix pub={props.pub} />
      {code`mod ${escapeRustIdentifier(props.name)};`}
    </>
  );
}

/**
 * Renders sorted `mod <name>;` declarations for all child modules registered
 * on the given {@link RustModuleScope} (including {@link RustCrateScope}).
 * Keyword module names are escaped with {@link escapeRustIdentifier}, and
 * non-raw keyword modules (`self`, `Self`, `super`, `crate`) include an
 * explicit `#[path = "..."]` attribute matching their emitted file/directory.
 *
 * @example
 * ```tsx
 * <ModDeclarations scope={crateScope} />
 * ```
 */
export function ModDeclarations(props: ModDeclarationsProps): Children {
  return memo(() => {
    const declarations = Array.from(props.scope.childModules.values()).sort(
      (left, right) =>
        escapeRustIdentifier(left.name).localeCompare(
          escapeRustIdentifier(right.name),
        ),
    );

    if (declarations.length === 0) {
      return <></>;
    }

    return (
      <For each={declarations} hardline>
        {(declaration) => (
          <ModDeclarationLine
            name={declaration.name}
            pathAttribute={declaration.pathAttribute}
            pub={declaration.pub}
            attributes={declaration.attributes}
          />
        )}
      </For>
    );
  });
}

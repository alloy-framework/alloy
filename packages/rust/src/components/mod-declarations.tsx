import { code, For, memo, Show, type Children } from "@alloy-js/core";

import type { RustCrateScope } from "../scopes/rust-crate-scope.js";
import type { RustModuleScope } from "../scopes/rust-module-scope.js";
import { VisibilityPrefix, type RustVisibilityProps } from "./visibility.jsx";

interface ModDeclarationLineProps extends RustVisibilityProps {
  name: string;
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
  scope: RustCrateScope | RustModuleScope;
}

function ModDeclarationLine(props: ModDeclarationLineProps): Children {
  return (
    <>
      <Show when={Boolean(props.attributes && props.attributes.length > 0)}>
        <For each={props.attributes!} hardline>
          {(attr) => attr}
        </For>
        <hbr />
      </Show>
      <VisibilityPrefix pub={props.pub} />
      {code`mod ${props.name};`}
    </>
  );
}

/**
 * Renders sorted `mod <name>;` declarations for all child modules registered
 * on the given {@link RustCrateScope} or {@link RustModuleScope}.
 *
 * @example
 * ```tsx
 * <ModDeclarations scope={crateScope} />
 * ```
 */
export function ModDeclarations(props: ModDeclarationsProps): Children {
  return memo(() => {
    const declarations = Array.from(props.scope.childModules.values()).sort(
      (left, right) => left.name.localeCompare(right.name),
    );

    if (declarations.length === 0) {
      return <></>;
    }

    return (
      <For each={declarations} hardline>
        {(declaration) => (
          <ModDeclarationLine
            name={declaration.name}
            pub={declaration.pub}
            attributes={declaration.attributes}
          />
        )}
      </For>
    );
  });
}

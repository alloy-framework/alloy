import type { OutputScopeOptions } from "@alloy-js/core";

import type { RustOutputSymbol } from "../symbols/rust-output-symbol.js";
import { RustMemberScope } from "./rust-member-scope.js";
import type { RustScopeBase } from "./rust-scope.js";

/**
 * Member scope for a Rust `impl` block targeting an owning symbol.
 */
export class RustImplScope extends RustMemberScope {
  public static readonly declarationSpaces: readonly string[] = [];

  constructor(
    ownerSymbol: RustOutputSymbol,
    parent: RustScopeBase | undefined,
    options: OutputScopeOptions = {},
  ) {
    super(ownerSymbol, parent, {
      name: `${ownerSymbol.name} impl scope`,
      ...options,
    });
  }
}

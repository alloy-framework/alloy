import { OutputScope, type OutputScopeOptions } from "@alloy-js/core";

import type { RustOutputSymbol } from "../symbols/rust-output-symbol.js";

/**
 * Base class for all Rust scopes in Alloy.
 *
 * Tracks the nearest enclosing crate and module scopes for fast lookup during
 * reference and visibility resolution.
 */
export class RustScopeBase extends OutputScope {
  constructor(
    name: string,
    parent: RustScopeBase | undefined,
    options?: OutputScopeOptions,
  ) {
    super(name, parent, options);
  }

  /**
   * The enclosing {@link RustCrateScope}, if any.
   */
  get enclosingCrate(): RustScopeBase | undefined {
    return (this.parent as RustScopeBase | undefined)?.enclosingCrate;
  }

  /**
   * The enclosing {@link RustModuleScope}, if any.
   */
  get enclosingModule(): RustScopeBase | undefined {
    return (this.parent as RustScopeBase | undefined)?.enclosingModule;
  }

  override get ownerSymbol(): RustOutputSymbol | undefined {
    return super.ownerSymbol as RustOutputSymbol | undefined;
  }
}

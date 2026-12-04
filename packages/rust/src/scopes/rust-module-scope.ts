import {
  createSymbol,
  shallowReactive,
  watch,
  type OutputScopeOptions,
  type OutputSpace,
} from "@alloy-js/core";

import {
  RustOutputSymbol,
  type RustSymbolKind,
} from "../symbols/rust-output-symbol.js";
import type {
  RustChildModuleDeclaration,
  RustCrateScope,
} from "./rust-crate-scope.js";
import { RustScopeBase } from "./rust-scope.js";

/**
 * Metadata for a child module declared within a {@link RustModuleScope}.
 */
export type RustModuleDeclaration = RustChildModuleDeclaration;

/**
 * Pair linking a local `use`-import alias symbol in a module scope to the
 * original target symbol it imports.
 */
export interface RustImportedSymbol {
  /**
   * Local alias symbol registered in this module's declaration space. Its
   * `name` reflects any conflict-resolution alias (e.g., `Config_2`).
   */
  local: RustOutputSymbol;

  /**
   * The original target symbol declared in the imported module.
   */
  target: RustOutputSymbol;
}

interface UseImportEntry {
  record: RustImportedSymbol;
  path: string;
  refCount: number;
  stopWatch: () => void;
}

const TYPE_NAMESPACE_KINDS = new Set<RustSymbolKind>([
  "struct",
  "enum",
  "trait",
  "type-alias",
  "module",
]);

function isTypeNamespaceSymbol(symbol: RustOutputSymbol): boolean {
  if (TYPE_NAMESPACE_KINDS.has(symbol.symbolKind)) {
    return true;
  }
  return symbol.spaces.some((space) => space.key === "types");
}

/**
 * Options for constructing a {@link RustModuleScope}.
 */
export interface RustModuleScopeOptions extends OutputScopeOptions {
  /**
   * Explicit Rust module path segments contributed by this scope (e.g.,
   * `["models"]` for `models.rs` or `[]` for `lib.rs`). When omitted, segments
   * are derived from the scope `name`.
   */
  moduleSegments?: readonly string[];
}

/**
 * Scope representing a Rust module (either a `ModuleDirectory` or a `SourceFile`).
 *
 * Manages the module's `types` and `values` declaration spaces, child `mod`
 * declarations, and `use` imports with local alias tracking for conflict
 * resolution.
 */
export class RustModuleScope extends RustScopeBase {
  public static readonly declarationSpaces: readonly string[] = [
    "types",
    "values",
  ];

  #moduleSegments: readonly string[] | undefined;
  #imports = shallowReactive<Map<string, Set<RustImportedSymbol>>>(new Map());
  #importedSymbols = shallowReactive<Map<RustOutputSymbol, RustOutputSymbol>>(
    new Map(),
  );
  #importEntries = new Map<RustOutputSymbol, UseImportEntry>();
  #childModules = shallowReactive<Map<string, RustModuleDeclaration>>(
    new Map(),
  );

  constructor(
    name: string,
    parent: RustCrateScope | RustModuleScope | undefined,
    options?: RustModuleScopeOptions,
  ) {
    const { moduleSegments, ...scopeOptions } = options ?? {};
    super(name, parent, scopeOptions);
    this.#moduleSegments = moduleSegments ? [...moduleSegments] : undefined;
  }

  /**
   * Explicit module path segments for this scope, if supplied at construction.
   */
  get moduleSegments(): readonly string[] | undefined {
    return this.#moduleSegments;
  }

  override get parent(): RustCrateScope | RustModuleScope | undefined {
    return super.parent as RustCrateScope | RustModuleScope | undefined;
  }

  override set parent(value: RustCrateScope | RustModuleScope | undefined) {
    super.parent = value;
  }

  override get enclosingModule(): RustModuleScope {
    return this;
  }

  /**
   * Reactive map from Rust module path (e.g., `"crate::models"`) to the set of
   * imported symbol records from that path.
   */
  get imports(): Map<string, Set<RustImportedSymbol>> {
    return this.#imports;
  }

  /**
   * Reactive map from imported target symbol to its local alias symbol in this
   * module scope.
   */
  get importedSymbols(): Map<RustOutputSymbol, RustOutputSymbol> {
    return this.#importedSymbols;
  }

  /**
   * Register a `use` import for `targetSymbol` from `path` in this module scope.
   *
   * Creates a local alias symbol in the matching declaration space (`types` or
   * `values`) so name conflict resolution can automatically alias collisions
   * (`use path::Sym as Sym_2;`). Subsequent calls for the same target symbol
   * reuse the existing local symbol and increment its reference count.
   */
  addUse(path: string, targetSymbol: RustOutputSymbol): RustOutputSymbol {
    const existing = this.#importEntries.get(targetSymbol);
    if (existing) {
      existing.refCount++;
      return existing.record.local;
    }

    const targetSpace = isTypeNamespaceSymbol(targetSymbol)
      ? this.types
      : this.values;

    const localSymbol = createSymbol(
      RustOutputSymbol,
      targetSymbol.name,
      targetSpace,
      {
        binder: this.binder,
        aliasTarget: targetSymbol,
        isLocalImport: true,
        ignoreNamePolicy: true,
        symbolKind: targetSymbol.symbolKind,
      },
    );

    const stopWatch = watch(
      () => targetSymbol.name,
      (newName) => {
        localSymbol.name = newName;
      },
    );

    let symbolsForPath = this.#imports.get(path);
    if (!symbolsForPath) {
      symbolsForPath = shallowReactive(new Set<RustImportedSymbol>());
      this.#imports.set(path, symbolsForPath);
    }

    const record: RustImportedSymbol = {
      local: localSymbol,
      target: targetSymbol,
    };
    symbolsForPath.add(record);
    this.#importedSymbols.set(targetSymbol, localSymbol);
    this.#importEntries.set(targetSymbol, {
      record,
      path,
      refCount: 1,
      stopWatch,
    });

    return localSymbol;
  }

  /**
   * Decrement the reference count for a `use` import previously registered via
   * {@link RustModuleScope.addUse | addUse}. When the last live reference is
   * cleaned up, the local alias symbol is deleted so surviving symbols can
   * reclaim their unaliased names.
   */
  removeUse(targetSymbol: RustOutputSymbol): void {
    const entry = this.#importEntries.get(targetSymbol);
    if (!entry) {
      return;
    }

    if (entry.refCount > 1) {
      entry.refCount--;
      return;
    }

    entry.stopWatch();
    entry.record.local.delete();
    this.#importedSymbols.delete(targetSymbol);
    this.#importEntries.delete(targetSymbol);

    const symbolsForPath = this.#imports.get(entry.path);
    if (symbolsForPath) {
      symbolsForPath.delete(entry.record);
      if (symbolsForPath.size === 0) {
        this.#imports.delete(entry.path);
      }
    }
  }

  /**
   * Child modules registered under this module scope.
   */
  get childModules(): Map<string, RustModuleDeclaration> {
    return this.#childModules;
  }

  /**
   * Register a child module declaration if not already present.
   */
  addChildModule(declaration: RustModuleDeclaration): RustModuleDeclaration {
    const existing = this.#childModules.get(declaration.name);
    if (existing) {
      return existing;
    }

    this.#childModules.set(declaration.name, declaration);
    return declaration;
  }

  /**
   * Type namespace (`struct`, `enum`, `trait`, `type`, `mod`).
   */
  get types(): OutputSpace {
    return this.spaceFor("types")!;
  }

  /**
   * Value namespace (`fn`, `const`, `static`).
   */
  get values(): OutputSpace {
    return this.spaceFor("values")!;
  }
}

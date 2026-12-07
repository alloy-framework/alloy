import type { OutputSymbol } from "@alloy-js/core";

import type { RustOutputSymbol } from "./symbols/rust-output-symbol.js";

/**
 * Internal metadata key marking a local `use`-import alias symbol created by
 * {@link RustModuleScope.addUse}.
 *
 * @internal
 */
export const RUST_USE_IMPORT_METADATA = "rustUseImport";

function isUseImportedSymbol(symbol: RustOutputSymbol): boolean {
  return (
    symbol.metadata[RUST_USE_IMPORT_METADATA] === true || symbol.isLocalImport
  );
}

function hasConflictInOtherSpaces(
  symbol: OutputSymbol,
  currentCohort: readonly OutputSymbol[],
): boolean {
  if (symbol.spaces.length <= 1) {
    return false;
  }

  const cohortSet = new Set(currentCohort);
  for (const space of symbol.spaces) {
    for (const other of space) {
      if (
        other !== symbol &&
        !other.ignoreNameConflict &&
        other.canonicalName === symbol.canonicalName &&
        !cohortSet.has(other)
      ) {
        return true;
      }
    }
  }

  return false;
}

/**
 * Name conflict resolver for Rust scopes.
 *
 * Resolution precedence:
 * 1. Child module declarations (`symbolKind === "module"`) keep their plain
 *    filesystem-backed name so emitted `mod` declarations stay consistent with
 *    file paths.
 * 2. Local declarations take precedence over `use`-imported symbols. Colliding
 *    locals receive `_2`, `_3`, etc.
 * 3. `use`-imported symbols colliding with a module or local declaration
 *    receive alias suffixes (`_2`, `_3`, …), producing `use path::Sym as Sym_2;`.
 * 4. When only `use`-imported symbols collide with each other, the first keeps
 *    the plain name and subsequent imports receive alias suffixes.
 * 5. When a collision is resolved (e.g., a conflicting symbol is deleted), the
 *    surviving symbol's `deconflictedName` is cleared so it reclaims its plain
 *    name (unless it still conflicts in another namespace, such as a unit/tuple
 *    struct occupying both `types` and `values`).
 */
export function rustNameConflictResolver(
  name: string,
  symbols: OutputSymbol[],
): void {
  if (symbols.length === 0) {
    return;
  }

  const rustSymbols = symbols as RustOutputSymbol[];
  const moduleSymbols: RustOutputSymbol[] = [];
  const localSymbols: RustOutputSymbol[] = [];
  const importedSymbols: RustOutputSymbol[] = [];

  for (const symbol of rustSymbols) {
    if (isUseImportedSymbol(symbol)) {
      importedSymbols.push(symbol);
    } else if (symbol.symbolKind === "module") {
      moduleSymbols.push(symbol);
    } else {
      localSymbols.push(symbol);
    }
  }

  // Strip raw-identifier prefix before appending a numeric suffix so `r#type`
  // becomes `type_2` instead of `r#type_2`.
  const baseName = name.startsWith("r#") ? name.slice(2) : name;
  let nameCount = 2;

  const prioritizedLocals = [...moduleSymbols, ...localSymbols];

  if (prioritizedLocals.length >= 1) {
    if (!hasConflictInOtherSpaces(prioritizedLocals[0], symbols)) {
      prioritizedLocals[0].deconflictedName = undefined;
    }
    for (const symbol of prioritizedLocals.slice(1)) {
      symbol.deconflictedName = `${baseName}_${nameCount++}`;
    }
    for (const symbol of importedSymbols) {
      symbol.deconflictedName = `${baseName}_${nameCount++}`;
    }
    return;
  }

  if (importedSymbols.length >= 1) {
    if (!hasConflictInOtherSpaces(importedSymbols[0], symbols)) {
      importedSymbols[0].deconflictedName = undefined;
    }
    for (const symbol of importedSymbols.slice(1)) {
      symbol.deconflictedName = `${baseName}_${nameCount++}`;
    }
  }
}

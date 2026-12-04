import type { OutputSymbol } from "@alloy-js/core";

import type { RustOutputSymbol } from "./symbols/rust-output-symbol.js";

function isUseImportedSymbol(symbol: RustOutputSymbol): boolean {
  return (
    symbol.isLocalImport ||
    symbol.isAlias ||
    symbol.metadata.rustImportedSymbol === true ||
    symbol.metadata.isRustUseImport === true
  );
}

/**
 * Name conflict resolver for Rust scopes.
 *
 * Local declarations take precedence over `use`-imported symbols:
 * - When local declarations collide with each other, the first keeps the plain
 *   name and subsequent locals receive `_2`, `_3`, etc.
 * - When `use`-imported symbols collide with a local declaration, all colliding
 *   imports receive alias suffixes (`_2`, `_3`, …), producing `use path::Sym as Sym_2;`.
 * - When only `use`-imported symbols collide with each other, the first keeps
 *   the plain name and subsequent imports receive alias suffixes.
 * - When a collision is resolved (e.g., a conflicting symbol is deleted), the
 *   surviving symbol's `deconflictedName` is cleared so it reclaims its plain name.
 */
export function rustNameConflictResolver(
  name: string,
  symbols: OutputSymbol[],
): void {
  if (symbols.length === 0) {
    return;
  }

  const rustSymbols = symbols as RustOutputSymbol[];
  const localSymbols: RustOutputSymbol[] = [];
  const importedSymbols: RustOutputSymbol[] = [];

  for (const symbol of rustSymbols) {
    if (isUseImportedSymbol(symbol)) {
      importedSymbols.push(symbol);
    } else {
      localSymbols.push(symbol);
    }
  }

  // Strip raw-identifier prefix before appending a numeric suffix so `r#type`
  // becomes `type_2` instead of invalid/awkward `r#type_2`.
  const baseName = name.startsWith("r#") ? name.slice(2) : name;
  let nameCount = 2;

  if (localSymbols.length >= 1) {
    localSymbols[0].deconflictedName = undefined;
    for (const symbol of localSymbols.slice(1)) {
      symbol.deconflictedName = `${baseName}_${nameCount++}`;
    }
    for (const symbol of importedSymbols) {
      symbol.deconflictedName = `${baseName}_${nameCount++}`;
    }
    return;
  }

  if (importedSymbols.length >= 1) {
    importedSymbols[0].deconflictedName = undefined;
    for (const symbol of importedSymbols.slice(1)) {
      symbol.deconflictedName = `${baseName}_${nameCount++}`;
    }
  }
}

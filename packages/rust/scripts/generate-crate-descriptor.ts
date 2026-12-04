/**
 * Generic crate descriptor generator for `@alloy-js/rust`.
 *
 * Takes any rustdoc JSON and generates a per-module directory of TypeScript
 * files with hierarchical crate descriptors compatible with `createCrate()`.
 * Extracts inherent methods, inherent associated constants, enum variants,
 * trait methods/associated types/associated constants, crate-root macros, and
 * canonical re-export deduplication.
 *
 * Usage:
 *   npx tsx scripts/generate-crate-descriptor.ts <rustdoc.json> [options]
 *
 * Options:
 *   --builtin                Mark as builtin (no Cargo.toml dependency)
 *   --include-unstable       Include nightly/unstable items (filtered out by default)
 *   --prelude                Generate prelude-data.ts with edition-aware PRELUDE_TYPES
 *   --prelude-source PATH    Core rustdoc JSON for resolving edition prelude globs
 *   --merge-from PATH        Merge another crate's symbols (repeatable)
 *   --out PATH               Output directory (default: src/builtins/<crate>/)
 *   --import-from SPECIFIER  Module specifier for `createCrate` types/function
 *                            (default: "../../create-crate.js", or "@alloy-js/rust" with --out)
 *   --skip MOD1,MOD2         Comma-separated module paths to skip
 *
 * Examples:
 *   # Standard library crates
 *   npx tsx scripts/generate-crate-descriptor.ts core.json --builtin
 *   npx tsx scripts/generate-crate-descriptor.ts alloc.json --builtin
 *   npx tsx scripts/generate-crate-descriptor.ts std.json --builtin \
 *     --prelude --prelude-source core.json \
 *     --merge-from core.json --merge-from alloc.json
 *
 *   # Third-party crates
 *   npx tsx scripts/generate-crate-descriptor.ts target/doc/serde.json --out ./src/serde
 */

import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";

import { escapeRustIdentifier } from "../src/name-policy.js";

// ---------------------------------------------------------------------------
// CLI argument parsing
// ---------------------------------------------------------------------------

interface CliArgs {
  jsonPath: string;
  builtin: boolean;
  includeUnstable: boolean;
  prelude: boolean;
  preludeSource: string | null;
  mergeFrom: string[];
  outPath: string | null;
  importFrom: string | null;
  skipModules: Set<string>;
}

function parseArgs(): CliArgs {
  const args = process.argv.slice(2);
  if (args.length === 0 || args[0] === "--help") {
    console.error(
      "Usage: npx tsx generate-crate-descriptor.ts <rustdoc.json> [--builtin] [--include-unstable] [--prelude] [--prelude-source <path>] [--merge-from <path>] [--out <dir>] [--import-from <specifier>] [--skip <mods>]",
    );
    process.exit(args[0] === "--help" ? 0 : 1);
  }

  const result: CliArgs = {
    jsonPath: "",
    builtin: false,
    includeUnstable: false,
    prelude: false,
    preludeSource: null,
    mergeFrom: [],
    outPath: null,
    importFrom: null,
    skipModules: new Set(),
  };

  let i = 0;
  while (i < args.length) {
    const arg = args[i];
    if (arg === "--builtin") {
      result.builtin = true;
    } else if (arg === "--include-unstable") {
      result.includeUnstable = true;
    } else if (arg === "--prelude") {
      result.prelude = true;
    } else if (arg === "--merge-from" && i + 1 < args.length) {
      result.mergeFrom.push(args[++i]);
    } else if (arg === "--prelude-source" && i + 1 < args.length) {
      result.preludeSource = args[++i];
    } else if (arg === "--out" && i + 1 < args.length) {
      result.outPath = args[++i];
    } else if (arg === "--import-from" && i + 1 < args.length) {
      result.importFrom = args[++i];
    } else if (arg === "--skip" && i + 1 < args.length) {
      for (const mod of args[++i].split(",")) {
        result.skipModules.add(mod.trim());
      }
    } else if (!arg.startsWith("--")) {
      result.jsonPath = arg;
    } else {
      console.error(`Unknown option: ${arg}`);
      process.exit(1);
    }
    i++;
  }

  if (!result.jsonPath) {
    console.error("Error: rustdoc JSON path is required");
    process.exit(1);
  }

  return result;
}

// ---------------------------------------------------------------------------
// Default skip list for standard library crates (platform, nightly, internals)
// ---------------------------------------------------------------------------

const DEFAULT_STD_SKIP = new Set([
  "os",
  "simd",
  "arch",
  "autodiff",
  "bstr",
  "prelude",
  "f16",
  "f128",
  "intrinsics",
  "field",
  "hint",
  "unsafe_binder",
  "from",
  "async_iter",
  "primitive",
  "index", // nightly re-export, collides with index.ts
  "ub_checks",
  "contracts",
  "panicking",
  "profiling",
  "pat",
  "random",
  "range",
  "mem::type_info",
  "str::pattern",
  "sync::nonpoison",
  "sync::oneshot",
  "sync::mpmc",
  "sync::poison",
  "ffi::va_list",
  "f32::math",
  "f64::math",
]);

const DEFAULT_CORE_ONLY_SKIP = new Set(["io"]);

// ---------------------------------------------------------------------------
// Accepted item kinds for the crate descriptor
// ---------------------------------------------------------------------------

const ACCEPTED_KINDS = new Set([
  "struct",
  "enum",
  "trait",
  "function",
  "type_alias",
  "constant",
  "macro",
]);

// ---------------------------------------------------------------------------
// Rustdoc JSON types
// ---------------------------------------------------------------------------

interface RustdocJson {
  format_version: number;
  root: string;
  crate_version: string | null;
  index: Record<string, RustdocItem>;
  paths: Record<string, { crate_id: number; path: string[]; kind: string }>;
  external_crates: Record<string, { name: string }>;
}

interface RustdocItem {
  id: number;
  crate_id: number;
  name: string | null;
  visibility: string;
  docs: string | null;
  attrs: Array<string | Record<string, unknown>>;
  inner: Record<string, unknown>;
}

// ---------------------------------------------------------------------------
// Stability extraction
// ---------------------------------------------------------------------------

const ITEM_STABLE_RE =
  /(?<!Const)Stable\s*\{\s*since:\s*Version\(RustcVersion\s*\{\s*major:\s*(\d+),\s*minor:\s*(\d+),\s*patch:\s*(\d+)\s*\}\)/;
const ATTR_STABLE_RE = /#\[stable\([^)]*since\s*=\s*"(\d+\.\d+\.\d+)"[^)]*\)\]/;
const CONST_STABILITY_RE =
  /ConstStability|rustc_const_unstable|rustc_const_stable/;
const ITEM_UNSTABLE_RE = /(?<!Const)Unstable\b|#\[unstable\(/;

/**
 * Extract item-level stability version from rustdoc attributes, ignoring
 * `ConstStability` / `#[rustc_const_unstable]` attributes so stable items
 * with unstable const-eval (e.g. `dbg!`, `panic!`, `unreachable!`) are not
 * misclassified as unstable.
 */
function extractStability(item: RustdocItem): string | undefined {
  if (!item.attrs || item.attrs.length === 0) return undefined;

  let sawItemUnstable = false;
  for (const attr of item.attrs) {
    if (typeof attr === "object" && attr !== null) {
      if ("const_stability" in attr) {
        continue;
      }
      if ("stable" in attr && typeof attr.stable === "object" && attr.stable) {
        const since = (attr.stable as { since?: string }).since;
        if (typeof since === "string" && /^\d+\.\d+\.\d+$/.test(since)) {
          return since;
        }
      }
      if ("unstable" in attr) {
        sawItemUnstable = true;
        continue;
      }
    }

    const text =
      typeof attr === "string"
        ? attr
        : typeof attr?.other === "string"
          ? attr.other
          : "";
    if (!text || CONST_STABILITY_RE.test(text)) {
      continue;
    }

    const structMatch = ITEM_STABLE_RE.exec(text);
    if (structMatch) {
      return `${structMatch[1]}.${structMatch[2]}.${structMatch[3]}`;
    }

    const attrMatch = ATTR_STABLE_RE.exec(text);
    if (attrMatch) {
      return attrMatch[1];
    }

    if (ITEM_UNSTABLE_RE.test(text)) {
      sawItemUnstable = true;
    }
  }

  return sawItemUnstable ? "unstable" : undefined;
}

// ---------------------------------------------------------------------------
// Kind mapping
// ---------------------------------------------------------------------------

function mapKind(rustdocKind: string): string {
  switch (rustdocKind) {
    case "struct":
      return "struct";
    case "enum":
      return "enum";
    case "trait":
      return "trait";
    case "function":
      return "function";
    case "type_alias":
      return "type-alias";
    case "constant":
    case "assoc_const":
      return "const";
    case "assoc_type":
      return "associated-type";
    case "variant":
      return "variant";
    case "macro":
      return "macro";
    default:
      return "struct";
  }
}

// ---------------------------------------------------------------------------
// Core generation logic
// ---------------------------------------------------------------------------

interface MemberEntry {
  name: string;
  kind: string;
  associated?: boolean;
  since?: string;
}

interface SymbolEntry {
  name: string;
  kind: string;
  since?: string;
  members?: MemberEntry[];
  /** Rustdoc item ID or canonical key used for member extraction & re-export deduplication */
  itemId?: string;
  canonicalKey?: string;
  /** Set when this entry is deduplicated as a re-export of another module's canonical symbol */
  reexportFrom?: string[];
  reexportName?: string;
}

interface GeneratorState {
  data: RustdocJson;
  modules: Map<string, SymbolEntry[]>;
  skipModules: Set<string>;
  includeUnstable: boolean;
  /**
   * For standard library builtin crates (`std`/`core`/`alloc`), require a
   * concrete stable `since` version unless `--include-unstable` is set so
   * nightly items whose defining item lacks a `#[stable]` attribute are
   * excluded.
   */
  requireStableSince: boolean;
  /**
   * Defining items loaded from `--merge-from` crates, indexed by canonical key
   * (e.g. `struct:core::marker::PhantomData`) so external re-exports resolve
   * their defining item's stability and members without blindly importing
   * non-exported items from dependency crates.
   */
  externalCanonicalIndex: Map<string, SymbolEntry>;
}

function createGeneratorState(
  data: RustdocJson,
  skipModules: Set<string>,
  includeUnstable: boolean,
  requireStableSince: boolean,
  externalCanonicalIndex: Map<string, SymbolEntry> = new Map(),
): GeneratorState {
  return {
    data,
    modules: new Map(),
    skipModules,
    includeUnstable,
    requireStableSince,
    externalCanonicalIndex,
  };
}

function isStableEnough(
  state: GeneratorState,
  since: string | undefined,
): boolean {
  if (state.includeUnstable) {
    return true;
  }
  if (since === "unstable") {
    return false;
  }
  if (state.requireStableSince && !since) {
    return false;
  }
  return true;
}

function addSymbol(
  state: GeneratorState,
  modulePath: string,
  name: string,
  kind: string,
  since?: string,
  itemId?: string,
  canonicalKey?: string,
  members?: MemberEntry[],
) {
  const externalDef = canonicalKey
    ? state.externalCanonicalIndex.get(canonicalKey)
    : undefined;
  const resolvedSince = since ?? externalDef?.since;
  if (!isStableEnough(state, resolvedSince)) {
    return;
  }

  let syms = state.modules.get(modulePath);
  if (!syms) {
    syms = [];
    state.modules.set(modulePath, syms);
  }
  const existing = syms.find((s) => s.name === name);
  if (!existing) {
    syms.push({
      name,
      kind,
      since: resolvedSince,
      itemId,
      canonicalKey,
      members: members ?? externalDef?.members,
    });
  } else if (!existing.members && (members ?? externalDef?.members)) {
    existing.members = members ?? externalDef?.members;
  }
}

function isSkipped(state: GeneratorState, path: string): boolean {
  if (!path) return false;
  if (state.skipModules.has(path)) return true;
  const parts = path.split("::");
  let prefix = "";
  for (const part of parts) {
    prefix = prefix ? `${prefix}::${part}` : part;
    if (state.skipModules.has(prefix)) {
      return true;
    }
  }
  return false;
}

function getItemKind(item: RustdocItem): string | null {
  if (!item.inner) return null;
  const keys = Object.keys(item.inner);
  return keys.length > 0 ? keys[0] : null;
}

function getCanonicalKey(
  data: RustdocJson,
  itemId: string,
): string | undefined {
  const pathInfo = data.paths[itemId];
  if (pathInfo) {
    return `${pathInfo.kind}:${pathInfo.path.join("::")}`;
  }
  return undefined;
}

function walkModule(
  state: GeneratorState,
  moduleItem: RustdocItem,
  modulePath: string,
) {
  if (isSkipped(state, modulePath)) return;

  const modStability = extractStability(moduleItem);
  if (!state.includeUnstable && modStability === "unstable") {
    return;
  }

  const inner = moduleItem.inner?.module as { items: string[] } | undefined;
  if (!inner) return;

  for (const childId of inner.items || []) {
    const child = state.data.index[childId];
    if (!child || child.visibility !== "public") continue;

    const kind = getItemKind(child);
    if (!kind || !child.name) {
      if (kind === "use") handleUseItem(state, child, modulePath);
      continue;
    }

    if (kind === "module") {
      const childPath = modulePath
        ? `${modulePath}::${child.name}`
        : child.name;
      walkModule(state, child, childPath);
    } else if (kind === "use") {
      handleUseItem(state, child, modulePath);
    } else if (ACCEPTED_KINDS.has(kind)) {
      const since = extractStability(child);
      addSymbol(
        state,
        modulePath,
        child.name,
        mapKind(kind),
        since,
        String(childId),
        getCanonicalKey(state.data, String(childId)),
      );
    }
  }
}

function handleUseItem(
  state: GeneratorState,
  item: RustdocItem,
  modulePath: string,
) {
  const useInner = item.inner?.use as
    | { source: string; name: string | null; id: string; is_glob: boolean }
    | undefined;
  if (!useInner || useInner.is_glob) return;

  const useStability = extractStability(item);
  if (!state.includeUnstable && useStability === "unstable") {
    return;
  }

  const name = useInner.name || item.name;
  if (!name) return;

  let kind: string | null = null;
  const target = state.data.index[useInner.id];
  if (target) kind = getItemKind(target);

  if (!kind) {
    const pathInfo = state.data.paths[useInner.id];
    if (
      pathInfo &&
      (pathInfo.kind === "module" || ACCEPTED_KINDS.has(pathInfo.kind))
    ) {
      kind = pathInfo.kind;
    }
  }

  if (kind && (kind === "module" || ACCEPTED_KINDS.has(kind))) {
    if (kind === "module") {
      const childPath = modulePath ? `${modulePath}::${name}` : name;
      if (target) {
        walkModule(state, target, childPath);
      } else {
        walkExternalModule(state, useInner.id, childPath);
      }
    } else {
      const targetSince = target ? extractStability(target) : undefined;
      if (!state.includeUnstable && targetSince === "unstable") {
        return;
      }
      const canonicalKey = getCanonicalKey(state.data, String(useInner.id));
      const externalDef = canonicalKey
        ? state.externalCanonicalIndex.get(canonicalKey)
        : undefined;
      if (!state.includeUnstable && externalDef?.since === "unstable") {
        return;
      }
      const since = targetSince ?? externalDef?.since ?? useStability;
      addSymbol(
        state,
        modulePath,
        name,
        mapKind(kind),
        since,
        String(useInner.id),
        canonicalKey,
        externalDef?.members,
      );
    }
  }
}

function walkExternalModule(
  state: GeneratorState,
  modulePathId: string,
  targetModulePath: string,
) {
  if (isSkipped(state, targetModulePath)) return;

  const modulePath = state.data.paths[modulePathId];
  if (!modulePath) return;

  const modSuffix = modulePath.path.slice(1).join("::");
  if (!modSuffix) return;

  const prefixes = new Set<string>();
  prefixes.add(modulePath.path.join("::"));
  for (const [, crate] of Object.entries(state.data.external_crates)) {
    prefixes.add(`${crate.name}::${modSuffix}`);
  }
  const root = state.data.index[state.data.root];
  if (root?.name) prefixes.add(`${root.name}::${modSuffix}`);

  for (const [id, pathInfo] of Object.entries(state.data.paths)) {
    if (pathInfo.kind === "module" || pathInfo.kind === "primitive") continue;
    if (!ACCEPTED_KINDS.has(pathInfo.kind)) continue;

    const fullPath = pathInfo.path.join("::");
    for (const prefix of prefixes) {
      if (!fullPath.startsWith(prefix + "::")) continue;
      const remainder = fullPath.substring(prefix.length + 2);
      if (remainder.includes("::")) continue;
      addSymbol(
        state,
        targetModulePath,
        remainder,
        mapKind(pathInfo.kind),
        undefined,
        undefined,
        getCanonicalKey(state.data, id),
      );
      break;
    }
  }
}

// ---------------------------------------------------------------------------
// Member extraction: inherent methods/consts, enum variants, and trait items
// ---------------------------------------------------------------------------

const MEMBER_KINDS = new Set(["struct", "enum", "trait", "type-alias"]);

function extractMembersForItem(
  genState: GeneratorState,
  kind: string,
  item: RustdocItem,
  visited = new Set<number>(),
): MemberEntry[] {
  if (visited.has(item.id)) return [];
  visited.add(item.id);

  // For type aliases (e.g., `std::panic::PanicInfo` aliasing `PanicHookInfo`),
  // inherit members from the aliased target type rather than unrelated
  // same-named types in merged dependency crates.
  if (kind === "type-alias") {
    const aliasInner = item.inner?.type_alias as
      | { type?: { resolved_path?: { id?: number | string } } }
      | undefined;
    const targetId = aliasInner?.type?.resolved_path?.id;
    if (targetId === undefined) return [];
    const targetIdStr = String(targetId);
    const localTarget = genState.data.index[targetIdStr];
    if (localTarget) {
      const targetKind = getItemKind(localTarget);
      if (targetKind && MEMBER_KINDS.has(mapKind(targetKind))) {
        return extractMembersForItem(
          genState,
          mapKind(targetKind),
          localTarget,
          visited,
        );
      }
    }
    const targetCanonical = getCanonicalKey(genState.data, targetIdStr);
    const externalTarget = targetCanonical
      ? genState.externalCanonicalIndex.get(targetCanonical)
      : undefined;
    return externalTarget?.members ? [...externalTarget.members] : [];
  }

  const members: MemberEntry[] = [];
  const addMember = (entry: MemberEntry, inheritStability = false) => {
    if (!genState.includeUnstable) {
      if (entry.since === "unstable") return;
      if (genState.requireStableSince && !inheritStability && !entry.since) {
        return;
      }
    }
    if (!members.some((m) => m.name === entry.name)) {
      members.push(entry);
    }
  };

  // 1. Enum variants
  if (kind === "enum") {
    const enumInner = item.inner?.enum as
      | { variants?: string[]; impls?: string[] }
      | undefined;
    for (const variantId of enumInner?.variants ?? []) {
      const variant = genState.data.index[variantId];
      if (!variant || !variant.name) continue;
      addMember(
        {
          name: variant.name,
          kind: "variant",
          since: extractStability(variant),
        },
        true,
      );
    }
  }

  // 2. Trait items (methods, associated types, associated constants)
  if (kind === "trait") {
    const traitInner = item.inner?.trait as
      | { items?: string[]; impls?: string[] }
      | undefined;
    for (const traitItemId of traitInner?.items ?? []) {
      const traitItem = genState.data.index[traitItemId];
      if (!traitItem || !traitItem.name) continue;
      const itemKind = getItemKind(traitItem);
      const since = extractStability(traitItem);

      if (itemKind === "function") {
        const sig = (
          traitItem.inner?.function as {
            sig?: { inputs?: [string, unknown][] };
          }
        )?.sig;
        const hasSelfReceiver = sig?.inputs?.some(([name]) => name === "self");
        addMember({
          name: traitItem.name,
          kind: "function",
          associated: hasSelfReceiver ? undefined : true,
          since,
        });
      } else if (itemKind === "assoc_type") {
        addMember({
          name: traitItem.name,
          kind: "associated-type",
          since,
        });
      } else if (itemKind === "assoc_const" || itemKind === "constant") {
        addMember({
          name: traitItem.name,
          kind: "const",
          since,
        });
      }
    }
  }

  // 3. Inherent impl items (methods and associated constants)
  const inner = item.inner?.[kind] as { impls?: string[] } | undefined;

  for (const implId of inner?.impls ?? []) {
    const impl = genState.data.index[implId];
    if (!impl?.inner?.impl) continue;
    const implInner = impl.inner.impl as {
      trait?: unknown;
      items?: string[];
    };

    // Only inherent impls (skip trait impls)
    if (implInner.trait) continue;

    for (const methodId of implInner.items ?? []) {
      const method = genState.data.index[methodId];
      if (!method || method.visibility !== "public" || !method.name) {
        continue;
      }

      const methodKind = getItemKind(method);
      const since = extractStability(method);

      if (methodKind === "function") {
        const sig = (
          method.inner?.function as {
            sig?: { inputs?: [string, unknown][] };
          }
        )?.sig;
        const hasSelfReceiver = sig?.inputs?.some(([name]) => name === "self");

        addMember({
          name: method.name,
          kind: "function",
          associated: hasSelfReceiver ? undefined : true,
          since,
        });
      } else if (methodKind === "assoc_const" || methodKind === "constant") {
        addMember({
          name: method.name,
          kind: "const",
          since,
        });
      }
    }
  }

  members.sort((a, b) => a.name.localeCompare(b.name));
  return members;
}

function extractMembers(genState: GeneratorState) {
  let totalMembers = 0;

  for (const [, symbols] of genState.modules) {
    for (const sym of symbols) {
      if (sym.members && sym.members.length > 0) continue;
      if (!sym.itemId || !MEMBER_KINDS.has(sym.kind)) continue;

      const item = genState.data.index[sym.itemId];
      if (!item) continue;

      const members = extractMembersForItem(genState, sym.kind, item);
      if (members.length > 0) {
        sym.members = members;
        totalMembers += members.length;
      }
    }
  }

  console.log(`Extracted ${totalMembers} members`);
}

// ---------------------------------------------------------------------------
// Re-export deduplication
// ---------------------------------------------------------------------------

function deduplicateReexports(genState: GeneratorState) {
  // Choose the shallowest module path as canonical for each `canonicalKey`,
  // and mark deeper occurrences as `{ kind: "reexport", from: [...] }`.
  const occurrences = new Map<
    string,
    Array<{ modulePath: string; entry: SymbolEntry }>
  >();

  for (const [modulePath, symbols] of genState.modules) {
    for (const entry of symbols) {
      if (!entry.canonicalKey || entry.kind === "macro") continue;
      let list = occurrences.get(entry.canonicalKey);
      if (!list) {
        list = [];
        occurrences.set(entry.canonicalKey, list);
      }
      list.push({ modulePath, entry });
    }
  }

  let deduped = 0;
  for (const [, list] of occurrences) {
    if (list.length < 2) continue;

    list.sort((a, b) => {
      const depthA = a.modulePath === "" ? 0 : a.modulePath.split("::").length;
      const depthB = b.modulePath === "" ? 0 : b.modulePath.split("::").length;
      if (depthA !== depthB) return depthA - depthB;
      return a.modulePath.localeCompare(b.modulePath);
    });

    const canonical = list[0];
    // Transfer members from any occurrence if canonical lacked them
    if (!canonical.entry.members) {
      const withMembers = list.find((o) => o.entry.members);
      if (withMembers) {
        canonical.entry.members = withMembers.entry.members;
      }
    }

    const fromPath =
      canonical.modulePath === "" ? [] : canonical.modulePath.split("::");

    for (let i = 1; i < list.length; i++) {
      const dup = list[i];
      dup.entry.reexportFrom = fromPath;
      if (dup.entry.name !== canonical.entry.name) {
        dup.entry.reexportName = canonical.entry.name;
      }
      dup.entry.members = undefined;
      deduped++;
    }
  }

  if (deduped > 0) {
    console.log(`Deduplicated ${deduped} re-exported symbols`);
  }
}

// ---------------------------------------------------------------------------
// Prelude extraction (generates prelude-data.ts only)
// ---------------------------------------------------------------------------

interface PreludeSet {
  edition: string;
  types: Set<string>;
}

const PRELUDE_USE_SUPPRESS_KINDS = new Set([
  "struct",
  "enum",
  "trait",
  "variant",
  "type_alias",
  "function",
]);

const PRIMITIVES: readonly string[] = [
  "bool",
  "char",
  "f32",
  "f64",
  "i128",
  "i16",
  "i32",
  "i64",
  "i8",
  "isize",
  "str",
  "u128",
  "u16",
  "u32",
  "u64",
  "u8",
  "usize",
];

function findChildModule(
  data: RustdocJson,
  parentItem: RustdocItem,
  name: string,
): RustdocItem | null {
  const items =
    (parentItem.inner?.module as { items: string[] } | undefined)?.items || [];
  for (const id of items) {
    const item = data.index[id];
    if (item && item.name === name) return item;
  }
  return null;
}

function extractPreludeTypes(
  data: RustdocJson,
  moduleItem: RustdocItem,
): Set<string> {
  const types = new Set<string>();
  const items =
    (moduleItem.inner?.module as { items: string[] } | undefined)?.items || [];

  for (const childId of items) {
    const child = data.index[childId];
    if (!child || child.visibility !== "public") continue;
    if (getItemKind(child) !== "use") continue;

    const useInner = child.inner?.use as
      | { name: string | null; id: string; is_glob: boolean }
      | undefined;
    if (!useInner || useInner.is_glob) continue;

    const name = useInner.name || child.name;
    if (!name) continue;

    let targetKind: string | null = null;
    const target = data.index[useInner.id];
    if (target) targetKind = getItemKind(target);
    if (!targetKind) {
      const pathInfo = data.paths[useInner.id];
      if (pathInfo) targetKind = pathInfo.kind;
    }

    if (targetKind && PRELUDE_USE_SUPPRESS_KINDS.has(targetKind)) {
      types.add(name);
    }
  }

  return types;
}

function extractPrelude(
  data: RustdocJson,
  preludeModule: RustdocItem,
  coreData: RustdocJson | null,
): PreludeSet[] {
  const results: PreludeSet[] = [];

  const v1Module = findChildModule(data, preludeModule, "v1");
  if (v1Module) {
    const types = extractPreludeTypes(data, v1Module);
    if (types.size > 0) results.push({ edition: "v1", types });
  }

  const corePreludeModule = coreData
    ? findChildModule(coreData, coreData.index[coreData.root], "prelude")
    : null;

  for (const editionName of [
    "rust_2015",
    "rust_2018",
    "rust_2021",
    "rust_2024",
  ]) {
    const edition = editionName.replace("rust_", "");
    const v1Types = results.find((r) => r.edition === "v1")?.types;
    const types = new Set<string>(v1Types);

    if (corePreludeModule) {
      const coreEditionModule = findChildModule(
        coreData!,
        corePreludeModule,
        editionName,
      );
      if (coreEditionModule) {
        const editionTypes = extractPreludeTypes(coreData!, coreEditionModule);
        for (const t of editionTypes) types.add(t);
      }
    }

    const stdEditionModule = findChildModule(data, preludeModule, editionName);
    if (stdEditionModule) {
      const stdTypes = extractPreludeTypes(data, stdEditionModule);
      for (const t of stdTypes) types.add(t);
    }

    results.push({ edition, types });
  }

  return results;
}

function generatePreludeDataFile(
  formatVersion: number,
  preludeSets: PreludeSet[],
): string {
  const lines: string[] = [];
  lines.push(`// Generated by scripts/generate-crate-descriptor.ts`);
  lines.push(`// Source: rustdoc JSON format version ${formatVersion}`);
  lines.push(``);

  const byEdition = new Map<string, Set<string>>();
  for (const ps of preludeSets) {
    if (ps.edition === "v1") continue;
    byEdition.set(ps.edition, new Set([...ps.types, ...PRIMITIVES]));
  }

  const base = byEdition.get("2015") ?? new Set(PRIMITIVES);
  const ed2021 = byEdition.get("2021") ?? base;
  const ed2024 = byEdition.get("2024") ?? ed2021;

  const additions2021 = [...ed2021].filter((t) => !base.has(t)).sort();
  const additions2024 = [...ed2024].filter((t) => !ed2021.has(t)).sort();

  lines.push(`/**`);
  lines.push(
    ` * Primitive types, functions, traits, and types automatically in scope across`,
  );
  lines.push(` * all Rust editions in \`std\`.`);
  lines.push(` */`);
  lines.push(`export const BASE_PRELUDE_ITEMS: readonly string[] = [`);
  for (const name of [...base].sort()) {
    lines.push(`  "${name}",`);
  }
  lines.push(`];`);
  lines.push(``);

  lines.push(`/** Items added to the Rust prelude in the 2021 edition. */`);
  lines.push(
    `export const EDITION_2021_PRELUDE_ADDITIONS: readonly string[] = [`,
  );
  for (const name of additions2021) {
    lines.push(`  "${name}",`);
  }
  lines.push(`];`);
  lines.push(``);

  lines.push(`/** Items added to the Rust prelude in the 2024 edition. */`);
  lines.push(
    `export const EDITION_2024_PRELUDE_ADDITIONS: readonly string[] = [`,
  );
  for (const name of additions2024) {
    lines.push(`  "${name}",`);
  }
  lines.push(`];`);
  lines.push(``);

  lines.push(`/** Prelude types for the Rust 2015 edition. */`);
  lines.push(`export const PRELUDE_TYPES_2015: ReadonlySet<string> = new Set(`);
  lines.push(`  BASE_PRELUDE_ITEMS,`);
  lines.push(`);`);
  lines.push(``);

  lines.push(`/** Prelude types for the Rust 2018 edition. */`);
  lines.push(`export const PRELUDE_TYPES_2018: ReadonlySet<string> = new Set(`);
  lines.push(`  BASE_PRELUDE_ITEMS,`);
  lines.push(`);`);
  lines.push(``);

  lines.push(`/** Prelude types for the Rust 2021 edition. */`);
  lines.push(
    `export const PRELUDE_TYPES_2021: ReadonlySet<string> = new Set([`,
  );
  lines.push(`  ...BASE_PRELUDE_ITEMS,`);
  lines.push(`  ...EDITION_2021_PRELUDE_ADDITIONS,`);
  lines.push(`]);`);
  lines.push(``);

  lines.push(`/** Prelude types for the Rust 2024 edition. */`);
  lines.push(
    `export const PRELUDE_TYPES_2024: ReadonlySet<string> = new Set([`,
  );
  lines.push(`  ...BASE_PRELUDE_ITEMS,`);
  lines.push(`  ...EDITION_2021_PRELUDE_ADDITIONS,`);
  lines.push(`  ...EDITION_2024_PRELUDE_ADDITIONS,`);
  lines.push(`]);`);
  lines.push(``);

  lines.push(`/**`);
  lines.push(
    ` * Union of all edition preludes (2015–2024) plus primitive types.`,
  );
  lines.push(` */`);
  lines.push(
    `export const PRELUDE_TYPES: ReadonlySet<string> = PRELUDE_TYPES_2024;`,
  );
  lines.push(``);

  return lines.join("\n");
}

// ---------------------------------------------------------------------------
// Hierarchical tree building & code generation
// ---------------------------------------------------------------------------

interface ModuleTreeNode {
  name: string;
  symbols: SymbolEntry[];
  children: Map<string, ModuleTreeNode>;
}

const JS_RESERVED = new Set([
  "abstract",
  "arguments",
  "await",
  "boolean",
  "break",
  "byte",
  "case",
  "catch",
  "char",
  "class",
  "const",
  "continue",
  "debugger",
  "default",
  "delete",
  "do",
  "double",
  "else",
  "enum",
  "eval",
  "export",
  "extends",
  "false",
  "final",
  "finally",
  "float",
  "for",
  "function",
  "goto",
  "if",
  "implements",
  "import",
  "in",
  "instanceof",
  "int",
  "interface",
  "let",
  "long",
  "native",
  "new",
  "null",
  "package",
  "private",
  "protected",
  "public",
  "return",
  "short",
  "static",
  "super",
  "switch",
  "synchronized",
  "this",
  "throw",
  "throws",
  "transient",
  "true",
  "try",
  "typeof",
  "undefined",
  "var",
  "void",
  "volatile",
  "while",
  "with",
  "yield",
]);

function sanitizeIdentifier(name: string): string {
  const cleaned = name.replace(/-/g, "_");
  if (JS_RESERVED.has(cleaned)) return `${cleaned}_`;
  return cleaned;
}

function pascalCase(name: string): string {
  return name
    .split(/[-_]/)
    .map((s) => s.charAt(0).toUpperCase() + s.slice(1))
    .join("");
}

function formatPropertyKey(name: string): string {
  return /^[A-Za-z_$][A-Za-z0-9_$]*$/.test(name) ? name : JSON.stringify(name);
}

function emitSymbolEntryLines(sym: SymbolEntry, indent: string): string[] {
  const lines: string[] = [];
  const key = formatPropertyKey(sym.name);

  if (sym.reexportFrom !== undefined) {
    const fromLiteral = `[${sym.reexportFrom.map((s) => JSON.stringify(s)).join(", ")}]`;
    const namePart =
      sym.reexportName && sym.reexportName !== sym.name
        ? `, name: ${JSON.stringify(sym.reexportName)}`
        : "";
    lines.push(
      `${indent}${key}: { kind: "reexport", from: ${fromLiteral}${namePart} },`,
    );
    return lines;
  }

  const escapedSymName = escapeRustIdentifier(sym.name);
  const symNameProp =
    escapedSymName !== sym.name
      ? `, name: ${JSON.stringify(escapedSymName)}`
      : "";
  const meta = sym.since ? `, metadata: { since: "${sym.since}" }` : "";
  if (sym.members && sym.members.length > 0) {
    lines.push(`${indent}${key}: {`);
    lines.push(`${indent}  kind: "${sym.kind}"${symNameProp}${meta},`);
    lines.push(`${indent}  members: {`);
    for (const m of sym.members) {
      const mKey = formatPropertyKey(m.name);
      const escapedMemberName = escapeRustIdentifier(m.name);
      const mNameProp =
        escapedMemberName !== m.name
          ? `, name: ${JSON.stringify(escapedMemberName)}`
          : "";
      const mAssoc = m.associated ? ", associated: true" : "";
      const mMeta = m.since ? `, metadata: { since: "${m.since}" }` : "";
      lines.push(
        `${indent}    ${mKey}: { kind: "${m.kind}"${mNameProp}${mAssoc}${mMeta} },`,
      );
    }
    lines.push(`${indent}  },`);
    lines.push(`${indent}},`);
  } else {
    lines.push(
      `${indent}${key}: { kind: "${sym.kind}"${symNameProp}${meta} },`,
    );
  }

  return lines;
}

function emitModuleNodeLines(node: ModuleTreeNode, indent: string): string[] {
  const lines: string[] = [];
  lines.push(`${indent}kind: "module",`);
  lines.push(`${indent}members: {`);

  const sortedSymbols = [...node.symbols].sort((a, b) =>
    a.name.localeCompare(b.name),
  );
  const sortedChildren = [...node.children.entries()].sort(([a], [b]) =>
    a.localeCompare(b),
  );

  for (const sym of sortedSymbols) {
    lines.push(...emitSymbolEntryLines(sym, `${indent}  `));
  }

  for (const [childName, childNode] of sortedChildren) {
    lines.push(`${indent}  ${formatPropertyKey(childName)}: {`);
    lines.push(...emitModuleNodeLines(childNode, `${indent}    `));
    lines.push(`${indent}  },`);
  }

  lines.push(`${indent}},`);
  return lines;
}

// ---------------------------------------------------------------------------
// Main
// ---------------------------------------------------------------------------

const cli = parseArgs();

const data: RustdocJson = JSON.parse(
  readFileSync(resolve(cli.jsonPath), "utf-8"),
);

const root = data.index[data.root];
if (!root) {
  console.error("Could not find root module in index");
  process.exit(1);
}

const crateName = root.name ?? "unknown";
const crateVersion = data.crate_version;
const importFrom =
  cli.importFrom ?? (cli.outPath ? "@alloy-js/rust" : "../../create-crate.js");

console.log(`Crate: ${crateName} ${crateVersion ?? "(no version)"}`);
console.log(`Rustdoc JSON format version: ${data.format_version}`);
console.log(`Index items: ${Object.keys(data.index).length}`);
console.log(
  `Builtin: ${cli.builtin}, Include unstable: ${cli.includeUnstable}`,
);

const skipModules = new Set(cli.skipModules);
if (["std", "core", "alloc"].includes(crateName)) {
  for (const m of DEFAULT_STD_SKIP) skipModules.add(m);
  if (crateName === "core") {
    for (const m of DEFAULT_CORE_ONLY_SKIP) skipModules.add(m);
  }
}

// Build canonical defining-item lookup from --merge-from crates FIRST so
// external re-exports in the destination crate inherit their defining item's
// stability and members ONLY when actually exported by the destination crate
// (never blindly copying non-exported core-only items like `core::panic::PanicMessage`
// or mismatched same-named items like `core::panic::PanicInfo` into `std::panic`).
const externalCanonicalIndex = new Map<string, SymbolEntry>();
const requireStableSince = cli.builtin && !cli.includeUnstable;

for (const mergePath of cli.mergeFrom) {
  const mergeData: RustdocJson = JSON.parse(
    readFileSync(resolve(mergePath), "utf-8"),
  );
  const mergeRoot = mergeData.index[mergeData.root];
  if (!mergeRoot) continue;

  const mergeName = mergeRoot.name ?? "unknown";
  const mergeSkip = new Set(skipModules);
  if (mergeName === "core") {
    for (const m of DEFAULT_CORE_ONLY_SKIP) mergeSkip.add(m);
  }
  const mergeState = createGeneratorState(
    mergeData,
    mergeSkip,
    cli.includeUnstable,
    requireStableSince,
    externalCanonicalIndex,
  );
  walkModule(mergeState, mergeRoot, "");
  extractMembers(mergeState);

  let indexedCount = 0;
  for (const [, symbols] of mergeState.modules) {
    for (const sym of symbols) {
      if (!sym.canonicalKey) continue;
      const existing = externalCanonicalIndex.get(sym.canonicalKey);
      if (!existing || (!existing.members && sym.members)) {
        externalCanonicalIndex.set(sym.canonicalKey, sym);
        indexedCount++;
      }
    }
  }

  console.log(
    `Indexed ${indexedCount} canonical defining items from ${mergeName}`,
  );
}

const state = createGeneratorState(
  data,
  skipModules,
  cli.includeUnstable,
  requireStableSince,
  externalCanonicalIndex,
);
walkModule(state, root, "");

extractMembers(state);
deduplicateReexports(state);

// Split crate-root items into root macros (`macros.ts`) and root non-macro items,
// and organize modules into a hierarchical tree keyed by top-level module name.
const rootMacros: SymbolEntry[] = [];
const rootNonMacros: SymbolEntry[] = [];
const topLevelTrees = new Map<string, ModuleTreeNode>();

function getOrCreateTreePath(segments: string[]): ModuleTreeNode {
  const topName = segments[0];
  let node = topLevelTrees.get(topName);
  if (!node) {
    node = { name: topName, symbols: [], children: new Map() };
    topLevelTrees.set(topName, node);
  }

  for (let i = 1; i < segments.length; i++) {
    const seg = segments[i];
    let child = node.children.get(seg);
    if (!child) {
      child = { name: seg, symbols: [], children: new Map() };
      node.children.set(seg, child);
    }
    node = child;
  }

  return node;
}

for (const [modulePath, symbols] of state.modules) {
  if (symbols.length === 0) continue;

  if (modulePath === "") {
    for (const sym of symbols) {
      if (sym.kind === "macro") {
        rootMacros.push(sym);
      } else {
        rootNonMacros.push(sym);
      }
    }
    continue;
  }

  const segments = modulePath.split("::");
  const node = getOrCreateTreePath(segments);
  node.symbols.push(...symbols);
}

const scriptDir = dirname(new URL(import.meta.url).pathname);
const defaultOutDir = join(scriptDir, "..", "src", "builtins", crateName);
const outDir = cli.outPath ? resolve(cli.outPath) : defaultOutDir;
mkdirSync(outDir, { recursive: true });

// Write per-top-level-module files
const moduleExports: Array<{
  varName: string;
  fileName: string;
  moduleKey: string;
}> = [];

for (const [topName, treeNode] of [...topLevelTrees.entries()].sort(
  ([a], [b]) => a.localeCompare(b),
)) {
  const fileName = `${topName}.ts`;
  const varName = `mod_${sanitizeIdentifier(topName)}`;
  const lines: string[] = [
    `import type { ModuleDescriptor } from ${JSON.stringify(importFrom)};`,
    ``,
    `// Generated by scripts/generate-crate-descriptor.ts`,
    `// Source: rustdoc JSON format version ${data.format_version}`,
    ``,
    `export const ${varName} = {`,
    ...emitModuleNodeLines(treeNode, "  "),
    `} as const satisfies ModuleDescriptor;`,
    ``,
  ];
  writeFileSync(join(outDir, fileName), lines.join("\n"));
  moduleExports.push({ varName, fileName, moduleKey: topName });
}

// Write root non-macro symbols file if any exist
const hasRootItems = rootNonMacros.length > 0;
if (hasRootItems) {
  rootNonMacros.sort((a, b) => a.name.localeCompare(b.name));
  const lines: string[] = [
    `import type { CrateItemDescriptor } from ${JSON.stringify(importFrom)};`,
    ``,
    `// Generated by scripts/generate-crate-descriptor.ts`,
    `// Source: rustdoc JSON format version ${data.format_version}`,
    ``,
    `export const mod_root = {`,
    ...rootNonMacros.flatMap((sym) => emitSymbolEntryLines(sym, "  ")),
    `} as const satisfies Record<string, CrateItemDescriptor>;`,
    ``,
  ];
  writeFileSync(join(outDir, "root.ts"), lines.join("\n"));
}

// Write crate-root macros file if any exist
const hasMacros = rootMacros.length > 0;
if (hasMacros) {
  rootMacros.sort((a, b) => a.name.localeCompare(b.name));
  const lines: string[] = [
    `import type { MacroDescriptor } from ${JSON.stringify(importFrom)};`,
    ``,
    `// Generated by scripts/generate-crate-descriptor.ts`,
    `// Source: rustdoc JSON format version ${data.format_version}`,
    ``,
    `export const mod_macros = {`,
    ...rootMacros.flatMap((sym) => emitSymbolEntryLines(sym, "  ")),
    `} as const satisfies Record<string, MacroDescriptor>;`,
    ``,
  ];
  writeFileSync(join(outDir, "macros.ts"), lines.join("\n"));
}

// Write crate index.ts
{
  const lines: string[] = [];
  lines.push(`import {`);
  lines.push(`  createCrate,`);
  lines.push(`  type CrateDescriptor,`);
  lines.push(`  type CrateRef,`);
  lines.push(`  type ExternalCrate,`);
  lines.push(`} from ${JSON.stringify(importFrom)};`);

  for (const { varName, fileName } of moduleExports) {
    lines.push(
      `import { ${varName} } from "./${fileName.replace(".ts", ".js")}";`,
    );
  }
  if (hasMacros) {
    lines.push(`import { mod_macros } from "./macros.js";`);
  }
  if (hasRootItems) {
    lines.push(`import { mod_root } from "./root.js";`);
  }

  lines.push(``);
  lines.push(`// Generated by scripts/generate-crate-descriptor.ts`);
  lines.push(`// Source: rustdoc JSON format version ${data.format_version}`);
  lines.push(``);

  const descriptorName = `${sanitizeIdentifier(crateName)}Descriptor`;
  const typeName = `${pascalCase(crateName)}Crate`;

  lines.push(`const ${descriptorName} = {`);
  lines.push(`  name: ${JSON.stringify(crateName)},`);
  if (crateVersion && crateVersion !== "0.0.0") {
    lines.push(`  version: ${JSON.stringify(crateVersion)},`);
  }
  if (cli.builtin) {
    lines.push(`  builtin: true,`);
    if (crateName === "alloc") {
      lines.push(`  needsExternCrate: true,`);
    }
  }
  if (moduleExports.length > 0 || hasRootItems) {
    lines.push(`  modules: {`);
    if (hasRootItems) {
      lines.push(`    ...mod_root,`);
    }
    for (const { varName, moduleKey } of moduleExports) {
      lines.push(`    ${formatPropertyKey(moduleKey)}: ${varName},`);
    }
    lines.push(`  },`);
  }
  if (hasMacros) {
    lines.push(`  macros: mod_macros,`);
  }
  lines.push(`} as const satisfies CrateDescriptor;`);
  lines.push(``);
  lines.push(`/**`);
  lines.push(` * The \`${crateName}\` crate descriptor.`);
  lines.push(` */`);
  lines.push(
    `export type ${typeName} = CrateRef<typeof ${descriptorName}> & ExternalCrate;`,
  );
  lines.push(
    `export const ${sanitizeIdentifier(crateName)}: ${typeName} = createCrate(${descriptorName});`,
  );
  lines.push(``);

  writeFileSync(join(outDir, "index.ts"), lines.join("\n"));
}

console.log(
  `\nWrote ${outDir}/ (${moduleExports.length} module files${hasMacros ? " + macros.ts" : ""}${hasRootItems ? " + root.ts" : ""} + index.ts)`,
);

// Write prelude-data.ts if requested (never clobbering hand-written prelude.ts)
const preludeModule = findChildModule(data, root, "prelude");
if (cli.prelude && preludeModule) {
  const coreData: RustdocJson | null = cli.preludeSource
    ? JSON.parse(readFileSync(resolve(cli.preludeSource), "utf-8"))
    : null;
  const preludeSets = extractPrelude(data, preludeModule, coreData);
  const preludeSource = generatePreludeDataFile(
    data.format_version,
    preludeSets,
  );
  const preludeDataPath = join(outDir, "..", "prelude-data.ts");
  writeFileSync(preludeDataPath, preludeSource);
  console.log(`Wrote ${preludeDataPath}`);

  for (const ps of preludeSets) {
    console.log(`  Prelude ${ps.edition}: ${ps.types.size} types`);
  }
}

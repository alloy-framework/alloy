import {
  PRELUDE_TYPES,
  PRELUDE_TYPES_2015,
  PRELUDE_TYPES_2018,
  PRELUDE_TYPES_2021,
  PRELUDE_TYPES_2024,
} from "./prelude-data.js";

export {
  PRELUDE_TYPES,
  PRELUDE_TYPES_2015,
  PRELUDE_TYPES_2018,
  PRELUDE_TYPES_2021,
  PRELUDE_TYPES_2024,
};

/**
 * Items that are in the `std` prelude (via `alloc`) but are NOT in the `core`
 * prelude.
 */
const STD_ONLY_PRELUDE_ITEMS: ReadonlySet<string> = new Set([
  "Box",
  "String",
  "ToOwned",
  "ToString",
  "Vec",
]);

/**
 * Macros exported from `core` (and re-exported by `std`) that are available
 * without `use` statements in Rust preludes.
 */
const CORE_PRELUDE_MACROS: ReadonlySet<string> = new Set([
  "assert",
  "assert_eq",
  "assert_ne",
  "cfg",
  "column",
  "compile_error",
  "concat",
  "debug_assert",
  "debug_assert_eq",
  "debug_assert_ne",
  "env",
  "file",
  "format_args",
  "include",
  "include_bytes",
  "include_str",
  "line",
  "matches",
  "module_path",
  "option_env",
  "panic",
  "stringify",
  "todo",
  "unimplemented",
  "unreachable",
  "write",
  "writeln",
]);

/**
 * Additional macros in the `std` prelude beyond `core` macros.
 */
const STD_PRELUDE_MACROS: ReadonlySet<string> = new Set([
  ...CORE_PRELUDE_MACROS,
  "dbg",
  "eprint",
  "eprintln",
  "format",
  "print",
  "println",
  "thread_local",
  "vec",
]);

const PRELUDE_BY_EDITION: Record<string, ReadonlySet<string>> = {
  "2015": PRELUDE_TYPES_2015,
  "2018": PRELUDE_TYPES_2018,
  "2021": PRELUDE_TYPES_2021,
  "2024": PRELUDE_TYPES_2024,
};

/**
 * Canonical `std`/`core` module paths that each Rust prelude item originates
 * from. Items defined in other modules or deeper submodules (such as
 * `std::io::Result`, `std::fmt::Result`, or `std::result::sub::Result`) are
 * NOT in the prelude and must still emit explicit `use` imports.
 */
const PRELUDE_ITEM_MODULES: Readonly<Record<string, readonly string[]>> = {
  AsMut: ["convert"],
  AsRef: ["convert"],
  AsyncFn: ["ops"],
  AsyncFnMut: ["ops"],
  AsyncFnOnce: ["ops"],
  Box: ["boxed"],
  Clone: ["clone"],
  Copy: ["marker"],
  Default: ["default"],
  DoubleEndedIterator: ["iter"],
  Drop: ["ops"],
  Eq: ["cmp"],
  Err: ["result"],
  ExactSizeIterator: ["iter"],
  Extend: ["iter"],
  Fn: ["ops"],
  FnMut: ["ops"],
  FnOnce: ["ops"],
  From: ["convert"],
  FromIterator: ["iter"],
  Future: ["future"],
  Into: ["convert"],
  IntoFuture: ["future"],
  IntoIterator: ["iter"],
  Iterator: ["iter"],
  None: ["option"],
  Ok: ["result"],
  Option: ["option"],
  Ord: ["cmp"],
  PartialEq: ["cmp"],
  PartialOrd: ["cmp"],
  Result: ["result"],
  Send: ["marker"],
  Sized: ["marker"],
  Some: ["option"],
  String: ["string"],
  Sync: ["marker"],
  ToOwned: ["borrow"],
  ToString: ["string"],
  TryFrom: ["convert"],
  TryInto: ["convert"],
  Unpin: ["marker"],
  Vec: ["vec"],
  drop: ["mem"],
};

/**
 * Return the set of Rust prelude item names for the given Rust edition.
 * Defaults to the 2021 edition prelude when `edition` is omitted or unknown.
 */
export function getPreludeForEdition(edition?: string): ReadonlySet<string> {
  if (edition && edition in PRELUDE_BY_EDITION) {
    return PRELUDE_BY_EDITION[edition];
  }
  return PRELUDE_TYPES_2021;
}

/**
 * Check whether an item from a built-in Rust crate (`std` or `core`) with the
 * given `name` and crate-relative `moduleSegments` is automatically in scope
 * via the active Rust edition's prelude.
 *
 * - `alloc` has no automatic prelude in Rust, so items from `alloc` return `false`.
 * - `core` excludes allocation-backed items (`Box`, `String`, `Vec`, `ToOwned`,
 *   `ToString`) and `std`-only macros (`println`, `vec`, `format`, `dbg`, etc.).
 * - Only root primitives/prelude macros, `prelude` re-exports, or exact
 *   single-segment canonical modules (e.g., `std::result::Result`, not
 *   `std::result::sub::Result`) match.
 */
export function isPreludeItem(
  name: string,
  moduleSegments: readonly string[],
  edition?: string,
  crateName?: string,
): boolean {
  if (crateName === "alloc") {
    return false;
  }

  if (moduleSegments.length === 0) {
    const preludeMacros =
      crateName === "core" ? CORE_PRELUDE_MACROS : STD_PRELUDE_MACROS;
    if (preludeMacros.has(name)) {
      return true;
    }
  }

  if (crateName === "core" && STD_ONLY_PRELUDE_ITEMS.has(name)) {
    return false;
  }

  const prelude = getPreludeForEdition(edition);
  if (!prelude.has(name)) {
    return false;
  }

  // Root-level prelude items (e.g., primitives)
  if (moduleSegments.length === 0) {
    return true;
  }

  // Re-exported directly under `prelude` or `prelude::v1` / `prelude::rust_*`
  if (
    moduleSegments[0] === "prelude" &&
    (moduleSegments.length === 1 || moduleSegments.length === 2)
  ) {
    return true;
  }

  // Exact top-level canonical module only (reject deeper nested submodules)
  if (moduleSegments.length !== 1) {
    return false;
  }

  const allowedModules = PRELUDE_ITEM_MODULES[name];
  if (!allowedModules) {
    return false;
  }

  return allowedModules.includes(moduleSegments[0]);
}

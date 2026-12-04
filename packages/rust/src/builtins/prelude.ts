/**
 * Primitive types and traits/types automatically in scope across all Rust editions.
 */
const BASE_PRELUDE_ITEMS: readonly string[] = [
  "AsMut",
  "AsRef",
  "Box",
  "Clone",
  "Copy",
  "Default",
  "DoubleEndedIterator",
  "Drop",
  "Eq",
  "Err",
  "ExactSizeIterator",
  "Extend",
  "Fn",
  "FnMut",
  "FnOnce",
  "From",
  "Into",
  "IntoIterator",
  "Iterator",
  "None",
  "Ok",
  "Option",
  "Ord",
  "PartialEq",
  "PartialOrd",
  "Result",
  "Send",
  "Sized",
  "Some",
  "String",
  "Sync",
  "ToOwned",
  "ToString",
  "Unpin",
  "Vec",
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

/** Items added to the Rust prelude in the 2021 edition. */
const EDITION_2021_ADDITIONS: readonly string[] = [
  "FromIterator",
  "TryFrom",
  "TryInto",
];

/** Items added to the Rust prelude in the 2024 edition. */
const EDITION_2024_ADDITIONS: readonly string[] = [
  "AsyncFn",
  "AsyncFnMut",
  "AsyncFnOnce",
  "Future",
  "IntoFuture",
];

/** Prelude types for the Rust 2015 edition. */
export const PRELUDE_TYPES_2015: ReadonlySet<string> = new Set(
  BASE_PRELUDE_ITEMS,
);

/** Prelude types for the Rust 2018 edition. */
export const PRELUDE_TYPES_2018: ReadonlySet<string> = new Set(
  BASE_PRELUDE_ITEMS,
);

/** Prelude types for the Rust 2021 edition. */
export const PRELUDE_TYPES_2021: ReadonlySet<string> = new Set([
  ...BASE_PRELUDE_ITEMS,
  ...EDITION_2021_ADDITIONS,
]);

/** Prelude types for the Rust 2024 edition. */
export const PRELUDE_TYPES_2024: ReadonlySet<string> = new Set([
  ...BASE_PRELUDE_ITEMS,
  ...EDITION_2021_ADDITIONS,
  ...EDITION_2024_ADDITIONS,
]);

/**
 * Union of all edition preludes (2015–2024) plus primitive types.
 *
 * References to external/builtin symbols in this set do not need `use`
 * statements when they are in scope for the active crate edition.
 */
export const PRELUDE_TYPES: ReadonlySet<string> = PRELUDE_TYPES_2024;

const PRELUDE_BY_EDITION: Record<string, ReadonlySet<string>> = {
  "2015": PRELUDE_TYPES_2015,
  "2018": PRELUDE_TYPES_2018,
  "2021": PRELUDE_TYPES_2021,
  "2024": PRELUDE_TYPES_2024,
};

/**
 * Canonical `std`/`core`/`alloc` module paths that each Rust prelude item
 * originates from. Items defined in other modules with the same name (such as
 * `std::io::Result` or `std::fmt::Result`) are NOT in the prelude and must
 * still emit explicit `use` imports.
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
};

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
 * Check whether an item from a built-in Rust crate (`std`, `core`, `alloc`)
 * with the given `name` and crate-relative `moduleSegments` is automatically in
 * scope via the active Rust edition's prelude.
 */
export function isPreludeItem(
  name: string,
  moduleSegments: readonly string[],
  edition?: string,
  crateName?: string,
): boolean {
  // `alloc` never has an automatic prelude; `alloc::*` items always need `use`.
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

  const prelude = getPreludeForEdition(edition);
  if (!prelude.has(name)) {
    return false;
  }

  // Root-level prelude items (e.g., primitives or items re-exported under `prelude::*`)
  if (moduleSegments.length === 0 || moduleSegments[0] === "prelude") {
    return true;
  }

  const allowedModules = PRELUDE_ITEM_MODULES[name];
  if (!allowedModules) {
    return false;
  }

  return allowedModules.includes(moduleSegments[0]);
}

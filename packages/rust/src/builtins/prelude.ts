/**
 * Primitive types, functions, traits, and types automatically in scope across
 * all Rust editions in `std`.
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
  "drop",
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
 *   `ToString`).
 * - Only root primitives, `prelude` re-exports, or exact single-segment
 *   canonical modules (e.g., `std::result::Result`, not `std::result::sub::Result`)
 *   match.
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

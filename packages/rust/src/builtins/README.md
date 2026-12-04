# Rust Standard Library Builtins

Auto-generated stable crate descriptors for `core`, `alloc`, and `std`, produced
by `scripts/generate-crate-descriptor.ts` from rustdoc JSON.

## Directory structure

All files inside `core/`, `alloc/`, `std/`, and `prelude-data.ts` are generated
— do not edit by hand. Hand-written entrypoints and helpers live in `index.ts`
and `prelude.ts`.

```
builtins/
  index.ts              — barrel export (std, core, alloc, PRELUDE_TYPES, helpers)
  prelude-data.ts       — generated edition-aware PRELUDE_TYPES sets
  prelude.ts            — hand-written getPreludeForEdition / isPreludeItem helpers
  core/
    index.ts            — core crate descriptor
    macros.ts           — crate-root macros (core.macros.*)
    fmt.ts              — core::fmt module (Display, Debug, Formatter + members)
    option.ts           — core::option module (Option + variants & methods)
    ...
  alloc/
    index.ts            — alloc crate descriptor
    macros.ts           — crate-root macros (alloc.macros.format, alloc.macros.vec)
    vec.ts              — alloc::vec module (Vec + methods)
    string.ts           — alloc::string module (String + methods)
    ...
  std/
    index.ts            — std crate descriptor (merged with core + alloc)
    macros.ts           — crate-root macros (std.macros.println, std.macros.vec, ...)
    collections.ts      — std::collections + nested hash_map, binary_heap, etc.
    io.ts               — std::io + nested prelude (Read, Write, ErrorKind, ...)
    ...
```

## What's encoded

Each symbol encodes:

- **`kind`**: `struct`, `enum`, `trait`, `function`, `type-alias`, `const`,
  `static`, `macro`, `module`, or `reexport`
- **`metadata.since`**: minimum stable Rust version (e.g., `"1.80.0"`)
- **`members`**:
  - Inherent methods (`kind: "function"`, instance methods use `.`; associated
    functions set `associated: true` and use `::`)
  - Inherent associated constants (`kind: "const"`, e.g. `Duration::ZERO`)
  - Enum variants (`kind: "variant"`, e.g. `Option::Some`, `io::ErrorKind::NotFound`)
  - Trait methods, associated types (`kind: "associated-type"`), and associated
    constants (`kind: "const"`)
- **Re-export deduplication**: re-exported symbols (e.g.
  `std.collections.hash_map.HashMap`) use `{ kind: "reexport", from: ["collections"] }`
  so they share canonical symbol identity with `std.collections.HashMap`.

Unstable/nightly items and compiler-internal modules are filtered out by
default.

## Usage

Import all builtins from `@alloy-js/rust/builtins`, or import a single crate
from its dedicated subpath export (`@alloy-js/rust/builtins/std`,
`@alloy-js/rust/builtins/core`, or `@alloy-js/rust/builtins/alloc`) so
`#![no_std]` emitters do not load `std`.

Wrappers are allocated lazily via property getters and binder scopes/symbols are
materialized lazily on first reference — no `<Output externals={...}>` wiring
is required.

```tsx
import { std } from "@alloy-js/rust/builtins/std";
import { core } from "@alloy-js/rust/builtins/core";
import { alloc } from "@alloy-js/rust/builtins/alloc";

// Use directly in JSX or props — no <Reference> wrapper needed
<Field name="display" type={std.fmt.Display} />          // → use std::fmt::Display;
<Field name="map" type={std.collections.HashMap} />      // → use std::collections::HashMap;

// Hierarchical nested module access
<Field name="entry" type={std.collections.hash_map.Entry} /> // → use std::collections::hash_map::Entry;
<Field name="flag" type={std.sync.atomic.AtomicBool} />      // → use std::sync::atomic::AtomicBool;

// Crate-root macros under `.macros` (prelude macros skip `use` unless shadowed)
<MacroCall name={std.macros.println} args={['"hello"']} />
<MacroCall name={std.macros.vec} delimiter="bracket" args={["1", "2"]} />

// Associated functions, enum variants, and associated constants
std.collections.HashMap.new       // → HashMap::new
std.option.Option.Some            // → Option::Some
std.io.ErrorKind.NotFound         // → ErrorKind::NotFound (with use std::io::ErrorKind;)
std.time.Duration.ZERO            // → Duration::ZERO (with use std::time::Duration;)

// Instance & trait methods (with memberRefkey / AccessExpression)
std.collections.HashMap.insert    // instance method (`.insert`)
std.io.Read.read                  // trait method (imports `use std::io::Read;` via AccessExpression)

// #![no_std] — import core or alloc directly
<Field name="fmt" type={core.fmt.Display} />             // → use core::fmt::Display;
<Field name="items" type={alloc.vec.Vec} />              // → use alloc::vec::Vec;
```

### Edition-aware preludes

`symbols/reference.tsx` automatically selects the active prelude from the
`edition` prop on `<CrateDirectory>`. Items in the active prelude skip `use`
statements unless shadowed in scope (in which case they render with a qualified
path such as `std::result::Result`).

```ts
import {
  PRELUDE_TYPES_2021,
  PRELUDE_TYPES_2024,
} from "@alloy-js/rust/builtins";

// 2021 adds: FromIterator, TryFrom, TryInto
// 2024 adds: AsyncFn, AsyncFnMut, AsyncFnOnce, Future, IntoFuture
```

## Regenerating

### Prerequisites

- Rust **nightly** toolchain with the `rust-src` component:
  ```sh
  rustup toolchain install nightly
  rustup component add rust-src --toolchain nightly
  ```

### Step 1: Generate rustdoc JSON

Run `cargo doc` inside each library's source tree:

```sh
SYSROOT=$(rustc +nightly --print sysroot)
LIBS="$SYSROOT/lib/rustlib/src/rust/library"

for crate in core alloc std; do
  cd "$LIBS/$crate"
  CARGO_TARGET_DIR=~/rustdoc-output \
    RUSTDOCFLAGS="-Z unstable-options --output-format json" \
    cargo +nightly doc --no-deps
done
```

This produces `~/rustdoc-output/doc/{core,alloc,std}.json`.

### Step 2: Run the generator

From the repository root:

```sh
npx tsx packages/rust/scripts/generate-crate-descriptor.ts \
  ~/rustdoc-output/doc/core.json --builtin

npx tsx packages/rust/scripts/generate-crate-descriptor.ts \
  ~/rustdoc-output/doc/alloc.json --builtin

npx tsx packages/rust/scripts/generate-crate-descriptor.ts \
  ~/rustdoc-output/doc/std.json --builtin \
  --prelude --prelude-source ~/rustdoc-output/doc/core.json \
  --merge-from ~/rustdoc-output/doc/core.json \
  --merge-from ~/rustdoc-output/doc/alloc.json
```

### Step 3: Verify

```sh
pnpm --filter @alloy-js/rust build
pnpm --filter @alloy-js/rust test
```

## Using with third-party crates

The generator works with any crate's rustdoc JSON:

```sh
RUSTDOCFLAGS="-Z unstable-options --output-format json" cargo +nightly doc
npx tsx packages/rust/scripts/generate-crate-descriptor.ts target/doc/serde.json \
  --out ./src/crates/serde
```

When `--out` is passed, generated files import `createCrate` and its types from
`"@alloy-js/rust"` by default (override with `--import-from <specifier>`).

### CLI options

```
npx tsx scripts/generate-crate-descriptor.ts <rustdoc.json> [options]

  --builtin                Mark as builtin (no Cargo.toml dependency)
  --include-unstable       Include nightly/unstable items (excluded by default)
  --prelude                Generate prelude-data.ts with edition-aware sets
  --prelude-source PATH    Core rustdoc JSON for resolving edition prelude globs
  --merge-from PATH        Merge another crate's symbols (repeatable)
  --out PATH               Output directory (default: src/builtins/<crate>/)
  --import-from SPECIFIER  Import specifier for createCrate (default: "../../create-crate.js" or "@alloy-js/rust" with --out)
  --skip MOD1,MOD2         Comma-separated module paths to skip
```

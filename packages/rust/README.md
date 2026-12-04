# `@alloy-js/rust`

Rust language package for the [Alloy](https://alloy-framework.github.io/alloy/) code generation framework.

## Features

- **Symbols & Scopes**: Crate, module, lexical, function, member, `impl`, and `trait` scopes with Rust type and value declaration spaces.
- **Reference & Visibility Resolution**: Automatic `use` statement generation across crate modules and external crates, visibility enforcement (`pub`, `pub(crate)`, `pub(super)`, `pub(in ...)`), member path resolution, and edition-aware Rust prelude handling.
- **Name Policy & Conflict Resolution**: Idiomatic Rust casing, raw identifier escaping (`r#keyword`), non-raw keyword handling (`self`, `Self`, `super`, `crate`), and local / `use`-import conflict aliasing.
- **Project Structure**: `CrateDirectory`, `ModuleDirectory`, `SourceFile`, `CargoTomlFile`, `ModDeclarations`, and `UseStatements`.
- **Testing Utilities**: `createRustTestWrapper` exported from `@alloy-js/rust/testing`.

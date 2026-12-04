import {
  code,
  isLibrarySymbolReference,
  isRefkeyable,
  memberRefkey,
  Output,
  refkey,
  TO_SYMBOL,
  useBinder,
  type Binder,
} from "@alloy-js/core";
import { d } from "@alloy-js/core/testing";
import { expect, it } from "vitest";

import {
  alloc,
  core,
  PRELUDE_TYPES,
  PRELUDE_TYPES_2018,
  PRELUDE_TYPES_2021,
  PRELUDE_TYPES_2024,
  std,
} from "../src/builtins/index.js";
import {
  CrateDirectory,
  createCrate,
  DeriveAttribute,
  Field,
  FieldInit,
  FunctionDeclaration,
  getCrateInfo,
  getCrateScope,
  ImplBlock,
  isBuiltinCrate,
  LetBinding,
  MacroCall,
  NamedTypeSymbol,
  Reference,
  RustModuleScope,
  SourceFile,
  StructDeclaration,
  StructExpression,
  TypeAlias,
} from "../src/index.js";

it("materializes crate scopes, module scopes, symbols, and members lazily per binder", () => {
  expect(isLibrarySymbolReference(std.collections.HashMap)).toBe(true);
  expect(isLibrarySymbolReference(std.collections.HashMap.new)).toBe(true);
  expect(isRefkeyable(std.collections.HashMap)).toBe(true);
  expect(isBuiltinCrate(std)).toBe(true);
  expect(getCrateInfo(std)).toEqual({ name: "std", version: undefined });

  let binderA: Binder | undefined;
  let scopeBeforeRef: ReturnType<typeof getCrateScope>;

  function CaptureBinderA() {
    binderA = useBinder();
    scopeBeforeRef = getCrateScope(std, binderA!);
    return null;
  }

  // Referencing only `std.collections.HashMap` should NOT create other modules,
  // sibling symbols in `collections`, or any members of `HashMap`.
  expect(
    <Output>
      <CaptureBinderA />
      <CrateDirectory name="app">
        <SourceFile path="lib.rs">
          type Map = {std.collections.HashMap};
        </SourceFile>
      </CrateDirectory>
    </Output>,
  ).toRenderTo({
    "lib.rs": d`
      use std::collections::HashMap;

      type Map = HashMap;
    `,
  });

  expect(scopeBeforeRef).toBeUndefined();

  const stdScopeA = getCrateScope(std, binderA!);
  expect(stdScopeA).toBeDefined();
  expect(isBuiltinCrate(stdScopeA!)).toBe(true);
  expect(stdScopeA!.children.size).toBe(1);

  const [collectionsScopeA] = [...stdScopeA!.children];
  expect(collectionsScopeA).toBeInstanceOf(RustModuleScope);
  expect(collectionsScopeA.name).toBe("collections");
  expect((collectionsScopeA as RustModuleScope).types.symbolNames.size).toBe(1);
  expect(
    (collectionsScopeA as RustModuleScope).types.symbolNames.has("HashMap"),
  ).toBe(true);

  const hashMapSymA = (
    collectionsScopeA as RustModuleScope
  ).types.symbolNames.get("HashMap") as NamedTypeSymbol;
  expect(hashMapSymA).toBeInstanceOf(NamedTypeSymbol);
  expect(hashMapSymA.members.symbolNames.size).toBe(0);

  // Separate <Output> (binder B) gets its own isolated lazy scope, and
  // referencing `HashMap.new` only materializes `new` (not all 40+ members).
  let binderB: Binder | undefined;
  function CaptureBinderB() {
    binderB = useBinder();
    return null;
  }

  expect(
    <Output>
      <CaptureBinderB />
      <CrateDirectory name="app">
        <SourceFile path="lib.rs">
          <FunctionDeclaration name="make">
            let _ = {std.collections.HashMap.new}();
          </FunctionDeclaration>
        </SourceFile>
      </CrateDirectory>
    </Output>,
  ).toRenderTo({
    "lib.rs": d`
      use std::collections::HashMap;

      fn make() {
          let _ = HashMap::new();
      }
    `,
  });

  const stdScopeB = getCrateScope(std, binderB!);
  expect(stdScopeB).toBeDefined();
  expect(stdScopeB).not.toBe(stdScopeA);

  const [collectionsScopeB] = [...stdScopeB!.children];
  const hashMapSymB = (
    collectionsScopeB as RustModuleScope
  ).types.symbolNames.get("HashMap") as NamedTypeSymbol;
  expect(hashMapSymB).toBeInstanceOf(NamedTypeSymbol);
  expect(hashMapSymB.members.symbolNames.size).toBe(1);
  expect(hashMapSymB.members.symbolNames.has("new")).toBe(true);
  expect(hashMapSymB.members.symbolNames.has("insert")).toBe(false);
});

it("emits use statements and Cargo.toml dependencies for external non-builtin crates", () => {
  const serde = createCrate({
    name: "serde",
    version: "1.0",
    modules: {
      "": {
        Serialize: { kind: "trait" },
        Deserialize: { kind: "trait" },
      },
      de: {
        Deserializer: { kind: "trait" },
      },
      "ser::impls": {
        SerializeSeq: { kind: "trait" },
      },
    },
  });

  expect(getCrateInfo(serde)).toEqual({ name: "serde", version: "1.0" });
  expect(isBuiltinCrate(serde)).toBe(false);
  expect(serde.Serialize).toBe(serde[""].Serialize);

  expect(
    <Output>
      <CrateDirectory name="my_app" includeCargoToml>
        <SourceFile path="lib.rs">
          <StructDeclaration
            name="User"
            pub
            attributes={[
              <DeriveAttribute
                traits={["Debug", serde.Serialize, serde.Deserialize]}
              />,
            ]}
          >
            <Field name="id" type="u64" pub />
          </StructDeclaration>
          <hbr />
          <TypeAlias name="De">
            <Reference refkey={serde.de.Deserializer} />
          </TypeAlias>
          <hbr />
          <TypeAlias name="Seq">{serde["ser::impls"].SerializeSeq}</TypeAlias>
        </SourceFile>
      </CrateDirectory>
    </Output>,
  ).toRenderTo({
    "Cargo.toml": d`
      [package]
      name = "my_app"
      version = "0.1.0"
      edition = "2021"

      [lib]
      path = "lib.rs"

      [dependencies]
      serde = "1.0"
    `,
    "lib.rs": d`
      use serde::{Deserialize, Serialize};
      use serde::de::Deserializer;
      use serde::ser::impls::SerializeSeq;

      #[derive(Debug, Serialize, Deserialize)]
      pub struct User {
          pub id: u64,
      }
      type De = Deserializer;
      type Seq = SerializeSeq;
    `,
  });
});

it("generates use paths for std, core, and alloc builtins without adding Cargo.toml dependencies", () => {
  expect(
    <Output>
      <CrateDirectory name="my_app" includeCargoToml>
        <SourceFile path="lib.rs">
          type Map = <Reference refkey={std.collections.HashMap} />;
          <hbr />
          type HasherState = {std["collections::hash_map"].RandomState};
          <hbr />
          type CoreFmt = {core.fmt.Display};
          <hbr />
          type AllocVec = {alloc.vec.Vec};
        </SourceFile>
      </CrateDirectory>
    </Output>,
  ).toRenderTo({
    "Cargo.toml": d`
      [package]
      name = "my_app"
      version = "0.1.0"
      edition = "2021"

      [lib]
      path = "lib.rs"
    `,
    "lib.rs": d`
      use alloc::vec::Vec;
      use core::fmt::Display;
      use std::collections::HashMap;
      use std::collections::hash_map::RandomState;

      type Map = HashMap;
      type HasherState = RandomState;
      type CoreFmt = Display;
      type AllocVec = Vec;
    `,
  });

  // Root-module macro `vec` does not shadow the `std.vec` module handle.
  expect(isLibrarySymbolReference(std[""].vec)).toBe(true);
  expect(isLibrarySymbolReference(std.vec.Vec)).toBe(true);
});

it("distinguishes associated items (::) from instance members (.) and resolves lazy string member lookups", () => {
  const custom = createCrate({
    name: "geom",
    version: "0.2",
    modules: {
      "": {
        Point: {
          kind: "struct",
          members: {
            origin: { kind: "function", associated: true },
            x: { kind: "field" },
            distance: { kind: "function" },
          },
        },
        Axis: {
          kind: "enum",
          members: {
            X: { kind: "variant" },
          },
        },
      },
    },
  });

  const mapRef = refkey();
  const ptRef = refkey();

  expect(
    <Output>
      <CrateDirectory name="app" includeCargoToml>
        <SourceFile path="lib.rs">
          <FunctionDeclaration name="demo">
            <LetBinding
              name="map"
              mutable
              refkey={mapRef}
              type={code`${std.collections.HashMap}<String, i32>`}
            >
              {std.collections.HashMap.new}()
            </LetBinding>
            <hbr />
            {memberRefkey(mapRef, std.collections.HashMap.insert)}
            ("a".into(), 1);
            <hbr />
            let _ = {memberRefkey(mapRef, "len")}();
            <hbr />
            <LetBinding name="pt" refkey={ptRef} type={custom.Point}>
              {custom.Point.origin}()
            </LetBinding>
            <hbr />
            let _ = {memberRefkey(ptRef, custom.Point.x)};
            <hbr />
            let _ = {memberRefkey(ptRef, custom.Point.distance)}();
            <hbr />
            let _ = {custom.Axis.X};
            <hbr />
            let _ ={" "}
            <StructExpression type={custom.Point}>
              <FieldInit name="x">1.0</FieldInit>
            </StructExpression>
            ;
          </FunctionDeclaration>
        </SourceFile>
      </CrateDirectory>
    </Output>,
  ).toRenderTo({
    "Cargo.toml": d`
      [package]
      name = "app"
      version = "0.1.0"
      edition = "2021"

      [lib]
      path = "lib.rs"

      [dependencies]
      geom = "0.2"
    `,
    "lib.rs": d`
      use std::collections::HashMap;

      use geom::{Axis, Point};

      fn demo() {
          let mut map: HashMap<String, i32> = HashMap::new();
          map.insert("a".into(), 1);
          let _ = map.len();
          let pt: Point = Point::origin();
          let _ = pt.x;
          let _ = pt.distance();
          let _ = Axis::X;
          let _ = Point {
              x: 1.0,
          };
      }
    `,
  });

  // Referencing an instance method directly without an instance throws
  expect(() => {
    expect(
      <Output>
        <CrateDirectory name="app">
          <SourceFile path="lib.rs">
            let _ = {std.collections.HashMap.insert};
          </SourceFile>
        </CrateDirectory>
      </Output>,
    ).toRenderTo({});
  }).toThrow(/memberRefkey/);
});

it("skips edition-aware prelude imports for std builtins while still importing non-prelude items and local shadows", () => {
  expect(PRELUDE_TYPES_2018.has("TryFrom")).toBe(false);
  expect(PRELUDE_TYPES_2021.has("TryFrom")).toBe(true);
  expect(PRELUDE_TYPES_2021.has("Future")).toBe(false);
  expect(PRELUDE_TYPES_2024.has("Future")).toBe(true);
  expect(PRELUDE_TYPES.has("Vec")).toBe(true);

  const localResultRef = refkey();

  // Edition 2018: Vec/Option/Result/println skipped, TryFrom & Future & io::Result imported, local Result imported
  expect(
    <Output>
      <CrateDirectory name="app" edition="2018">
        <SourceFile path="error.rs" pub>
          <TypeAlias name="Result" pub refkey={localResultRef}>
            ()
          </TypeAlias>
        </SourceFile>
        <SourceFile path="lib.rs">
          type Items = {std.vec.Vec};
          <hbr />
          type Maybe = {std.option.Option};
          <hbr />
          type StdRes = {std.result.Result};
          <hbr />
          type Conv = dyn {std.convert.TryFrom};
          <hbr />
          type IoRes = {std.io.Result};
          <hbr />
          type LocalRes = {localResultRef};
          <hbr />
          <FunctionDeclaration name="say">
            <MacroCall name={std[""].println} args={['"hi"']} />;
          </FunctionDeclaration>
        </SourceFile>
      </CrateDirectory>
    </Output>,
  ).toRenderTo({
    "error.rs": d`
      pub type Result = ();
    `,
    "lib.rs": d`
      pub mod error;

      use std::convert::TryFrom;
      use std::io::Result;

      use crate::error::Result as Result_2;

      type Items = Vec;
      type Maybe = Option;
      type StdRes = Result;
      type Conv = dyn TryFrom;
      type IoRes = Result;
      type LocalRes = Result_2;
      fn say() {
          println!("hi");
      }
    `,
  });

  // Edition 2021: TryFrom is in prelude (skipped), Future is not (imported)
  expect(
    <Output>
      <CrateDirectory name="app" edition="2021">
        <SourceFile path="lib.rs">
          type Conv = dyn {std.convert.TryFrom};
          <hbr />
          type Fut = dyn {std.future.Future};
        </SourceFile>
      </CrateDirectory>
    </Output>,
  ).toRenderTo({
    "lib.rs": d`
      use std::future::Future;

      type Conv = dyn TryFrom;
      type Fut = dyn Future;
    `,
  });

  // Edition 2024: Future is in prelude (skipped)
  expect(
    <Output>
      <CrateDirectory name="app" edition="2024">
        <SourceFile path="lib.rs">
          type Fut = dyn {std.future.Future};
        </SourceFile>
      </CrateDirectory>
    </Output>,
  ).toRenderTo({
    "lib.rs": d`
      type Fut = dyn Future;
    `,
  });
});

it("integrates external crate traits with ImplBlock and exposes TO_SYMBOL for programmatic access", () => {
  const userRef = refkey();
  let resolvedDisplayName: string | undefined;

  function InspectSymbol() {
    resolvedDisplayName = std.fmt.Display[TO_SYMBOL]().name;
    return null;
  }

  expect(
    <Output>
      <CrateDirectory name="app">
        <SourceFile path="lib.rs">
          <InspectSymbol />
          <StructDeclaration name="User" pub refkey={userRef} />
          <hbr />
          <ImplBlock trait={std.fmt.Display} type={userRef}>
            <FunctionDeclaration
              name="fmt"
              receiver="&self"
              parameters={[
                { name: "f", type: std.fmt.Formatter, refType: "&mut" },
              ]}
              returnType={std.fmt.Result}
            >
              Ok(())
            </FunctionDeclaration>
          </ImplBlock>
        </SourceFile>
      </CrateDirectory>
    </Output>,
  ).toRenderTo({
    "lib.rs": d`
      use std::fmt::{Display, Formatter, Result};

      pub struct User {}
      impl Display for User {
          fn fmt(&self, f: &mut Formatter) -> Result {
              Ok(())
          }
      }
    `,
  });

  expect(resolvedDisplayName).toBe("Display");
});

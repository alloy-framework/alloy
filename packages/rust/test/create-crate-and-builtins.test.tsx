import {
  code,
  isLibrarySymbolReference,
  isRefkeyable,
  memberRefkey,
  Output,
  printTree,
  ref,
  refkey,
  renderTree,
  Show,
  TO_SYMBOL,
  useBinder,
  type Binder,
} from "@alloy-js/core";
import { d } from "@alloy-js/core/testing";
import { expect, it } from "vitest";

import { alloc } from "../src/builtins/alloc/index.js";
import { core } from "../src/builtins/core/index.js";
import {
  PRELUDE_TYPES,
  PRELUDE_TYPES_2018,
  PRELUDE_TYPES_2021,
  PRELUDE_TYPES_2024,
} from "../src/builtins/index.js";
import { std } from "../src/builtins/std/index.js";
import {
  AccessExpression,
  Attribute,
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
  LetStatement,
  MacroCall,
  NamedTypeSymbol,
  Reference,
  ReferenceType,
  RustModuleScope,
  SourceFile,
  StructDeclaration,
  StructExpression,
  TypeAlias,
  UseStatement,
} from "../src/index.js";

it("lazily allocates wrappers via property getters and materializes binder symbols on demand per binder", () => {
  const lazyCrate = createCrate({
    name: "lazy_demo",
    version: "1.0",
    modules: {
      used: {
        kind: "module",
        members: {
          Alpha: {
            kind: "struct",
            members: {
              create: { kind: "function", associated: true },
              unused_method: { kind: "function" },
            },
          },
          UnusedSibling: { kind: "struct" },
        },
      },
      untouched: {
        kind: "module",
        members: {
          NeverAllocated: { kind: "struct" },
        },
      },
    },
    macros: {
      demo_macro: { kind: "macro" },
    },
  });

  // Before touching any property, getters are installed without allocating children.
  expect(Object.getOwnPropertyDescriptor(lazyCrate, "used")?.get).toBeTypeOf(
    "function",
  );
  expect(
    Object.getOwnPropertyDescriptor(lazyCrate, "untouched")?.get,
  ).toBeTypeOf("function");
  expect(Object.getOwnPropertyDescriptor(lazyCrate, "macros")?.get).toBeTypeOf(
    "function",
  );

  // Accessing `used.Alpha` caches `used` and `Alpha`, leaving `untouched`,
  // `UnusedSibling`, `macros`, and `Alpha`'s members unallocated.
  const alphaRef = lazyCrate.used.Alpha;
  expect(isLibrarySymbolReference(alphaRef)).toBe(true);
  expect(isRefkeyable(alphaRef)).toBe(true);
  expect(
    Object.getOwnPropertyDescriptor(lazyCrate, "used")?.get,
  ).toBeUndefined();
  expect(
    Object.getOwnPropertyDescriptor(lazyCrate, "untouched")?.get,
  ).toBeTypeOf("function");
  expect(
    Object.getOwnPropertyDescriptor(lazyCrate.used, "UnusedSibling")?.get,
  ).toBeTypeOf("function");
  expect(
    Object.getOwnPropertyDescriptor(alphaRef, "unused_method")?.get,
  ).toBeTypeOf("function");

  // Accessing `std` symbols does not eagerly materialize binder scopes or unrelated modules.
  expect(isBuiltinCrate(std)).toBe(true);
  expect(getCrateInfo(std)).toEqual({ name: "std", version: undefined });

  let binderA: Binder | undefined;
  let scopeBeforeRef: ReturnType<typeof getCrateScope>;

  function CaptureBinderA() {
    binderA = useBinder();
    scopeBeforeRef = getCrateScope(std, binderA!);
    return null;
  }

  expect(
    <Output>
      <CaptureBinderA />
      <CrateDirectory name="app" srcDir={null} includeCargoToml={false}>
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

  const hashMapSymA = (
    collectionsScopeA as RustModuleScope
  ).types.symbolNames.get("HashMap") as NamedTypeSymbol;
  expect(hashMapSymA).toBeInstanceOf(NamedTypeSymbol);
  expect(hashMapSymA.members.symbolNames.size).toBe(0);

  // Separate binder gets an isolated lazy scope and only materializes `new`.
  let binderB: Binder | undefined;
  function CaptureBinderB() {
    binderB = useBinder();
    return null;
  }

  expect(
    <Output>
      <CaptureBinderB />
      <CrateDirectory name="app" srcDir={null} includeCargoToml={false}>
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
  expect(hashMapSymB.members.symbolNames.size).toBe(1);
  expect(hashMapSymB.members.symbolNames.has("new")).toBe(true);
  expect(hashMapSymB.members.symbolNames.has("insert")).toBe(false);
});

it("supports hierarchical nested modules, .macros namespace, and per-crate std/core/alloc builtins without Cargo dependencies", () => {
  expect(
    <Output>
      <CrateDirectory name="my_app" includeCargoToml>
        <SourceFile path="lib.rs">
          type MapEntry = {std.collections.hash_map.Entry};
          <hbr />
          type Flag = {std.sync.atomic.AtomicBool};
          <hbr />
          type CStrOwned = {std.ffi.c_str.CString};
          <hbr />
          type CoreFmt = {core.fmt.Display};
          <hbr />
          type AllocVec = {alloc.vec.Vec};
          <hbr />
          <FunctionDeclaration name="demo">
            <MacroCall name={std.macros.println} args={['"hello"']} />;
            <hbr />
            let _ ={" "}
            <MacroCall
              name={std.macros.vec}
              delimiter="bracket"
              args={["1", "2"]}
            />
            ;
            <hbr />
            let _ ={" "}
            <MacroCall
              name={alloc.macros.vec}
              delimiter="bracket"
              args={["3"]}
            />
            ;
          </FunctionDeclaration>
        </SourceFile>
      </CrateDirectory>
    </Output>,
  ).toRenderTo({
    "Cargo.toml": d`
      [package]
      name = "my_app"
      version = "0.1.0"
      edition = "2021"
    `,
    "src/lib.rs": d`
      extern crate alloc;

      use alloc::vec;
      use alloc::vec::Vec;
      use core::fmt::Display;
      use std::collections::hash_map::Entry;
      use std::ffi::CString;
      use std::sync::atomic::AtomicBool;

      type MapEntry = Entry;
      type Flag = AtomicBool;
      type CStrOwned = CString;
      type CoreFmt = Display;
      type AllocVec = Vec;
      fn demo() {
          println!("hello");
          let _ = std::vec![1, 2];
          let _ = vec![3];
      }
    `,
  });
});

it("qualifies shadowed prelude items and enforces edition-aware preludes for std builtins", () => {
  expect(PRELUDE_TYPES_2018.has("TryFrom")).toBe(false);
  expect(PRELUDE_TYPES_2021.has("TryFrom")).toBe(true);
  expect(PRELUDE_TYPES_2021.has("Future")).toBe(false);
  expect(PRELUDE_TYPES_2024.has("Future")).toBe(true);
  expect(PRELUDE_TYPES.has("Vec")).toBe(true);

  const localResultRef = refkey();

  // Edition 2018:
  // - `std::vec::Vec`, `std::option::Option`, `println!` are unshadowed prelude items -> no `use`
  // - `std::io::Result` & local `crate::error::Result` shadow prelude `Result` ->
  //   `std::result::Result` renders qualified as `std::result::Result`
  // - `std::convert::TryFrom` is NOT in 2018 prelude -> emits `use std::convert::TryFrom;`
  expect(
    <Output>
      <CrateDirectory
        name="app"
        edition="2018"
        srcDir={null}
        includeCargoToml={false}
      >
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
            <MacroCall name={std.macros.println} args={['"hi"']} />;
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
      type StdRes = std::result::Result;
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
      <CrateDirectory
        name="app"
        edition="2021"
        srcDir={null}
        includeCargoToml={false}
      >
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
      <CrateDirectory
        name="app"
        edition="2024"
        srcDir={null}
        includeCargoToml={false}
      >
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

it("handles hyphenated crate names, package renames, and refcounted crate/symbol/member Cargo features", () => {
  const asyncTrait = createCrate({
    name: "async-trait",
    version: "0.1",
    macros: {
      async_trait: { kind: "macro" },
    },
  });

  const httpV1 = createCrate({
    name: "http_v1",
    package: "http",
    version: "1.0",
    modules: {
      Request: { kind: "struct" },
    },
  });

  const serde = createCrate({
    name: "serde",
    version: "1.0",
    features: ["std"],
    modules: {
      Serialize: { kind: "trait", features: ["derive"] },
      Deserialize: { kind: "trait", features: ["derive"] },
      de: {
        kind: "module",
        members: {
          Deserializer: { kind: "trait" },
        },
      },
    },
  });

  const tokio = createCrate({
    name: "tokio",
    version: "1.40",
    modules: {
      runtime: {
        kind: "module",
        members: {
          Runtime: {
            kind: "struct",
            features: ["rt"],
            members: {
              new: {
                kind: "function",
                associated: true,
                features: ["rt-multi-thread"],
              },
            },
          },
        },
      },
    },
  });

  expect(getCrateInfo(serde)).toEqual({
    name: "serde",
    version: "1.0",
    features: ["std"],
  });
  expect(getCrateInfo(httpV1)).toEqual({
    name: "http_v1",
    version: "1.0",
    package: "http",
  });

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
            <Field name="req" type={httpV1.Request} pub />
          </StructDeclaration>
          <hbr />
          <TypeAlias name="De">
            <Reference refkey={serde.de.Deserializer} />
          </TypeAlias>
          <hbr />
          <FunctionDeclaration
            name="run"
            attributes={[<Attribute name={asyncTrait.macros.async_trait} />]}
          >
            let _ = {tokio.runtime.Runtime.new}();
          </FunctionDeclaration>
        </SourceFile>
      </CrateDirectory>
    </Output>,
  ).toRenderTo({
    "Cargo.toml": d`
      [package]
      name = "my_app"
      version = "0.1.0"
      edition = "2021"

      [dependencies]
      async-trait = "0.1"
      http_v1 = { version = "1.0", package = "http" }
      serde = { version = "1.0", features = ["derive", "std"] }
      tokio = { version = "1.40", features = ["rt", "rt-multi-thread"] }
    `,
    "src/lib.rs": d`
      use async_trait::async_trait;
      use http_v1::Request;
      use serde::{Deserialize, Serialize};
      use serde::de::Deserializer;
      use tokio::runtime::Runtime;

      #[derive(Debug, Serialize, Deserialize)]
      pub struct User {
          pub req: Request
      }
      type De = Deserializer;
      #[async_trait]
      fn run() {
          let _ = Runtime::new();
      }
    `,
  });

  // Verify conditional unmount cleans up per-symbol features via onCleanup.
  const showDerive = ref(true);
  const localSerde = createCrate({
    name: "serde",
    version: "1.0",
    modules: {
      Serialize: { kind: "trait", features: ["derive"] },
      Serializer: { kind: "trait" },
    },
  });

  const tree = renderTree(
    <Output>
      <CrateDirectory name="app" includeCargoToml>
        <SourceFile path="lib.rs">
          type S = {localSerde.Serializer};
          <Show when={showDerive.value}>
            <hbr />
            type D = {localSerde.Serialize};
          </Show>
        </SourceFile>
      </CrateDirectory>
    </Output>,
  );

  const before = printTree(tree);
  expect(before).toContain(
    'serde = { version = "1.0", features = ["derive"] }',
  );

  showDerive.value = false;
  const after = printTree(tree);
  expect(after).toContain('serde = "1.0"');
  expect(after).not.toContain("derive");
});

it("resolves enum variants, trait methods via AccessExpression, and associated constants", () => {
  const userRef = refkey();
  let resolvedDisplayName: string | undefined;

  function InspectSymbol() {
    resolvedDisplayName = std.fmt.Display[TO_SYMBOL]().name;
    return null;
  }

  expect(
    <Output>
      <CrateDirectory name="app" srcDir={null} includeCargoToml={false}>
        <SourceFile path="lib.rs">
          <InspectSymbol />
          <StructDeclaration name="User" pub refkey={userRef} />
          <hbr />
          <ImplBlock trait={std.fmt.Display} type={userRef}>
            <FunctionDeclaration
              name="fmt"
              receiver="&self"
              parameters={[
                {
                  name: "f",
                  type: (
                    <ReferenceType mutable>{std.fmt.Formatter}</ReferenceType>
                  ),
                },
              ]}
              returnType={std.fmt.Result}
            >
              {std.result.Result.Ok}(())
            </FunctionDeclaration>
          </ImplBlock>
          <hbr />
          <FunctionDeclaration name="demo">
            let _ = {std.option.Option.Some}(1);
            <hbr />
            let _ = {std.result.Result.Err}("oops");
            <hbr />
            let _ = {std.io.ErrorKind.NotFound};
            <hbr />
            let _ = {std.time.Duration.ZERO};
            <hbr />
            <AccessExpression>
              <AccessExpression.Part id="reader" />
              <AccessExpression.Part
                refkey={std.io.Read.read}
                args={["&mut buf"]}
              />
            </AccessExpression>
            ;
          </FunctionDeclaration>
        </SourceFile>
      </CrateDirectory>
    </Output>,
  ).toRenderTo({
    "lib.rs": d`
      use std::fmt::{Display, Formatter, Result};
      use std::io::{ErrorKind, Read};
      use std::time::Duration;

      pub struct User;
      impl Display for User {
          fn fmt(&self, f: &mut Formatter) -> Result {
              std::result::Result::Ok(())
          }
      }
      fn demo() {
          let _ = Option::Some(1);
          let _ = std::result::Result::Err("oops");
          let _ = ErrorKind::NotFound;
          let _ = Duration::ZERO;
          reader.read(&mut buf);
      }
    `,
  });

  expect(resolvedDisplayName).toBe("Display");
});

it("preserves re-export symbol identity and supports MemberDescriptor.type chained member access", () => {
  // Re-exported `std.collections.hash_map.HashMap` shares canonical identity with `std.collections.HashMap`
  expect(std.collections.hash_map.HashMap).toBe(std.collections.HashMap);

  const geom = createCrate({
    name: "geom",
    version: "0.2",
    modules: {
      Coord: {
        kind: "struct",
        members: {
          x: { kind: "field" },
        },
      },
      Point: {
        kind: "struct",
        members: {
          origin: { kind: "function", associated: true },
          pos: { kind: "field", type: () => geom.Coord },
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
  });

  const mapRef = refkey();
  const ptRef = refkey();

  expect(
    <Output>
      <CrateDirectory name="app" includeCargoToml>
        <SourceFile path="lib.rs">
          <FunctionDeclaration name="demo">
            <LetStatement
              name="map"
              mutable
              refkey={mapRef}
              type={code`${std.collections.HashMap}<String, i32>`}
              initializer={code`${std.collections.HashMap.new}()`}
            />
            <hbr />
            {memberRefkey(mapRef, std.collections.hash_map.HashMap.insert)}
            ("a".into(), 1);
            <hbr />
            let _ = {memberRefkey(mapRef, "len")}();
            <hbr />
            <LetStatement
              name="pt"
              refkey={ptRef}
              type={geom.Point}
              initializer={code`${geom.Point.origin}()`}
            />
            <hbr />
            let _ = {memberRefkey(ptRef, geom.Point.pos, geom.Coord.x)};
            <hbr />
            let _ = {memberRefkey(ptRef, "pos", "x")};
            <hbr />
            let _ = {memberRefkey(ptRef, geom.Point.distance)}();
            <hbr />
            let _ = {geom.Axis.X};
            <hbr />
            let _ ={" "}
            <StructExpression type={geom.Point}>
              <FieldInit name="pos">origin</FieldInit>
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

      [dependencies]
      geom = "0.2"
    `,
    "src/lib.rs": d`
      use std::collections::HashMap;

      use geom::{Axis, Point};

      fn demo() {
          let mut map: HashMap<String, i32> = HashMap::new();
          map.insert("a".into(), 1);
          let _ = map.len();
          let pt: Point = Point::origin();
          let _ = pt.pos.x;
          let _ = pt.pos.x;
          let _ = pt.distance();
          let _ = Axis::X;
          let _ = Point {
              pos: origin
          };
      }
    `,
  });

  // Referencing an instance method directly without an instance throws
  expect(() => {
    expect(
      <Output>
        <CrateDirectory name="app" srcDir={null} includeCargoToml={false}>
          <SourceFile path="lib.rs">
            let _ = {std.collections.HashMap.insert};
          </SourceFile>
        </CrateDirectory>
      </Output>,
    ).toRenderTo({});
  }).toThrow(/memberRefkey/);
});

it("registers and cleans up member Cargo features for gated inherent methods in AccessExpression", () => {
  const reqwest = createCrate({
    name: "reqwest",
    version: "0.12",
    modules: {
      Client: {
        kind: "struct",
        members: {
          new: { kind: "function", associated: true },
          json_request: { kind: "function", features: ["json"] },
        },
      },
    },
  });

  const showGatedCall = ref(true);
  const clientRef = refkey();

  const tree = renderTree(
    <Output>
      <CrateDirectory name="app" includeCargoToml>
        <SourceFile path="lib.rs">
          <FunctionDeclaration name="send">
            <LetStatement
              name="client"
              refkey={clientRef}
              type={reqwest.Client}
              initializer={code`${reqwest.Client.new}()`}
            />
            <Show when={showGatedCall.value}>
              <hbr />
              <AccessExpression>
                <AccessExpression.Part refkey={clientRef} />
                <AccessExpression.Part
                  refkey={reqwest.Client.json_request}
                  args={["payload"]}
                />
              </AccessExpression>
              ;
            </Show>
          </FunctionDeclaration>
        </SourceFile>
      </CrateDirectory>
    </Output>,
  );

  const before = printTree(tree);
  expect(before).toContain(
    'reqwest = { version = "0.12", features = ["json"] }',
  );
  expect(before).toContain("client.json_request(payload);");

  showGatedCall.value = false;
  const after = printTree(tree);
  expect(after).toContain('reqwest = "0.12"');
  expect(after).not.toContain('"json"');

  // Member-only AccessExpression chain (`id="client"` + `refkey={api.Client.send}`)
  // where `send` itself has no features still registers the crate dependency and
  // owner-type features, and cleans them up on unmount.
  const api = createCrate({
    name: "api_sdk",
    version: "2.0",
    features: ["runtime"],
    modules: {
      Client: {
        kind: "struct",
        features: ["http"],
        members: {
          send: { kind: "function" },
        },
      },
    },
  });

  const showMemberOnly = ref(true);
  const memberOnlyTree = renderTree(
    <Output>
      <CrateDirectory name="app" includeCargoToml>
        <SourceFile path="lib.rs">
          <FunctionDeclaration name="call">
            <Show when={showMemberOnly.value}>
              <AccessExpression>
                <AccessExpression.Part id="client" />
                <AccessExpression.Part refkey={api.Client.send} args />
              </AccessExpression>
              ;
            </Show>
          </FunctionDeclaration>
        </SourceFile>
      </CrateDirectory>
    </Output>,
  );

  const memberOnlyBefore = printTree(memberOnlyTree);
  expect(memberOnlyBefore).toContain(
    'api_sdk = { version = "2.0", features = ["http", "runtime"] }',
  );
  expect(memberOnlyBefore).toContain("client.send();");

  showMemberOnly.value = false;
  const memberOnlyAfter = printTree(memberOnlyTree);
  expect(memberOnlyAfter).not.toContain("api_sdk");
});

it("excludes nightly-only items and keeps std::panic accurate without core-only exports", () => {
  // Nightly/unstable APIs must be excluded across std, core, and alloc.
  expect("PhantomCovariant" in std.marker).toBe(false);
  expect("PhantomCovariant" in core.marker).toBe(false);
  expect("VaList" in core.ffi).toBe(false);
  expect("VaList" in std.ffi).toBe(false);
  expect("FormattingOptions" in alloc.fmt).toBe(false);
  expect("FormattingOptions" in std.fmt).toBe(false);
  expect("from_ptr_range" in alloc.slice).toBe(false);
  expect("SyncUnsafeCell" in std.cell).toBe(false);
  expect("ResumeTy" in std.future).toBe(false);
  expect("Pointee" in std.ptr).toBe(false);
  expect("get_cloned" in std.cell.Cell).toBe(false);
  expect("poison" in std.sync).toBe(false);

  // `std::panic::PanicMessage` is core-only; `std::panic::PanicInfo` aliases
  // `PanicHookInfo` (has `payload_as_str`, does NOT have `core`'s `message`).
  expect("PanicMessage" in std.panic).toBe(false);
  expect("PanicMessage" in core.panic).toBe(true);
  expect("message" in std.panic.PanicInfo).toBe(false);
  expect("payload_as_str" in std.panic.PanicInfo).toBe(true);
  expect("message" in core.panic.PanicInfo).toBe(true);
});

it("emits deduplicated crate-root extern crate alloc; across root and child modules without Cargo.toml entry", () => {
  expect(
    <Output>
      <CrateDirectory name="no_std_app" includeCargoToml>
        <SourceFile path="lib.rs" header="#![no_std]">
          type RootList = {alloc.vec.Vec};
        </SourceFile>
        <SourceFile path="helper.rs" pub>
          <FunctionDeclaration name="make" pub>
            let _: {alloc.vec.Vec} ={" "}
            <MacroCall
              name={alloc.macros.vec}
              delimiter="bracket"
              args={["1"]}
            />
            ;
          </FunctionDeclaration>
        </SourceFile>
      </CrateDirectory>
    </Output>,
  ).toRenderTo({
    "Cargo.toml": d`
      [package]
      name = "no_std_app"
      version = "0.1.0"
      edition = "2021"
    `,
    "src/lib.rs": d`
      #![no_std]

      extern crate alloc;

      pub mod helper;

      use alloc::vec::Vec;

      type RootList = Vec;
    `,
    "src/helper.rs": d`
      use alloc::vec;
      use alloc::vec::Vec;

      pub fn make() {
          let _: Vec = vec![1];
      }
    `,
  });

  // Referencing `alloc` ONLY from a child module still registers `extern crate alloc;`
  // at `lib.rs`, and unmounting the reference cleans it up via `onCleanup`.
  const showAlloc = ref(true);
  const tree = renderTree(
    <Output>
      <CrateDirectory name="no_std_child" includeCargoToml>
        <SourceFile path="lib.rs" />
        <SourceFile path="child.rs" pub>
          <Show when={showAlloc.value}>type Items = {alloc.vec.Vec};</Show>
        </SourceFile>
      </CrateDirectory>
    </Output>,
  );

  expect(printTree(tree)).toContain("extern crate alloc;");
  expect(printTree(tree)).not.toContain("[dependencies]");

  showAlloc.value = false;
  expect(printTree(tree)).not.toContain("extern crate alloc;");
});

it("renders std.macros.try and core.macros.try using Rust 2018+ raw identifier r#try", () => {
  expect(
    <Output>
      <CrateDirectory name="app" srcDir={null} includeCargoToml={false}>
        <SourceFile path="from_std.rs" pub>
          <FunctionDeclaration name="f">
            let _ = <MacroCall name={std.macros.try} args={["result"]} />;
          </FunctionDeclaration>
        </SourceFile>
        <SourceFile path="from_core.rs" pub>
          <FunctionDeclaration name="g">
            let _ = <MacroCall name={core.macros.try} args={["result"]} />;
          </FunctionDeclaration>
        </SourceFile>
      </CrateDirectory>
    </Output>,
  ).toRenderTo({
    "from_std.rs": d`
      use std::r#try;

      fn f() {
          let _ = r#try!(result);
      }
    `,
    "from_core.rs": d`
      use core::r#try;

      fn g() {
          let _ = r#try!(result);
      }
    `,
  });
});

it("registers extern crate alloc and renamed feature-gated dependencies for explicit UseStatement re-exports", () => {
  const httpV1 = createCrate({
    name: "http_v1",
    package: "http",
    version: "1.0",
    features: ["std"],
    modules: {
      Request: { kind: "struct", features: ["headers"] },
    },
  });

  expect(
    <Output>
      <CrateDirectory name="reexport_app" includeCargoToml>
        <SourceFile path="lib.rs" header="#![no_std]">
          <UseStatement pub refkey={alloc.vec.Vec} />
          <hbr />
          <UseStatement pub refkey={httpV1.Request} />
        </SourceFile>
      </CrateDirectory>
    </Output>,
  ).toRenderTo({
    "Cargo.toml": d`
      [package]
      name = "reexport_app"
      version = "0.1.0"
      edition = "2021"

      [dependencies]
      http_v1 = { version = "1.0", package = "http", features = ["headers", "std"] }
    `,
    "src/lib.rs": d`
      #![no_std]

      extern crate alloc;

      pub use alloc::vec::Vec;
      pub use http_v1::Request;
    `,
  });

  // Conditional unmount cleans up both `extern crate alloc;` and renamed dependency.
  const showReexports = ref(true);
  const tree = renderTree(
    <Output>
      <CrateDirectory name="reexport_cleanup" includeCargoToml>
        <SourceFile path="lib.rs">
          <Show when={showReexports.value}>
            <UseStatement pub refkey={alloc.vec.Vec} />
            <hbr />
            <UseStatement pub refkey={httpV1.Request} />
          </Show>
        </SourceFile>
      </CrateDirectory>
    </Output>,
  );

  const before = printTree(tree);
  expect(before).toContain("extern crate alloc;");
  expect(before).toContain(
    'http_v1 = { version = "1.0", package = "http", features = ["headers", "std"] }',
  );

  showReexports.value = false;
  const after = printTree(tree);
  expect(after).not.toContain("extern crate alloc;");
  expect(after).not.toContain("http_v1");
});

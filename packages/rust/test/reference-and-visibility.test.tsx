import {
  createSymbol,
  DeclarationContext,
  memberRefkey,
  Output,
  printTree,
  refkey,
  renderTree,
  Scope,
  takeSymbols,
  useContext,
} from "@alloy-js/core";
import { d } from "@alloy-js/core/testing";
import { expect, it } from "vitest";

import {
  BlockScope,
  CrateDirectory,
  createCrateScope,
  createEnumSymbol,
  createFieldSymbol,
  createFunctionScope,
  createGenericScope,
  createImplScope,
  createMethodSymbol,
  createModuleScope,
  createParameterSymbol,
  createStructSymbol,
  createTypeParameterSymbol,
  createVariableSymbol,
  createVariantSymbol,
  Declaration,
  LexicalScope,
  MemberDeclaration,
  MemberName,
  MemberScope,
  ModuleDirectory,
  Name,
  NamedTypeSymbol,
  rustNameConflictResolver,
  RustOutputSymbol,
  SourceFile,
  UseStatement,
} from "../src/index.js";

it("builds full crate-relative use paths between nested sibling submodules", () => {
  const fooRef = refkey();
  const deepRef = refkey();

  expect(
    <Output>
      <CrateDirectory name="my_crate" srcDir={null} includeCargoToml={false}>
        <SourceFile path="lib.rs" />
        <ModuleDirectory path="api" pub>
          <SourceFile path="mod.rs" />
          <SourceFile path="b.rs" pub>
            <Declaration name="Foo" nameKind="struct" pub refkey={fooRef}>
              struct <Name />;
            </Declaration>
          </SourceFile>
          <SourceFile path="a.rs" pub>
            type Alias = {fooRef};
            <hbr />
            type Deep = {deepRef};
          </SourceFile>
          <ModuleDirectory path="v1" pub>
            <SourceFile path="mod.rs" />
            <SourceFile path="types.rs" pub>
              <Declaration
                name="DeepItem"
                nameKind="struct"
                pub
                refkey={deepRef}
              >
                struct <Name />;
              </Declaration>
            </SourceFile>
          </ModuleDirectory>
        </ModuleDirectory>
      </CrateDirectory>
    </Output>,
  ).toRenderTo({
    "lib.rs": d`
      pub mod api;
    `,
    "api/mod.rs": d`
      pub mod a;
      pub mod b;
      pub mod v1;
    `,
    "api/b.rs": d`
      pub struct Foo;
    `,
    "api/a.rs": d`
      use crate::api::b::Foo;
      use crate::api::v1::types::DeepItem;

      type Alias = Foo;
      type Deep = DeepItem;
    `,
    "api/v1/mod.rs": d`
      pub mod types;
    `,
    "api/v1/types.rs": d`
      pub struct DeepItem;
    `,
  });
});

it("escapes keyword module identifiers in mod declarations and use paths while keeping filesystem paths", () => {
  const kwItemRef = refkey();
  const matchItemRef = refkey();

  expect(
    <Output>
      <CrateDirectory name="app" srcDir={null} includeCargoToml={false}>
        <SourceFile path="lib.rs">
          type A = {kwItemRef};
          <hbr />
          type B = {matchItemRef};
        </SourceFile>
        <SourceFile path="type.rs" pub>
          <Declaration name="Kind" nameKind="struct" pub refkey={kwItemRef}>
            struct <Name />;
          </Declaration>
        </SourceFile>
        <ModuleDirectory path="match" pub>
          <SourceFile path="mod.rs">
            <Declaration name="Arm" nameKind="struct" pub refkey={matchItemRef}>
              struct <Name />;
            </Declaration>
          </SourceFile>
        </ModuleDirectory>
      </CrateDirectory>
    </Output>,
  ).toRenderTo({
    "lib.rs": d`
      pub mod r#match;
      pub mod r#type;

      use crate::r#match::Arm;
      use crate::r#type::Kind;

      type A = Kind;
      type B = Arm;
    `,
    "type.rs": d`
      pub struct Kind;
    `,
    "match/mod.rs": d`
      pub struct Arm;
    `,
  });
});

it("preserves directory modules named lib, main, or mod in module paths", () => {
  const utilRef = refkey();

  expect(
    <Output>
      <CrateDirectory name="app" srcDir={null} includeCargoToml={false}>
        <SourceFile path="lib.rs">type U = {utilRef};</SourceFile>
        <ModuleDirectory path="lib" pub>
          <SourceFile path="mod.rs" />
          <SourceFile path="util.rs" pub>
            <Declaration name="Util" nameKind="struct" pub refkey={utilRef}>
              struct <Name />;
            </Declaration>
          </SourceFile>
        </ModuleDirectory>
      </CrateDirectory>
    </Output>,
  ).toRenderTo({
    "lib.rs": d`
      pub mod lib;

      use crate::lib::util::Util;

      type U = Util;
    `,
    "lib/mod.rs": d`
      pub mod util;
    `,
    "lib/util.rs": d`
      pub struct Util;
    `,
  });
});

it("enforces private visibility across modules while permitting descendants", () => {
  const secretRef = refkey();

  // Descendant module CAN access private parent item
  expect(
    <Output>
      <CrateDirectory name="app" srcDir={null} includeCargoToml={false}>
        <ModuleDirectory path="api" pub>
          <SourceFile path="mod.rs">
            <Declaration name="Secret" nameKind="struct" refkey={secretRef}>
              struct <Name />;
            </Declaration>
          </SourceFile>
          <SourceFile path="child.rs">type Inner = {secretRef};</SourceFile>
        </ModuleDirectory>
      </CrateDirectory>
    </Output>,
  ).toRenderTo({
    "api/mod.rs": d`
      mod child;

      struct Secret;
    `,
    "api/child.rs": d`
      use crate::api::Secret;

      type Inner = Secret;
    `,
  });

  // Sibling module CANNOT access private item
  const hiddenRef = refkey();
  expect(() => {
    expect(
      <Output>
        <CrateDirectory name="app" srcDir={null} includeCargoToml={false}>
          <SourceFile path="a.rs">
            <Declaration name="Hidden" nameKind="struct" refkey={hiddenRef}>
              struct <Name />;
            </Declaration>
          </SourceFile>
          <SourceFile path="b.rs">type Leak = {hiddenRef};</SourceFile>
        </CrateDirectory>
      </Output>,
    ).toRenderTo({});
  }).toThrow(/private or restricted/i);
});

it("enforces full-path ancestor module visibility for public items behind private modules", () => {
  // Internal: `pub struct Item` inside private `a::hidden` cannot be referenced from sibling `b`
  const internalHiddenRef = refkey();
  expect(() => {
    expect(
      <Output>
        <CrateDirectory name="app" srcDir={null} includeCargoToml={false}>
          <ModuleDirectory path="a" pub>
            <SourceFile path="hidden.rs">
              <Declaration
                name="Item"
                nameKind="struct"
                pub
                refkey={internalHiddenRef}
              >
                struct <Name />;
              </Declaration>
            </SourceFile>
          </ModuleDirectory>
          <SourceFile path="b.rs">type Leak = {internalHiddenRef};</SourceFile>
        </CrateDirectory>
      </Output>,
    ).toRenderTo({});
  }).toThrow(/private or restricted module/i);

  // Cross-crate: `pub struct Item` inside private `dep::hidden` cannot be referenced externally
  const externalHiddenRef = refkey();
  expect(() => {
    expect(
      <Output>
        <CrateDirectory
          name="dep"
          path="dep"
          srcDir={null}
          includeCargoToml={false}
        >
          <SourceFile path="hidden.rs">
            <Declaration
              name="Item"
              nameKind="struct"
              pub
              refkey={externalHiddenRef}
            >
              struct <Name />;
            </Declaration>
          </SourceFile>
        </CrateDirectory>
        <CrateDirectory
          name="consumer"
          path="consumer"
          srcDir={null}
          includeCargoToml={false}
        >
          <SourceFile path="lib.rs">
            type Leak = {externalHiddenRef};
          </SourceFile>
        </CrateDirectory>
      </Output>,
    ).toRenderTo({});
  }).toThrow(/non-public module/i);
});

it("enforces pub(super) to the parent module subtree", () => {
  const internalRef = refkey();

  // Sibling under same parent `api` CAN access pub(super)
  expect(
    <Output>
      <CrateDirectory name="app" srcDir={null} includeCargoToml={false}>
        <ModuleDirectory path="api" pub>
          <SourceFile path="mod.rs" />
          <SourceFile path="internal.rs">
            <Declaration
              name="Helper"
              nameKind="struct"
              pub="super"
              refkey={internalRef}
            >
              struct <Name />;
            </Declaration>
          </SourceFile>
          <SourceFile path="public.rs" pub>
            type UseHelper = {internalRef};
          </SourceFile>
        </ModuleDirectory>
      </CrateDirectory>
    </Output>,
  ).toRenderTo({
    "api/mod.rs": d`
      mod internal;
      pub mod public;
    `,
    "api/internal.rs": d`
      pub(super) struct Helper;
    `,
    "api/public.rs": d`
      use crate::api::internal::Helper;

      type UseHelper = Helper;
    `,
  });

  // Module outside `api` CANNOT access pub(super) in `api::internal`
  const outsideRef = refkey();
  expect(() => {
    expect(
      <Output>
        <CrateDirectory name="app" srcDir={null} includeCargoToml={false}>
          <ModuleDirectory path="api" pub>
            <SourceFile path="internal.rs">
              <Declaration
                name="Helper"
                nameKind="struct"
                pub="super"
                refkey={outsideRef}
              >
                struct <Name />;
              </Declaration>
            </SourceFile>
          </ModuleDirectory>
          <SourceFile path="other.rs">type Leak = {outsideRef};</SourceFile>
        </CrateDirectory>
      </Output>,
    ).toRenderTo({});
  }).toThrow(/private or restricted/i);
});

it("supports pub={{ in: pathOrRefkey }} and validates ancestor modules", () => {
  const apiModRef = refkey();
  const helperRef = refkey();
  const strRestrictedRef = refkey();

  // Allowed inside crate::api subtree with both string path and reactive Refkey
  expect(
    <Output>
      <CrateDirectory name="app" srcDir={null} includeCargoToml={false}>
        <ModuleDirectory path="api" pub refkey={apiModRef}>
          <ModuleDirectory path="v1">
            <SourceFile path="internal.rs" pub="super">
              <Declaration
                name="Internal"
                nameKind="struct"
                pub={{ in: apiModRef }}
                refkey={helperRef}
              >
                struct <Name />;
              </Declaration>
              <hbr />
              <Declaration
                name="StringScoped"
                nameKind="struct"
                pub={{ in: "crate::api" }}
                refkey={strRestrictedRef}
              >
                struct <Name />;
              </Declaration>
            </SourceFile>
          </ModuleDirectory>
          <SourceFile path="client.rs" pub>
            type Used = {helperRef};
            <hbr />
            type AlsoUsed = {strRestrictedRef};
          </SourceFile>
        </ModuleDirectory>
      </CrateDirectory>
    </Output>,
  ).toRenderTo({
    "api/v1/internal.rs": d`
      pub(in crate::api) struct Internal;
      pub(in crate::api) struct StringScoped;
    `,
    "api/client.rs": d`
      use crate::api::v1::internal::{Internal, StringScoped};

      type Used = Internal;
      type AlsoUsed = StringScoped;
    `,
  });

  // Rejected outside crate::api subtree
  const apiModRef2 = refkey();
  const restrictedRef = refkey();
  expect(() => {
    expect(
      <Output>
        <CrateDirectory name="app" srcDir={null} includeCargoToml={false}>
          <ModuleDirectory path="api" pub refkey={apiModRef2}>
            <ModuleDirectory path="v1">
              <SourceFile path="internal.rs" pub="super">
                <Declaration
                  name="Internal"
                  nameKind="struct"
                  pub={{ in: apiModRef2 }}
                  refkey={restrictedRef}
                >
                  struct <Name />;
                </Declaration>
              </SourceFile>
            </ModuleDirectory>
          </ModuleDirectory>
          <SourceFile path="outside.rs">
            type Leak = {restrictedRef};
          </SourceFile>
        </CrateDirectory>
      </Output>,
    ).toRenderTo({});
  }).toThrow(/private or restricted/i);

  // Throws if pub={{ in: ... }} does not name an ancestor of the declaring module
  expect(() => {
    expect(
      <Output>
        <CrateDirectory name="app" srcDir={null} includeCargoToml={false}>
          <SourceFile path="a.rs" pub>
            <Declaration
              name="Invalid"
              nameKind="struct"
              pub={{ in: "crate::unrelated" }}
            >
              struct <Name />;
            </Declaration>
          </SourceFile>
        </CrateDirectory>
      </Output>,
    ).toRenderTo({});
  }).toThrow(/must name an ancestor module/i);

  // Normalizes non-raw keyword modules (`crate` -> `crate_`) consistently in
  // both `pub={{ in: refkey }}` and `pub={{ in: "crate::crate_" }}` validation & checks
  const crateModRef = refkey();
  const kwRefkeyItem = refkey();
  const kwStringItem = refkey();

  expect(
    <Output>
      <CrateDirectory name="app" srcDir={null} includeCargoToml={false}>
        <ModuleDirectory path="crate" pub refkey={crateModRef}>
          <ModuleDirectory path="inner" pub>
            <SourceFile path="items.rs" pub="super">
              <Declaration
                name="ViaRefkey"
                nameKind="struct"
                pub={{ in: crateModRef }}
                refkey={kwRefkeyItem}
              >
                struct <Name />;
              </Declaration>
              <hbr />
              <Declaration
                name="ViaString"
                nameKind="struct"
                pub={{ in: "crate::crate_" }}
                refkey={kwStringItem}
              >
                struct <Name />;
              </Declaration>
            </SourceFile>
          </ModuleDirectory>
          <SourceFile path="sibling.rs" pub>
            type A = {kwRefkeyItem};
            <hbr />
            type B = {kwStringItem};
          </SourceFile>
        </ModuleDirectory>
      </CrateDirectory>
    </Output>,
  ).toRenderTo({
    "crate/inner/items.rs": d`
      pub(in crate::crate_) struct ViaRefkey;
      pub(in crate::crate_) struct ViaString;
    `,
    "crate/sibling.rs": d`
      use crate::crate_::inner::items::{ViaRefkey, ViaString};

      type A = ViaRefkey;
      type B = ViaString;
    `,
  });

  // Still rejects access to `pub(in crate::crate_)` from outside `crate_`
  const crateModRef2 = refkey();
  const outsideBlockedRef = refkey();
  expect(() => {
    expect(
      <Output>
        <CrateDirectory name="app" srcDir={null} includeCargoToml={false}>
          <ModuleDirectory path="crate" pub refkey={crateModRef2}>
            <SourceFile path="inner.rs" pub>
              <Declaration
                name="Scoped"
                nameKind="struct"
                pub={{ in: crateModRef2 }}
                refkey={outsideBlockedRef}
              >
                struct <Name />;
              </Declaration>
            </SourceFile>
          </ModuleDirectory>
          <SourceFile path="outside.rs">
            type Leak = {outsideBlockedRef};
          </SourceFile>
        </CrateDirectory>
      </Output>,
    ).toRenderTo({});
  }).toThrow(/private or restricted/i);
});

it("enforces pub(crate) within the same crate and normalizes hyphenated external crate names", () => {
  const crateOnlyRef = refkey();

  expect(
    <Output>
      <CrateDirectory name="app" srcDir={null} includeCargoToml={false}>
        <SourceFile path="a.rs">
          <Declaration
            name="InternalCfg"
            nameKind="struct"
            pub="crate"
            refkey={crateOnlyRef}
          >
            struct <Name />;
          </Declaration>
        </SourceFile>
        <SourceFile path="b.rs">type Cfg = {crateOnlyRef};</SourceFile>
      </CrateDirectory>
    </Output>,
  ).toRenderTo({
    "a.rs": d`
      pub(crate) struct InternalCfg;
    `,
    "b.rs": d`
      use crate::a::InternalCfg;

      type Cfg = InternalCfg;
    `,
  });

  // Hyphenated external crate name: Cargo.toml keeps `my-lib`, Rust `use` emits `my_lib::...`
  const extWidgetRef = refkey();
  expect(
    <Output>
      <CrateDirectory
        name="my-lib"
        version="0.4.0"
        path="vendor/my-lib"
        includeCargoToml={false}
      >
        <SourceFile path="lib.rs">
          <Declaration
            name="Widget"
            nameKind="struct"
            pub
            refkey={extWidgetRef}
          >
            struct <Name />;
          </Declaration>
        </SourceFile>
      </CrateDirectory>
      <CrateDirectory name="consumer" path="consumer">
        <SourceFile path="lib.rs">type W = {extWidgetRef};</SourceFile>
      </CrateDirectory>
    </Output>,
  ).toRenderTo({
    "vendor/my-lib/src/lib.rs": d`
      pub struct Widget;
    `,
    "consumer/Cargo.toml": d`
      [package]
      name = "consumer"
      version = "0.1.0"
      edition = "2021"

      [dependencies]
      my-lib = "0.4.0"
    `,
    "consumer/src/lib.rs": d`
      use my_lib::Widget;

      type W = Widget;
    `,
  });

  const externalCrateOnlyRef = refkey();
  expect(() => {
    expect(
      <Output>
        <CrateDirectory
          name="crate_a"
          path="crate_a"
          srcDir={null}
          includeCargoToml={false}
        >
          <SourceFile path="lib.rs">
            <Declaration
              name="InternalCfg"
              nameKind="struct"
              pub="crate"
              refkey={externalCrateOnlyRef}
            >
              struct <Name />;
            </Declaration>
          </SourceFile>
        </CrateDirectory>
        <CrateDirectory
          name="crate_b"
          path="crate_b"
          srcDir={null}
          includeCargoToml={false}
        >
          <SourceFile path="lib.rs">
            type Leak = {externalCrateOnlyRef};
          </SourceFile>
        </CrateDirectory>
      </Output>,
    ).toRenderTo({});
  }).toThrow(/non-public symbol/i);
});

it("handles edition-aware preludes, core vs std, nested non-prelude paths, and prelude shadowing", () => {
  const stdFutureRef = refkey();
  const stdResultRef = refkey();
  const stdDropRef = refkey();
  const stdIoResultRef = refkey();
  const stdNestedResultRef = refkey();
  const coreBoxRef = refkey();
  const localResultRef = refkey();

  function StdAndCoreRegistration() {
    const stdCrate = createCrateScope("std", undefined, { builtin: true });
    const futureMod = createModuleScope("future", stdCrate);
    createSymbol(RustOutputSymbol, "Future", futureMod.types, {
      binder: stdCrate.binder,
      refkeys: stdFutureRef,
      symbolKind: "trait",
      visibility: "pub",
    });
    const resultMod = createModuleScope("result", stdCrate);
    createSymbol(RustOutputSymbol, "Result", resultMod.types, {
      binder: stdCrate.binder,
      refkeys: stdResultRef,
      symbolKind: "enum",
      visibility: "pub",
    });
    // Nested std::result::sub::Result is NOT in prelude
    const nestedSubMod = createModuleScope("sub", resultMod);
    createSymbol(RustOutputSymbol, "Result", nestedSubMod.types, {
      binder: stdCrate.binder,
      refkeys: stdNestedResultRef,
      symbolKind: "type-alias",
      visibility: "pub",
    });
    const memMod = createModuleScope("mem", stdCrate);
    createSymbol(RustOutputSymbol, "drop", memMod.values, {
      binder: stdCrate.binder,
      refkeys: stdDropRef,
      symbolKind: "function",
      visibility: "pub",
    });
    const ioMod = createModuleScope("io", stdCrate);
    createSymbol(RustOutputSymbol, "Result", ioMod.types, {
      binder: stdCrate.binder,
      refkeys: stdIoResultRef,
      symbolKind: "type-alias",
      visibility: "pub",
    });

    // `core::boxed::Box` is NOT in core prelude (Box is std/alloc only)
    const coreCrate = createCrateScope("core", undefined, { builtin: true });
    const boxedMod = createModuleScope("boxed", coreCrate);
    createSymbol(RustOutputSymbol, "Box", boxedMod.types, {
      binder: coreCrate.binder,
      refkeys: coreBoxRef,
      symbolKind: "struct",
      visibility: "pub",
    });
    return null;
  }

  // Edition 2021: std::future::Future is NOT in prelude; std::mem::drop IS in prelude;
  // core::boxed::Box and std::result::sub::Result are NOT in prelude.
  expect(
    <Output>
      <StdAndCoreRegistration />
      <CrateDirectory
        name="app"
        edition="2021"
        srcDir={null}
        includeCargoToml={false}
      >
        <SourceFile path="lib.rs">
          type F = dyn {stdFutureRef};
          <hbr />
          type B = {coreBoxRef};
          <hbr />
          type Nested = {stdNestedResultRef};
          <hbr />
          fn clean() {"{"} {stdDropRef}(()); {"}"}
        </SourceFile>
      </CrateDirectory>
    </Output>,
  ).toRenderTo({
    "lib.rs": d`
      use core::boxed::Box;
      use std::future::Future;
      use std::result::sub::Result;

      type F = dyn Future;
      type B = Box;
      type Nested = Result;
      fn clean() { drop(()); }
    `,
  });

  // Edition 2024: std::future::Future IS in prelude -> omitted from `use` statements
  expect(
    <Output>
      <StdAndCoreRegistration />
      <CrateDirectory
        name="app"
        edition="2024"
        srcDir={null}
        includeCargoToml={false}
      >
        <SourceFile path="lib.rs">type F = dyn {stdFutureRef};</SourceFile>
      </CrateDirectory>
    </Output>,
  ).toRenderTo({
    "lib.rs": d`
      type F = dyn Future;
    `,
  });

  // Prelude shadowing: forward local `type Result` AND imported `std::io::Result`
  // both cause `std::result::Result` to emit its fully qualified path!
  expect(
    <Output>
      <StdAndCoreRegistration />
      <CrateDirectory
        name="app"
        edition="2021"
        srcDir={null}
        includeCargoToml={false}
      >
        <SourceFile path="forward_shadow.rs">
          type StdRes = {stdResultRef};
          <hbr />
          type LocalRes = {localResultRef};
          <hbr />
          <Declaration
            name="Result"
            nameKind="type-alias"
            pub
            refkey={localResultRef}
          >
            type <Name /> = ();
          </Declaration>
        </SourceFile>
        <SourceFile path="import_shadow.rs">
          type IoRes = {stdIoResultRef};
          <hbr />
          type StdRes = {stdResultRef};
        </SourceFile>
        <SourceFile path="explicit_use_shadow.rs">
          <UseStatement path="std::fmt" symbol="Result" />
          <hbr />
          type StdRes = {stdResultRef};
        </SourceFile>
      </CrateDirectory>
    </Output>,
  ).toRenderTo({
    "forward_shadow.rs": d`
      type StdRes = std::result::Result;
      type LocalRes = Result;
      pub type Result = ();
    `,
    "import_shadow.rs": d`
      use std::io::Result;

      type IoRes = Result;
      type StdRes = std::result::Result;
    `,
    "explicit_use_shadow.rs": d`
      use std::fmt::Result;
      type StdRes = std::result::Result;
    `,
  });

  // Third-party crate `anyhow::Result` MUST still emit `use` and Cargo dependency
  const anyhowResultRef = refkey();
  expect(
    <Output>
      <CrateDirectory
        name="anyhow"
        version="1.0"
        path="vendor/anyhow"
        srcDir={null}
        includeCargoToml={false}
      >
        <SourceFile path="lib.rs">
          <Declaration
            name="Result"
            nameKind="type-alias"
            pub
            refkey={anyhowResultRef}
          >
            type <Name /> = ();
          </Declaration>
        </SourceFile>
      </CrateDirectory>
      <CrateDirectory name="app" path="app" srcDir={null}>
        <SourceFile path="lib.rs">type A = {anyhowResultRef};</SourceFile>
      </CrateDirectory>
    </Output>,
  ).toRenderTo({
    "vendor/anyhow/lib.rs": d`
      pub type Result = ();
    `,
    "app/Cargo.toml": d`
      [package]
      name = "app"
      version = "0.1.0"
      edition = "2021"

      [lib]
      path = "lib.rs"

      [dependencies]
      anyhow = "1.0"
    `,
    "app/lib.rs": d`
      use anyhow::Result;

      type A = Result;
    `,
  });
});

it("renders generic type parameters as bare T (never Foo::T) and blocks external access", () => {
  const tRef = refkey();

  function GenericStruct() {
    const structSym = createStructSymbol("Boxed", { pub: true });
    const genScope = createGenericScope("Boxed generics");

    return (
      <Declaration symbol={structSym}>
        <Scope value={genScope}>
          {() => {
            const tSym = createTypeParameterSymbol("T", { refkeys: tRef });
            return (
              <>
                struct <Name />
                &lt;{tSym.name}&gt; {"{"}
                <MemberScope ownerSymbol={structSym}>
                  <hbr />
                  {"    "}
                  <MemberDeclaration name="value" nameKind="field" pub>
                    <MemberName />: {tRef},
                  </MemberDeclaration>
                </MemberScope>
                <hbr />
                {"}"}
              </>
            );
          }}
        </Scope>
      </Declaration>
    );
  }

  expect(
    <Output>
      <SourceFile path="lib.rs">
        <GenericStruct />
      </SourceFile>
    </Output>,
  ).toRenderTo(d`
    pub struct Boxed<T> {
        pub value: T,
    }
  `);

  // Referencing T from outside RustGenericScope throws
  const leakedTRef = refkey();
  expect(() => {
    expect(
      <Output>
        <SourceFile path="lib.rs">
          <Scope value={createGenericScope("G")}>
            {() => {
              createTypeParameterSymbol("T", { refkeys: leakedTRef });
              return null;
            }}
          </Scope>
          type Bad = {leakedTRef};
        </SourceFile>
      </Output>,
    ).toRenderTo("");
  }).toThrow(/outside its enclosing lexical scope/i);
});

it("resolves Self:: inside impl/trait, value-level vs type-level memberRefkey, and enforces member visibility", () => {
  const userRef = refkey();
  const nameFieldRef = refkey();
  const secretFieldRef = refkey();
  const newMethodRef = refkey();
  const greetMethodRef = refkey();
  const colorRef = refkey();
  const redVariantRef = refkey();
  const userVarRef = refkey();

  let capturedUserSym: NamedTypeSymbol;

  function ModelsFile() {
    const userSym = createStructSymbol("User", { pub: true, refkeys: userRef });
    capturedUserSym = userSym;
    const colorSym = createEnumSymbol("Color", {
      pub: true,
      refkeys: colorRef,
    });
    const implScope = createImplScope(userSym);

    return (
      <>
        <Declaration symbol={userSym}>
          struct <Name /> {"{"}
          <MemberScope ownerSymbol={userSym}>
            {() => {
              const nameSym = createFieldSymbol("name", {
                pub: true,
                refkeys: nameFieldRef,
              });
              const secretSym = createFieldSymbol("secret", {
                refkeys: secretFieldRef,
              });
              return (
                <>
                  <hbr />
                  {"    "}
                  <MemberDeclaration symbol={nameSym}>
                    <MemberName />: String,
                  </MemberDeclaration>
                  <hbr />
                  {"    "}
                  <MemberDeclaration symbol={secretSym}>
                    <MemberName />: String,
                  </MemberDeclaration>
                </>
              );
            }}
          </MemberScope>
          <hbr />
          {"}"}
        </Declaration>
        <hbr />
        <MemberScope value={implScope}>
          {() => {
            const newSym = createMethodSymbol("new", {
              pub: true,
              refkeys: newMethodRef,
            });
            const greetSym = createMethodSymbol("greet", {
              pub: true,
              receiverType: "&self",
              refkeys: greetMethodRef,
            });
            return (
              <>
                impl User {"{"}
                <hbr />
                {"    "}
                <MemberDeclaration symbol={newSym}>
                  fn <MemberName />
                  () {"{}"}
                </MemberDeclaration>
                <hbr />
                {"    "}
                <MemberDeclaration symbol={greetSym}>
                  fn <MemberName />
                  (&amp;self) {"{"} let _ = {nameFieldRef}; let _ ={" "}
                  {newMethodRef}(); {"}"}
                </MemberDeclaration>
                <hbr />
                {"}"}
              </>
            );
          }}
        </MemberScope>
        <hbr />
        <Declaration symbol={colorSym}>
          enum <Name /> {"{"}
          <MemberScope ownerSymbol={colorSym}>
            {() => {
              const redSym = createVariantSymbol("Red", {
                refkeys: redVariantRef,
              });
              return (
                <>
                  <hbr />
                  {"    "}
                  <MemberDeclaration symbol={redSym}>
                    <MemberName />,
                  </MemberDeclaration>
                </>
              );
            }}
          </MemberScope>
          <hbr />
          {"}"}
        </Declaration>
      </>
    );
  }

  function MainBody() {
    const userVar = createVariableSymbol("user", {
      refkeys: userVarRef,
      type: capturedUserSym,
    });
    return (
      <>
        fn main() {"{"}
        <hbr />
        {"    "}let {userVar.name} = {memberRefkey(userRef, newMethodRef)}();
        <hbr />
        {"    "}let _ = {memberRefkey(userVarRef, nameFieldRef)};
        <hbr />
        {"    "}let _ = {memberRefkey(userVarRef, greetMethodRef)}();
        <hbr />
        {"    "}let _ = {memberRefkey(userRef, greetMethodRef)}(&amp;
        {userVarRef});
        <hbr />
        {"    "}let _ = {memberRefkey(colorRef, redVariantRef)};
        <hbr />
        {"}"}
      </>
    );
  }

  expect(
    <Output>
      <CrateDirectory name="app" srcDir={null} includeCargoToml={false}>
        <SourceFile path="models.rs" pub>
          <ModelsFile />
        </SourceFile>
        <SourceFile path="lib.rs">
          <LexicalScope>
            <MainBody />
          </LexicalScope>
        </SourceFile>
      </CrateDirectory>
    </Output>,
  ).toRenderTo({
    "models.rs": d`
      pub struct User {
          pub name: String,
          secret: String,
      }
      impl User {
          pub fn new() {}
          pub fn greet(&self) { let _ = self.name; let _ = Self::new(); }
      }
      pub enum Color {
          Red,
      }
    `,
    "lib.rs": d`
      pub mod models;

      use crate::models::{Color, User};

      fn main() {
          let user = User::new();
          let _ = user.name;
          let _ = user.greet();
          let _ = User::greet(&user);
          let _ = Color::Red;
      }
    `,
  });

  // Type-level field access (`User.name` without an instance) MUST throw
  expect(() => {
    expect(
      <Output>
        <CrateDirectory name="app" srcDir={null} includeCargoToml={false}>
          <SourceFile path="models.rs" pub>
            <ModelsFile />
          </SourceFile>
          <SourceFile path="lib.rs">
            let _ = {memberRefkey(userRef, nameFieldRef)};
          </SourceFile>
        </CrateDirectory>
      </Output>,
    ).toRenderTo({});
  }).toThrow(/without an instance value/i);

  // Accessing private field on an instance from another module MUST throw
  expect(() => {
    expect(
      <Output>
        <CrateDirectory name="app" srcDir={null} includeCargoToml={false}>
          <SourceFile path="models.rs" pub>
            <ModelsFile />
          </SourceFile>
          <SourceFile path="lib.rs">
            <LexicalScope>
              {() => {
                const vRef = refkey();
                createVariableSymbol("u", {
                  refkeys: vRef,
                  type: capturedUserSym,
                });
                return <>let _ = {memberRefkey(vRef, secretFieldRef)};</>;
              }}
            </LexicalScope>
          </SourceFile>
        </CrateDirectory>
      </Output>,
    ).toRenderTo({});
  }).toThrow(/private or restricted member/i);
});

it("rejects referencing a local variable outside its lexical scope", () => {
  const localRef = refkey();

  expect(() => {
    expect(
      <Output>
        <SourceFile path="lib.rs">
          <LexicalScope>
            <Declaration name="x" refkey={localRef}>
              let <Name /> = 1;
            </Declaration>
          </LexicalScope>
          <hbr />
          {localRef}
        </SourceFile>
      </Output>,
    ).toRenderTo("");
  }).toThrow(/outside its enclosing lexical scope/i);
});

it("emits the resolved member symbol on multi-hop typed value member chains", () => {
  const addrRef = refkey();
  const cityFieldRef = refkey();
  const userRef = refkey();
  const addrFieldRef = refkey();
  const userVarRef = refkey();
  let capturedUserSym: NamedTypeSymbol;
  let takenNames: string[] = [];

  function ModelsFile() {
    const addrSym = createStructSymbol("Address", {
      pub: true,
      refkeys: addrRef,
    });
    const userSym = createStructSymbol("User", { pub: true, refkeys: userRef });
    capturedUserSym = userSym;

    return (
      <>
        <Declaration symbol={addrSym}>
          struct <Name /> {"{"}
          <MemberScope ownerSymbol={addrSym}>
            <MemberDeclaration
              name="city"
              nameKind="field"
              pub
              refkey={cityFieldRef}
            >
              {" "}
              <MemberName />: String{" "}
            </MemberDeclaration>
          </MemberScope>
          {"}"}
        </Declaration>
        <hbr />
        <Declaration symbol={userSym}>
          struct <Name /> {"{"}
          <MemberScope ownerSymbol={userSym}>
            {() => {
              const addrField = createFieldSymbol("address", {
                pub: true,
                refkeys: addrFieldRef,
                type: addrSym,
              });
              return (
                <MemberDeclaration symbol={addrField}>
                  {" "}
                  <MemberName />: Address{" "}
                </MemberDeclaration>
              );
            }}
          </MemberScope>
          {"}"}
        </Declaration>
      </>
    );
  }

  function CaptureMemberRef() {
    createVariableSymbol("user", {
      refkeys: userVarRef,
      type: capturedUserSym,
    });
    const symbols = takeSymbols();
    return (
      <>
        {memberRefkey(userVarRef, addrFieldRef, cityFieldRef)}
        {() => {
          takenNames = [...symbols].map((s) => s.name);
          return null;
        }}
      </>
    );
  }

  expect(
    <Output>
      <CrateDirectory name="app" srcDir={null} includeCargoToml={false}>
        <SourceFile path="models.rs" pub>
          <ModelsFile />
        </SourceFile>
        <SourceFile path="lib.rs">
          <LexicalScope>
            <CaptureMemberRef />
          </LexicalScope>
        </SourceFile>
      </CrateDirectory>
    </Output>,
  ).toRenderTo({
    "models.rs": d`
      pub struct Address {pub  city: String }
      pub struct User {pub  address: Address }
    `,
    "lib.rs": d`
      pub mod models;

      user.address.city
    `,
  });

  expect(takenNames).toEqual(["city"]);
});

it("enforces member visibility for crate-root symbols and trait method visibility inheritance", () => {
  const secretRef = refkey();
  const tokenFieldRef = refkey();
  let capturedSecretSym: NamedTypeSymbol;

  function ExternalCrateRootStruct() {
    const extCrate = createCrateScope("ext_crate", "1.0");
    const secretSym = createSymbol(
      NamedTypeSymbol,
      "Secret",
      extCrate.types,
      "struct",
      {
        binder: extCrate.binder,
        refkeys: secretRef,
        symbolKind: "struct",
        visibility: "pub",
      },
    );
    capturedSecretSym = secretSym;
    createSymbol(RustOutputSymbol, "token", secretSym.fields, {
      binder: extCrate.binder,
      refkeys: tokenFieldRef,
      symbolKind: "field",
      visibility: undefined,
    });
    return null;
  }

  expect(() => {
    expect(
      <Output>
        <ExternalCrateRootStruct />
        <CrateDirectory name="app" srcDir={null} includeCargoToml={false}>
          <SourceFile path="lib.rs">
            <LexicalScope>
              {() => {
                const sRef = refkey();
                createVariableSymbol("s", {
                  refkeys: sRef,
                  type: capturedSecretSym,
                });
                return <>let _ = {memberRefkey(sRef, tokenFieldRef)};</>;
              }}
            </LexicalScope>
          </SourceFile>
        </CrateDirectory>
      </Output>,
    ).toRenderTo({});
  }).toThrow(/private or restricted member/i);

  // Trait declared via inline <Declaration nameKind="trait"> creates NamedTypeSymbol("trait")
  // so its methods inherit the trait's visibility across modules.
  const runnerRef = refkey();
  const runRef = refkey();

  function TraitMembers() {
    const traitSym = useContext(DeclarationContext) as NamedTypeSymbol;
    return (
      <MemberScope ownerSymbol={traitSym}>
        <MemberDeclaration name="run" nameKind="method" refkey={runRef}>
          fn <MemberName />
          ();
        </MemberDeclaration>
      </MemberScope>
    );
  }

  expect(
    <Output>
      <CrateDirectory name="app" srcDir={null} includeCargoToml={false}>
        <SourceFile path="traits.rs" pub>
          <Declaration name="Runner" nameKind="trait" pub refkey={runnerRef}>
            trait <Name /> {"{"} <TraitMembers /> {"}"}
          </Declaration>
        </SourceFile>
        <SourceFile path="lib.rs">
          fn go() {"{"} {memberRefkey(runnerRef, runRef)}(); {"}"}
        </SourceFile>
      </CrateDirectory>
    </Output>,
  ).toRenderTo({
    "traits.rs": d`
      pub trait Runner { fn run(); }
    `,
    "lib.rs": d`
      pub mod traits;

      use crate::traits::Runner;

      fn go() { Runner::run(); }
    `,
  });
});

it("enforces visibility and member restrictions in refkey-driven UseStatement and supports variant imports", () => {
  // Rejects private item
  const privRef = refkey();
  expect(() => {
    expect(
      <Output>
        <CrateDirectory name="app" srcDir={null} includeCargoToml={false}>
          <SourceFile path="secret.rs" pub>
            <Declaration name="Hidden" nameKind="struct" refkey={privRef}>
              struct <Name />;
            </Declaration>
          </SourceFile>
          <SourceFile path="lib.rs">
            <UseStatement pub refkey={privRef} />
          </SourceFile>
        </CrateDirectory>
      </Output>,
    ).toRenderTo({});
  }).toThrow(/private or restricted/i);

  // Rejects public item inside private ancestor module
  const behindPrivModRef = refkey();
  expect(() => {
    expect(
      <Output>
        <CrateDirectory name="app" srcDir={null} includeCargoToml={false}>
          <ModuleDirectory path="a" pub>
            <SourceFile path="hidden.rs">
              <Declaration
                name="Item"
                nameKind="struct"
                pub
                refkey={behindPrivModRef}
              >
                struct <Name />;
              </Declaration>
            </SourceFile>
          </ModuleDirectory>
          <SourceFile path="b.rs">
            <UseStatement pub refkey={behindPrivModRef} />
          </SourceFile>
        </CrateDirectory>
      </Output>,
    ).toRenderTo({});
  }).toThrow(/private or restricted module/i);

  // Supports importing & re-exporting an enum variant via memberRefkey
  const colorRef = refkey();
  const redRef = refkey();
  const reexportedRedRef = refkey();

  function ColorFile() {
    const colorSym = createEnumSymbol("Color", {
      pub: true,
      refkeys: colorRef,
    });
    return (
      <Declaration symbol={colorSym}>
        enum <Name /> {"{"}
        <MemberScope ownerSymbol={colorSym}>
          {" "}
          <MemberDeclaration name="Red" nameKind="enum-variant" refkey={redRef}>
            <MemberName />,
          </MemberDeclaration>{" "}
        </MemberScope>
        {"}"}
      </Declaration>
    );
  }

  expect(
    <Output>
      <CrateDirectory name="app" srcDir={null} includeCargoToml={false}>
        <SourceFile path="models.rs" pub>
          <ColorFile />
        </SourceFile>
        <SourceFile path="api.rs" pub>
          <UseStatement
            pub
            refkey={memberRefkey(colorRef, redRef)}
            reexportRefkey={reexportedRedRef}
          />
        </SourceFile>
        <SourceFile path="lib.rs">
          const C: () = {"{"} let _ = {reexportedRedRef}; {"}"};
        </SourceFile>
      </CrateDirectory>
    </Output>,
  ).toRenderTo({
    "models.rs": d`
      pub enum Color { Red, }
    `,
    "api.rs": d`
      pub use crate::models::Color::Red;
    `,
    "lib.rs": d`
      pub mod api;
      pub mod models;

      use crate::api::Red;

      const C: () = { let _ = Red; };
    `,
  });

  // Rejects importing a function parameter with `use`
  const paramRef = refkey();
  expect(() => {
    expect(
      <Output>
        <SourceFile path="lib.rs">
          <Scope value={createFunctionScope("f")}>
            {() => {
              createParameterSymbol("input", { refkeys: paramRef });
              return <UseStatement refkey={paramRef} />;
            }}
          </Scope>
        </SourceFile>
      </Output>,
    ).toRenderTo("");
  }).toThrow(/non-module symbol 'input'/i);

  // Rejects importing a block-local item with `use`
  const localStructRef = refkey();
  expect(() => {
    expect(
      <Output>
        <SourceFile path="lib.rs">
          <BlockScope>
            <Declaration name="Local" nameKind="struct" refkey={localStructRef}>
              struct <Name />;
            </Declaration>
            <hbr />
            <UseStatement refkey={localStructRef} />
          </BlockScope>
        </SourceFile>
      </Output>,
    ).toRenderTo("");
  }).toThrow(/non-module symbol 'Local'/i);

  // Rejects importing inherent methods with `use`
  const userRef = refkey();
  const newRef = refkey();
  expect(() => {
    expect(
      <Output>
        <CrateDirectory name="app" srcDir={null} includeCargoToml={false}>
          <SourceFile path="models.rs" pub>
            {() => {
              const userSym = createStructSymbol("User", {
                pub: true,
                refkeys: userRef,
              });
              const implScope = createImplScope(userSym);
              return (
                <>
                  <Declaration symbol={userSym}>
                    struct <Name />;
                  </Declaration>
                  <MemberScope value={implScope}>
                    {() => {
                      createMethodSymbol("new", { pub: true, refkeys: newRef });
                      return null;
                    }}
                  </MemberScope>
                </>
              );
            }}
          </SourceFile>
          <SourceFile path="lib.rs">
            <UseStatement refkey={memberRefkey(userRef, newRef)} />
          </SourceFile>
        </CrateDirectory>
      </Output>,
    ).toRenderTo({});
  }).toThrow(/cannot import rust member 'new' of kind 'method'/i);
});

it("reactively aliases conflicting pub use, deduplicates private UseStatement, and supports name-based memberRefkey on re-exports", () => {
  // 1. Conflicting pub use reactively renders `as Config_2`
  const otherCfgRef = refkey();
  expect(
    <Output nameConflictResolver={rustNameConflictResolver}>
      <CrateDirectory name="app" srcDir={null} includeCargoToml={false}>
        <SourceFile path="other.rs" pub>
          <Declaration name="Config" nameKind="struct" pub refkey={otherCfgRef}>
            struct <Name />;
          </Declaration>
        </SourceFile>
        <SourceFile path="lib.rs">
          <Declaration name="Config" nameKind="struct" pub>
            struct <Name />;
          </Declaration>
          <hbr />
          <UseStatement pub refkey={otherCfgRef} />
        </SourceFile>
      </CrateDirectory>
    </Output>,
  ).toRenderTo({
    "other.rs": d`
      pub struct Config;
    `,
    "lib.rs": d`
      pub mod other;

      pub struct Config;
      pub use crate::other::Config as Config_2;
    `,
  });

  // 2. Private `<UseStatement refkey={userRef} />` deduplicates with `{userRef}` (no duplicate in UseStatements)
  const userRef = refkey();
  expect(
    <Output>
      <CrateDirectory name="app" srcDir={null} includeCargoToml={false}>
        <SourceFile path="models.rs" pub>
          <Declaration name="User" nameKind="struct" pub refkey={userRef}>
            struct <Name />;
          </Declaration>
        </SourceFile>
        <SourceFile path="lib.rs">
          <UseStatement refkey={userRef} />
          <hbr />
          type Alias = {userRef};
        </SourceFile>
      </CrateDirectory>
    </Output>,
  ).toRenderTo({
    "models.rs": d`
      pub struct User;
    `,
    "lib.rs": d`
      pub mod models;

      use crate::models::User;
      type Alias = User;
    `,
  });

  // 2b. Public `<UseStatement pub refkey={userRef} />` also deduplicates with `{userRef}` in the same module
  const reexportedUserRef = refkey();
  expect(
    <Output nameConflictResolver={rustNameConflictResolver}>
      <CrateDirectory name="app" srcDir={null} includeCargoToml={false}>
        <SourceFile path="models.rs" pub>
          <Declaration
            name="User"
            nameKind="struct"
            pub
            refkey={reexportedUserRef}
          >
            struct <Name />;
          </Declaration>
        </SourceFile>
        <SourceFile path="lib.rs">
          <UseStatement pub refkey={reexportedUserRef} />
          <hbr />
          type Alias = {reexportedUserRef};
        </SourceFile>
      </CrateDirectory>
    </Output>,
  ).toRenderTo({
    "models.rs": d`
      pub struct User;
    `,
    "lib.rs": d`
      pub mod models;

      pub use crate::models::User;
      type Alias = User;
    `,
  });

  // 3. Name-based `memberRefkey(reexportRef, "Red")` and `memberRefkey(reexportUserRef, "new")`
  const colorRef = refkey();
  const reexportColorRef = refkey();
  const widgetRef = refkey();
  const reexportWidgetRef = refkey();

  function TypesFile() {
    const colorSym = createEnumSymbol("Color", {
      pub: true,
      refkeys: colorRef,
    });
    const widgetSym = createStructSymbol("Widget", {
      pub: true,
      refkeys: widgetRef,
    });
    const implScope = createImplScope(widgetSym);

    return (
      <>
        <Declaration symbol={colorSym}>
          enum <Name /> {"{"}
          <MemberScope ownerSymbol={colorSym}>
            {" "}
            <MemberDeclaration name="Red" nameKind="enum-variant">
              <MemberName />,
            </MemberDeclaration>{" "}
          </MemberScope>
          {"}"}
        </Declaration>
        <hbr />
        <Declaration symbol={widgetSym}>
          struct <Name />;
        </Declaration>
        <MemberScope value={implScope}>
          {() => {
            createMethodSymbol("new", { pub: true });
            return null;
          }}
        </MemberScope>
      </>
    );
  }

  expect(
    <Output>
      <CrateDirectory name="app" srcDir={null} includeCargoToml={false}>
        <ModuleDirectory path="api" pub>
          <SourceFile path="internal.rs">
            <TypesFile />
          </SourceFile>
          <SourceFile path="mod.rs">
            <UseStatement
              pub
              refkey={colorRef}
              alias="AppColor"
              reexportRefkey={reexportColorRef}
            />
            <hbr />
            <UseStatement
              pub
              refkey={widgetRef}
              alias="AppWidget"
              reexportRefkey={reexportWidgetRef}
            />
          </SourceFile>
        </ModuleDirectory>
        <SourceFile path="lib.rs">
          fn demo() {"{"}
          <hbr />
          {"    "}let _ = {memberRefkey(reexportColorRef, "Red")};
          <hbr />
          {"    "}let _ = {memberRefkey(reexportWidgetRef, "new")}();
          <hbr />
          {"}"}
        </SourceFile>
      </CrateDirectory>
    </Output>,
  ).toRenderTo({
    "api/internal.rs": d`
      pub enum Color { Red, }
      pub struct Widget;
    `,
    "api/mod.rs": d`
      mod internal;

      pub use crate::api::internal::Color as AppColor;
      pub use crate::api::internal::Widget as AppWidget;
    `,
    "lib.rs": d`
      pub mod api;

      use crate::api::{AppColor, AppWidget};

      fn demo() {
          let _ = AppColor::Red;
          let _ = AppWidget::new();
      }
    `,
  });
});

it("enforces Rust E0365 re-export visibility bounds on pub use", () => {
  // Rejects `pub use` of a `pub(crate)` item
  const crateOnlyRef = refkey();
  expect(() => {
    expect(
      <Output>
        <CrateDirectory name="app" srcDir={null} includeCargoToml={false}>
          <SourceFile path="internal.rs">
            <Declaration
              name="CrateOnly"
              nameKind="struct"
              pub="crate"
              refkey={crateOnlyRef}
            >
              struct <Name />;
            </Declaration>
          </SourceFile>
          <SourceFile path="lib.rs">
            <UseStatement pub refkey={crateOnlyRef} />
          </SourceFile>
        </CrateDirectory>
      </Output>,
    ).toRenderTo({});
  }).toThrow(/wider than its declared visibility/i);

  // Rejects `pub use` of a private item from the same module
  const sameModPrivRef = refkey();
  expect(() => {
    expect(
      <Output>
        <CrateDirectory name="app" srcDir={null} includeCargoToml={false}>
          <SourceFile path="lib.rs">
            <Declaration name="Priv" nameKind="struct" refkey={sameModPrivRef}>
              struct <Name />;
            </Declaration>
            <hbr />
            <UseStatement pub refkey={sameModPrivRef} alias="Exposed" />
          </SourceFile>
        </CrateDirectory>
      </Output>,
    ).toRenderTo({});
  }).toThrow(/wider than its declared visibility/i);

  // Allows `pub(crate) use` of a `pub(crate)` item
  const okCrateRef = refkey();
  expect(
    <Output>
      <CrateDirectory name="app" srcDir={null} includeCargoToml={false}>
        <SourceFile path="internal.rs">
          <Declaration
            name="Internal"
            nameKind="struct"
            pub="crate"
            refkey={okCrateRef}
          >
            struct <Name />;
          </Declaration>
        </SourceFile>
        <SourceFile path="lib.rs">
          <UseStatement pub="crate" refkey={okCrateRef} />
        </SourceFile>
      </CrateDirectory>
    </Output>,
  ).toRenderTo({
    "internal.rs": d`
      pub(crate) struct Internal;
    `,
    "lib.rs": d`
      mod internal;

      pub(crate) use crate::internal::Internal;
    `,
  });
});

it("keeps block-scoped UseStatement local without suppressing sibling module-level auto imports", () => {
  const userRef = refkey();

  expect(
    <Output>
      <CrateDirectory name="app" srcDir={null} includeCargoToml={false}>
        <SourceFile path="models.rs" pub>
          <Declaration name="User" nameKind="struct" pub refkey={userRef}>
            struct <Name />;
          </Declaration>
        </SourceFile>
        <SourceFile path="lib.rs">
          fn first(){" "}
          <BlockScope>
            <UseStatement refkey={userRef} />
            <hbr />
            let _: {userRef};
          </BlockScope>
          <hbr />
          fn second() <BlockScope>let _: {userRef};</BlockScope>
        </SourceFile>
      </CrateDirectory>
    </Output>,
  ).toRenderTo({
    "models.rs": d`
      pub struct User;
    `,
    "lib.rs": d`
      pub mod models;

      use crate::models::User;

      fn first() {
          use crate::models::User;
          let _: User;
      }
      fn second() {
          let _: User;
      }
    `,
  });
});

it("supports auto-to-explicit aliased transitions, multiple distinct aliases for one target, and reactive post-render target renames", () => {
  // 1. Auto import before explicit aliased `<UseStatement alias="Config" />` beside local `struct Config;`
  const userRef1 = refkey();
  expect(
    <Output nameConflictResolver={rustNameConflictResolver}>
      <CrateDirectory name="app" srcDir={null} includeCargoToml={false}>
        <SourceFile path="models.rs" pub>
          <Declaration name="User" nameKind="struct" pub refkey={userRef1}>
            struct <Name />;
          </Declaration>
        </SourceFile>
        <SourceFile path="lib.rs">
          <Declaration name="Config" nameKind="struct" pub>
            struct <Name />;
          </Declaration>
          <hbr />
          type Before = {userRef1};
          <hbr />
          <UseStatement refkey={userRef1} alias="Config" />
        </SourceFile>
      </CrateDirectory>
    </Output>,
  ).toRenderTo({
    "models.rs": d`
      pub struct User;
    `,
    "lib.rs": d`
      pub mod models;

      pub struct Config;
      type Before = Config_2;
      use crate::models::User as Config_2;
    `,
  });

  // 2. Two distinct explicit aliases for the same target (`as A` and `as B`)
  const userRef2 = refkey();
  expect(
    <Output>
      <CrateDirectory name="app" srcDir={null} includeCargoToml={false}>
        <SourceFile path="models.rs" pub>
          <Declaration name="User" nameKind="struct" pub refkey={userRef2}>
            struct <Name />;
          </Declaration>
        </SourceFile>
        <SourceFile path="lib.rs">
          <UseStatement refkey={userRef2} alias="A" />
          <hbr />
          <UseStatement refkey={userRef2} alias="B" />
        </SourceFile>
      </CrateDirectory>
    </Output>,
  ).toRenderTo({
    "models.rs": d`
      pub struct User;
    `,
    "lib.rs": d`
      pub mod models;

      use crate::models::User as A;
      use crate::models::User as B;
    `,
  });

  // 3. Reactive post-render rename of target updates explicit `<UseStatement>`
  const userRef3 = refkey();
  let targetSym: NamedTypeSymbol;

  const tree = renderTree(
    <Output>
      <CrateDirectory name="app" srcDir={null} includeCargoToml={false}>
        <SourceFile path="models.rs" pub>
          {() => {
            targetSym = createStructSymbol("User", {
              pub: true,
              refkeys: userRef3,
            });
            return (
              <Declaration symbol={targetSym}>
                struct <Name />;
              </Declaration>
            );
          }}
        </SourceFile>
        <SourceFile path="lib.rs">
          <UseStatement refkey={userRef3} />
          <hbr />
          type Alias = {userRef3};
        </SourceFile>
      </CrateDirectory>
    </Output>,
  );

  expect(printTree(tree)).toContain("use crate::models::User;");
  expect(printTree(tree)).toContain("type Alias = User;");

  targetSym!.name = "Renamed";

  const afterRename = printTree(tree);
  expect(afterRename).toContain("pub struct Renamed;");
  expect(afterRename).toContain("use crate::models::Renamed;");
  expect(afterRename).toContain("type Alias = Renamed;");
});

it("emits qualified path when an imported symbol is shadowed by an intervening generic or lexical binding", () => {
  const modelsTRef = refkey();
  const genericTRef = refkey();

  function GenericFn() {
    const fnScope = createFunctionScope("convert");
    return (
      <Scope value={fnScope}>
        {() => {
          const tParam = createTypeParameterSymbol("T", {
            refkeys: genericTRef,
          });
          return (
            <>
              fn convert&lt;{tParam.name}&gt;(_x: {genericTRef}) -&gt;{" "}
              {modelsTRef} {"{}"}
            </>
          );
        }}
      </Scope>
    );
  }

  expect(
    <Output>
      <CrateDirectory name="app" srcDir={null} includeCargoToml={false}>
        <SourceFile path="models.rs" pub>
          <Declaration name="T" nameKind="struct" pub refkey={modelsTRef}>
            struct <Name />;
          </Declaration>
        </SourceFile>
        <SourceFile path="lib.rs">
          <GenericFn />
        </SourceFile>
      </CrateDirectory>
    </Output>,
  ).toRenderTo({
    "models.rs": d`
      pub struct T;
    `,
    "lib.rs": d`
      pub mod models;

      fn convert<T>(_x: T) -> crate::models::T {}
    `,
  });
});

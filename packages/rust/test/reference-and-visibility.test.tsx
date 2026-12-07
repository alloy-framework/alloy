import {
  createSymbol,
  DeclarationContext,
  memberRefkey,
  Output,
  refkey,
  Scope,
  takeSymbols,
  useContext,
} from "@alloy-js/core";
import { d } from "@alloy-js/core/testing";
import { expect, it } from "vitest";

import {
  CrateDirectory,
  createCrateScope,
  createEnumSymbol,
  createFieldSymbol,
  createGenericScope,
  createImplScope,
  createMethodSymbol,
  createModuleScope,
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

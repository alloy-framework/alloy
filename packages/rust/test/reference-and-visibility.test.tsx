import {
  createSymbol,
  DeclarationContext,
  memberRefkey,
  Output,
  refkey,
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
  createImplScope,
  createMethodSymbol,
  createModuleScope,
  createStructSymbol,
  createVariantSymbol,
  Declaration,
  LexicalScope,
  MemberDeclaration,
  MemberScope,
  ModuleDirectory,
  Name,
  RustOutputSymbol,
  SourceFile,
} from "../src/index.js";

it("builds full crate-relative use paths between nested sibling submodules", () => {
  const fooRef = refkey();
  const deepRef = refkey();

  expect(
    <Output>
      <CrateDirectory name="my_crate">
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

it("enforces private visibility across modules while permitting descendants", () => {
  const secretRef = refkey();

  // Descendant module CAN access private parent item
  expect(
    <Output>
      <CrateDirectory name="app">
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
        <CrateDirectory name="app">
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

it("enforces pub(super) to the parent module subtree", () => {
  const internalRef = refkey();

  // Sibling under same parent `api` CAN access pub(super)
  expect(
    <Output>
      <CrateDirectory name="app">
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
        <CrateDirectory name="app">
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

it("supports pub(in path) with both string paths and reactive module refkeys", () => {
  const apiModRef = refkey();
  const helperRef = refkey();
  const strRestrictedRef = refkey();

  // Allowed inside crate::api subtree with both string path and reactive Refkey
  expect(
    <Output>
      <CrateDirectory name="app">
        <ModuleDirectory path="api" pub refkey={apiModRef}>
          <ModuleDirectory path="v1">
            <SourceFile path="internal.rs">
              <Declaration
                name="Internal"
                nameKind="struct"
                pub={apiModRef}
                refkey={helperRef}
              >
                struct <Name />;
              </Declaration>
              <hbr />
              <Declaration
                name="StringScoped"
                nameKind="struct"
                pub="pub(in crate::api)"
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
        <CrateDirectory name="app">
          <ModuleDirectory path="api" pub refkey={apiModRef2}>
            <ModuleDirectory path="v1">
              <SourceFile path="internal.rs">
                <Declaration
                  name="Internal"
                  nameKind="struct"
                  pub={apiModRef2}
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
});

it("enforces pub(crate) within the same crate and rejects it across crates", () => {
  const crateOnlyRef = refkey();

  expect(
    <Output>
      <CrateDirectory name="app">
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

  const externalCrateOnlyRef = refkey();
  expect(() => {
    expect(
      <Output>
        <CrateDirectory name="crate_a" path="crate_a">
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
        <CrateDirectory name="crate_b" path="crate_b">
          <SourceFile path="lib.rs">
            type Leak = {externalCrateOnlyRef};
          </SourceFile>
        </CrateDirectory>
      </Output>,
    ).toRenderTo({});
  }).toThrow(/non-public symbol/i);
});

it("skips edition-aware Rust prelude imports for external symbols while still importing local shadows", () => {
  const stdFutureRef = refkey();
  const localResultRef = refkey();

  function StdRegistration() {
    const stdCrate = createCrateScope("std", undefined, { builtin: true });
    const futureMod = createModuleScope("future", stdCrate);
    createSymbol(RustOutputSymbol, "Future", futureMod.types, {
      binder: stdCrate.binder,
      refkeys: stdFutureRef,
      symbolKind: "trait",
      visibility: "pub",
    });
    return null;
  }

  // Edition 2021: std::future::Future is NOT in prelude -> generates `use std::future::Future;`
  // Local `Result` shadows prelude -> still generates `use crate::error::Result;`
  expect(
    <Output>
      <StdRegistration />
      <CrateDirectory name="app" edition="2021">
        <SourceFile path="error.rs" pub>
          <Declaration
            name="Result"
            nameKind="type-alias"
            pub
            refkey={localResultRef}
          >
            type <Name /> = ();
          </Declaration>
        </SourceFile>
        <SourceFile path="lib.rs">
          type F = dyn {stdFutureRef};
          <hbr />
          type R = {localResultRef};
        </SourceFile>
      </CrateDirectory>
    </Output>,
  ).toRenderTo({
    "error.rs": d`
      pub type Result = ();
    `,
    "lib.rs": d`
      pub mod error;

      use std::future::Future;

      use crate::error::Result;

      type F = dyn Future;
      type R = Result;
    `,
  });

  // Edition 2024: std::future::Future IS in prelude -> omitted from `use` statements
  expect(
    <Output>
      <StdRegistration />
      <CrateDirectory name="app" edition="2024">
        <SourceFile path="lib.rs">type F = dyn {stdFutureRef};</SourceFile>
      </CrateDirectory>
    </Output>,
  ).toRenderTo({
    "lib.rs": d`
      type F = dyn Future;
    `,
  });

  // Third-party crate `anyhow::Result` and non-prelude `std::io::Result` MUST
  // still emit `use` statements and Cargo dependencies
  const anyhowResultRef = refkey();
  const stdIoResultRef = refkey();

  function StdIoRegistration() {
    const stdCrate = createCrateScope("std", undefined, { builtin: true });
    const ioMod = createModuleScope("io", stdCrate);
    createSymbol(RustOutputSymbol, "Result", ioMod.types, {
      binder: stdCrate.binder,
      refkeys: stdIoResultRef,
      symbolKind: "type-alias",
      visibility: "pub",
    });
    return null;
  }

  expect(
    <Output>
      <StdIoRegistration />
      <CrateDirectory name="anyhow" version="1.0" path="vendor/anyhow">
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
      <CrateDirectory name="app" path="app" includeCargoToml>
        <SourceFile path="lib.rs">
          type A = {anyhowResultRef};
          <hbr />
          type Io = {stdIoResultRef};
        </SourceFile>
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
      use std::io::Result;

      use anyhow::Result as Result_2;

      type A = Result_2;
      type Io = Result;
    `,
  });
});

it("resolves internal and external member chains and enforces member visibility", () => {
  const userRef = refkey();
  const nameFieldRef = refkey();
  const secretFieldRef = refkey();
  const newMethodRef = refkey();
  const greetMethodRef = refkey();
  const colorRef = refkey();
  const redVariantRef = refkey();

  function ModelsFile() {
    const userSym = createStructSymbol("User", { pub: true, refkeys: userRef });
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
                    <Name />: String,
                  </MemberDeclaration>
                  <hbr />
                  {"    "}
                  <MemberDeclaration symbol={secretSym}>
                    <Name />: String,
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
                  fn <Name />
                  () {"{}"}
                </MemberDeclaration>
                <hbr />
                {"    "}
                <MemberDeclaration symbol={greetSym}>
                  fn <Name />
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
                    <Name />,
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

  expect(
    <Output>
      <CrateDirectory name="app">
        <SourceFile path="models.rs" pub>
          <ModelsFile />
        </SourceFile>
        <SourceFile path="lib.rs">
          fn main() {"{"}
          <hbr />
          {"    "}let _ = {memberRefkey(userRef, newMethodRef)}();
          <hbr />
          {"    "}let _ = {memberRefkey(userRef, nameFieldRef)};
          <hbr />
          {"    "}let _ = {memberRefkey(colorRef, redVariantRef)};
          <hbr />
          {"}"}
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
          pub fn greet(&self) { let _ = self.name; let _ = User::new(); }
      }
      pub enum Color {
          Red,
      }
    `,
    "lib.rs": d`
      pub mod models;

      use crate::models::{Color, User};

      fn main() {
          let _ = User::new();
          let _ = User.name;
          let _ = Color::Red;
      }
    `,
  });

  // Accessing private field from another module throws
  expect(() => {
    expect(
      <Output>
        <CrateDirectory name="app">
          <SourceFile path="models.rs" pub>
            <ModelsFile />
          </SourceFile>
          <SourceFile path="lib.rs">
            let _ = {memberRefkey(userRef, secretFieldRef)};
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

it("emits the resolved member symbol on cross-module member references and supports multi-hop chains", () => {
  const addrRef = refkey();
  const cityFieldRef = refkey();
  const userRef = refkey();
  const addrFieldRef = refkey();
  let takenNames: string[] = [];

  function ModelsFile() {
    const addrSym = createStructSymbol("Address", {
      pub: true,
      refkeys: addrRef,
    });
    const userSym = createStructSymbol("User", { pub: true, refkeys: userRef });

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
              <Name />: String{" "}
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
                  <Name />: Address{" "}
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
    const symbols = takeSymbols();
    return (
      <>
        {memberRefkey(userRef, addrFieldRef, cityFieldRef)}
        {() => {
          takenNames = [...symbols].map((s) => s.name);
          return null;
        }}
      </>
    );
  }

  expect(
    <Output>
      <CrateDirectory name="app">
        <SourceFile path="models.rs" pub>
          <ModelsFile />
        </SourceFile>
        <SourceFile path="lib.rs">
          <CaptureMemberRef />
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

      use crate::models::User;

      User.address.city
    `,
  });

  expect(takenNames).toEqual(["city"]);
});

it("enforces member visibility for crate-root symbols and trait method visibility inheritance", () => {
  const secretRef = refkey();
  const tokenFieldRef = refkey();

  function ExternalCrateRootStruct() {
    const extCrate = createCrateScope("ext_crate", "1.0");
    const secretSym = createSymbol(RustOutputSymbol, "Secret", extCrate.types, {
      binder: extCrate.binder,
      refkeys: secretRef,
      symbolKind: "struct",
      visibility: "pub",
    });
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
        <CrateDirectory name="app">
          <SourceFile path="lib.rs">
            let _ = {memberRefkey(secretRef, tokenFieldRef)};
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
    const traitSym = useContext(DeclarationContext) as RustOutputSymbol;
    return (
      <MemberScope ownerSymbol={traitSym}>
        <MemberDeclaration name="run" nameKind="method" refkey={runRef}>
          fn <Name />
          ();
        </MemberDeclaration>
      </MemberScope>
    );
  }

  expect(
    <Output>
      <CrateDirectory name="app">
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

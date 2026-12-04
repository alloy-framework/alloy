import { Block, code, Output, REFKEYABLE, refkey } from "@alloy-js/core";
import { d } from "@alloy-js/core/testing";
import { expect, it } from "vitest";

import * as stc from "../src/components/stc/index.js";
import {
  BlockScope,
  CrateDirectory,
  createRustNamePolicy,
  createStructSymbol,
  Declaration,
  MemberDeclaration,
  MemberScope,
  ModuleDirectory,
  Name,
  Reference,
  RustFormatOptions,
  SourceFile,
  UseStatement,
  VisibilityPrefix,
} from "../src/index.js";
import { createRustTestWrapper } from "../testing/index.js";

it("renders CrateDirectory with configurable path, srcDir, opt-in Cargo.toml, and auto-tracked dependencies", () => {
  const extTypeRef = refkey();

  expect(
    <Output>
      <CrateDirectory name="serde" version="1.0" path="vendor/serde">
        <SourceFile path="lib.rs">
          <Declaration
            name="Serialize"
            nameKind="trait"
            pub
            refkey={extTypeRef}
          >
            trait <Name /> {"{}"}
          </Declaration>
        </SourceFile>
      </CrateDirectory>
      <CrateDirectory
        name="my_app"
        path="my_app"
        srcDir="src"
        version="0.2.0"
        edition="2024"
        crateType="bin"
        includeCargoToml
        dependencies={{
          tokio: { version: "1", features: ["macros", "rt"] },
        }}
      >
        <SourceFile path="main.rs" headerComment="Generated file">
          type Ser = dyn {extTypeRef};
        </SourceFile>
        <SourceFile path="helpers.rs" pub attributes={[code`#[cfg(test)]`]}>
          pub fn help() {"{}"}
        </SourceFile>
      </CrateDirectory>
    </Output>,
  ).toRenderTo({
    "vendor/serde/lib.rs": d`
      pub trait Serialize {}
    `,
    "my_app/Cargo.toml": d`
      [package]
      name = "my_app"
      version = "0.2.0"
      edition = "2024"

      [[bin]]
      name = "my_app"
      path = "src/main.rs"

      [dependencies]
      serde = "1.0"
      tokio = { version = "1", features = ["macros", "rt"] }
    `,
    "my_app/src/main.rs": d`
      // Generated file

      #[cfg(test)]
      pub mod helpers;

      use serde::Serialize;

      type Ser = dyn Serialize;
    `,
    "my_app/src/helpers.rs": d`
      pub fn help() {}
    `,
  });
});

it("omits Cargo.toml when includeCargoToml is not set", () => {
  expect(
    <Output>
      <CrateDirectory name="minimal">
        <SourceFile path="lib.rs">pub fn ok() {"{}"}</SourceFile>
      </CrateDirectory>
    </Output>,
  ).toRenderTo({
    "lib.rs": d`
      pub fn ok() {}
    `,
  });
});

it("defaults SourceFile to 4-space Rust indentation and respects RustFormatOptions", () => {
  expect(
    <Output>
      <SourceFile path="default.rs">
        fn demo() <BlockScope>let x = 1;</BlockScope>
      </SourceFile>
      <RustFormatOptions value={{ tabWidth: 2 }}>
        <SourceFile path="custom.rs">
          fn demo() <BlockScope>let x = 1;</BlockScope>
        </SourceFile>
      </RustFormatOptions>
    </Output>,
  ).toRenderTo({
    "default.rs": d`
      fn demo() {
          let x = 1;
      }
    `,
    "custom.rs": d`
      fn demo() {
        let x = 1;
      }
    `,
  });
});

it("groups UseStatements (std, external, crate) and supports pub use and aliasing", () => {
  const stdRef = refkey();
  const extRef = refkey();
  const crateRef = refkey();

  expect(
    <Output>
      <CrateDirectory name="std" path="std_stub">
        <ModuleDirectory path="collections">
          <SourceFile path="mod.rs">
            <Declaration name="HashMap" nameKind="struct" pub refkey={stdRef}>
              struct <Name />;
            </Declaration>
          </SourceFile>
        </ModuleDirectory>
      </CrateDirectory>
      <CrateDirectory name="serde" path="serde_stub">
        <SourceFile path="lib.rs">
          <Declaration name="Deserialize" nameKind="trait" pub refkey={extRef}>
            trait <Name /> {"{}"}
          </Declaration>
        </SourceFile>
      </CrateDirectory>
      <CrateDirectory name="app" path="app">
        <SourceFile path="models.rs" pub>
          <Declaration name="User" nameKind="struct" pub refkey={crateRef}>
            struct <Name />;
          </Declaration>
        </SourceFile>
        <SourceFile path="lib.rs">
          <UseStatement
            path="crate::models"
            symbol="User"
            alias="AppUser"
            pub
          />
          <hbr />
          type M = {stdRef};
          <hbr />
          type D = dyn {extRef};
          <hbr />
          type U = {crateRef};
        </SourceFile>
      </CrateDirectory>
    </Output>,
  ).toRenderTo({
    "std_stub/collections/mod.rs": d`
      pub struct HashMap;
    `,
    "serde_stub/lib.rs": d`
      pub trait Deserialize {}
    `,
    "app/models.rs": d`
      pub struct User;
    `,
    "app/lib.rs": d`
      pub mod models;

      use std::collections::HashMap;

      use serde::Deserialize;

      use crate::models::User;

      pub use crate::models::User as AppUser;
      type M = HashMap;
      type D = dyn Deserialize;
      type U = User;
    `,
  });
});

it("resolves <Name /> accurately across nested Declaration and MemberDeclaration contexts", () => {
  function NestedDemo() {
    const structSym = createStructSymbol("Outer", { pub: true });
    return (
      <Declaration symbol={structSym}>
        struct <Name />{" "}
        <Block>
          <MemberScope ownerSymbol={structSym}>
            <MemberDeclaration name="field" nameKind="field" pub>
              <Name />: fn(){" "}
              <BlockScope>
                <Declaration name="inner_var" nameKind="variable">
                  let <Name /> = 1;
                </Declaration>
              </BlockScope>
              ,
            </MemberDeclaration>
          </MemberScope>
        </Block>
      </Declaration>
    );
  }

  expect(
    <Output>
      <SourceFile path="lib.rs">
        <NestedDemo />
      </SourceFile>
    </Output>,
  ).toRenderTo(d`
    pub struct Outer {
        pub field: fn() {
            let inner_var = 1;
        },
    }
  `);
});

it("wraps grouped UseStatements with rustfmt indentation and trailing comma under narrow printWidth", () => {
  const aRef = refkey();
  const bRef = refkey();
  const cRef = refkey();
  const dRef = refkey();
  const eRef = refkey();

  expect(
    <Output>
      <CrateDirectory name="app">
        <SourceFile path="models.rs" pub>
          <Declaration name="Alpha" nameKind="struct" pub refkey={aRef}>
            struct <Name />;
          </Declaration>
          <hbr />
          <Declaration name="Beta" nameKind="struct" pub refkey={bRef}>
            struct <Name />;
          </Declaration>
          <hbr />
          <Declaration name="Delta" nameKind="struct" pub refkey={cRef}>
            struct <Name />;
          </Declaration>
          <hbr />
          <Declaration name="Epsilon" nameKind="struct" pub refkey={dRef}>
            struct <Name />;
          </Declaration>
          <hbr />
          <Declaration name="Gamma" nameKind="struct" pub refkey={eRef}>
            struct <Name />;
          </Declaration>
        </SourceFile>
        <SourceFile path="lib.rs" printWidth={40}>
          type T = ({aRef}, {bRef}, {cRef}, {dRef}, {eRef});
        </SourceFile>
      </CrateDirectory>
    </Output>,
  ).toRenderTo({
    "models.rs": d`
      pub struct Alpha;
      pub struct Beta;
      pub struct Delta;
      pub struct Epsilon;
      pub struct Gamma;
    `,
    "lib.rs": d`
      pub mod models;

      use crate::models::{
          Alpha,
          Beta,
          Delta,
          Epsilon,
          Gamma,
      };

      type T = (Alpha, Beta, Delta, Epsilon, Gamma);
    `,
  });
});

it("provides working stc wrappers, RefkeyableObject references, VisibilityPrefix, and createRustTestWrapper", () => {
  const { Wrapper, defkey } = createRustTestWrapper({
    namePolicy: createRustNamePolicy(),
  });
  const userKey = defkey("User");
  const refkeyable = { [REFKEYABLE]: () => userKey };

  expect(
    <Wrapper>
      <VisibilityPrefix pub="crate" />
      type Alias = <Reference refkey={refkeyable} />;
    </Wrapper>,
  ).toRenderTo("pub(crate) type Alias = User;");

  expect(
    <Output>
      {stc
        .SourceFile({ path: "lib.rs" })
        .children(
          stc
            .Declaration({ name: "Demo", nameKind: "struct", pub: true })
            .children("struct ", stc.Name(), ";"),
        )}
    </Output>,
  ).toRenderTo("pub struct Demo;");
});

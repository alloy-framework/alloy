import {
  Block,
  code,
  Output,
  printTree,
  ref,
  REFKEYABLE,
  refkey,
  renderTree,
  Show,
} from "@alloy-js/core";
import { d } from "@alloy-js/core/testing";
import { expect, it } from "vitest";

import * as stc from "../src/components/stc/index.js";
import {
  BlockScope,
  CargoTomlFile,
  CrateDirectory,
  createRustNamePolicy,
  createStructSymbol,
  Declaration,
  MemberDeclaration,
  MemberName,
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

it("defaults CrateDirectory to standard src/ layout with Cargo.toml (omitting redundant target sections) and merges dependency features", () => {
  const extTypeRef = refkey();

  expect(
    <Output>
      <CrateDirectory
        name="my-serde"
        version="1.0"
        path="vendor/my-serde"
        includeCargoToml={false}
      >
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
        version="0.2.0"
        edition="2024"
        crateType="bin"
        dependencies={{
          "my-serde": { version: "1.0", features: ["derive"] },
          tokio: {
            version: "1",
            defaultFeatures: false,
            features: ["macros", "rt"],
          },
          local_util: { path: "../local_util", optional: true },
          shared: { workspace: true },
        }}
      >
        <SourceFile
          path="main.rs"
          headerComment="Generated file"
          doc={"Application entrypoint.\nRuns the service."}
        >
          type Ser = dyn {extTypeRef};
        </SourceFile>
        <SourceFile path="helpers.rs" pub attributes={[code`#[cfg(test)]`]}>
          pub fn help() {"{}"}
        </SourceFile>
      </CrateDirectory>
    </Output>,
  ).toRenderTo({
    "vendor/my-serde/src/lib.rs": d`
      pub trait Serialize {}
    `,
    "my_app/Cargo.toml": d`
      [package]
      name = "my_app"
      version = "0.2.0"
      edition = "2024"

      [dependencies]
      local_util = { path = "../local_util", optional = true }
      my-serde = { version = "1.0", features = ["derive"] }
      shared = { workspace = true }
      tokio = { version = "1", default-features = false, features = ["macros", "rt"] }
    `,
    "my_app/src/main.rs": d`
      // Generated file

      //! Application entrypoint.
      //! Runs the service.

      #[cfg(test)]
      pub mod helpers;

      use my_serde::Serialize;

      type Ser = dyn Serialize;
    `,
    "my_app/src/helpers.rs": d`
      pub fn help() {}
    `,
  });
});

it("supports flat layout (srcDir={null}), opting out of Cargo.toml, and standalone CargoTomlFile inheriting CrateContext", () => {
  expect(
    <Output>
      <CrateDirectory
        name="flat_lib"
        path="flat_lib"
        srcDir={null}
        version="0.3.0"
        includeCargoToml={false}
      >
        <SourceFile path="lib.rs">pub fn ok() {"{}"}</SourceFile>
        <CargoTomlFile />
      </CrateDirectory>
      <CrateDirectory
        name="minimal"
        path="minimal"
        srcDir={null}
        includeCargoToml={false}
      >
        <SourceFile path="lib.rs">pub fn ok() {"{}"}</SourceFile>
      </CrateDirectory>
    </Output>,
  ).toRenderTo({
    "flat_lib/lib.rs": d`
      pub fn ok() {}
    `,
    "flat_lib/Cargo.toml": d`
      [package]
      name = "flat_lib"
      version = "0.3.0"
      edition = "2021"

      [lib]
      path = "lib.rs"
    `,
    "minimal/lib.rs": d`
      pub fn ok() {}
    `,
  });
});

it("supports Rust 2018+ paired api.rs + api/ module layout as a single logical module", () => {
  const apiRootRef = refkey();
  const clientRef = refkey();

  expect(
    <Output>
      <CrateDirectory name="app" srcDir={null} includeCargoToml={false}>
        <SourceFile path="lib.rs">
          type A = {apiRootRef};
          <hbr />
          type C = {clientRef};
        </SourceFile>
        <SourceFile path="api.rs" pub>
          <Declaration name="ApiRoot" nameKind="struct" pub refkey={apiRootRef}>
            struct <Name />;
          </Declaration>
        </SourceFile>
        <ModuleDirectory path="api">
          <SourceFile path="client.rs" pub>
            <Declaration name="Client" nameKind="struct" pub refkey={clientRef}>
              struct <Name />({apiRootRef});
            </Declaration>
          </SourceFile>
        </ModuleDirectory>
      </CrateDirectory>
    </Output>,
  ).toRenderTo({
    "lib.rs": d`
      pub mod api;

      use crate::api::ApiRoot;
      use crate::api::client::Client;

      type A = ApiRoot;
      type C = Client;
    `,
    "api.rs": d`
      pub mod client;

      pub struct ApiRoot;
    `,
    "api/client.rs": d`
      use crate::api::ApiRoot;

      pub struct Client(ApiRoot);
    `,
  });
});

it("cleans up mod declarations, module symbols, and Cargo dependencies when conditional files/modules unmount", () => {
  const showFile = ref(true);
  const showDir = ref(true);
  const showExtRef = ref(true);
  const extRef = refkey();

  const tree = renderTree(
    <Output>
      <CrateDirectory
        name="ext_dep"
        version="1.2"
        path="vendor/ext_dep"
        includeCargoToml={false}
      >
        <SourceFile path="lib.rs">
          <Declaration name="Ext" nameKind="struct" pub refkey={extRef}>
            struct <Name />;
          </Declaration>
        </SourceFile>
      </CrateDirectory>
      <CrateDirectory name="app" path="app" srcDir={null}>
        <SourceFile path="lib.rs">
          <Show when={showExtRef.value}>type E = {extRef};</Show>
        </SourceFile>
        <Show when={showFile.value}>
          <SourceFile path="extra.rs" pub>
            pub struct Extra;
          </SourceFile>
        </Show>
        <Show when={showDir.value}>
          <ModuleDirectory path="sub" pub>
            <SourceFile path="mod.rs" />
          </ModuleDirectory>
        </Show>
      </CrateDirectory>
    </Output>,
  );

  const initial = printTree(tree);
  expect(initial).toContain("pub mod extra;");
  expect(initial).toContain("pub mod sub;");
  expect(initial).toContain('ext_dep = "1.2"');

  showFile.value = false;
  showDir.value = false;
  showExtRef.value = false;

  const afterUnmount = printTree(tree);
  expect(afterUnmount).not.toContain("pub mod extra;");
  expect(afterUnmount).not.toContain("pub mod sub;");
  expect(afterUnmount).not.toContain("ext_dep =");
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

it("supports refkey-driven pub use re-exports and groups UseStatements (std, external, crate)", () => {
  const stdRef = refkey();
  const extRef = refkey();
  const innerRef = refkey();
  const reexportRef = refkey();

  expect(
    <Output>
      <CrateDirectory
        name="std"
        path="std_stub"
        srcDir={null}
        includeCargoToml={false}
      >
        <ModuleDirectory path="collections" pub>
          <SourceFile path="mod.rs">
            <Declaration name="HashMap" nameKind="struct" pub refkey={stdRef}>
              struct <Name />;
            </Declaration>
          </SourceFile>
        </ModuleDirectory>
      </CrateDirectory>
      <CrateDirectory
        name="serde"
        path="serde_stub"
        srcDir={null}
        includeCargoToml={false}
      >
        <SourceFile path="lib.rs">
          <Declaration name="Deserialize" nameKind="trait" pub refkey={extRef}>
            trait <Name /> {"{}"}
          </Declaration>
        </SourceFile>
      </CrateDirectory>
      <CrateDirectory
        name="app"
        path="app"
        srcDir={null}
        includeCargoToml={false}
      >
        <ModuleDirectory path="api" pub>
          <SourceFile path="internal.rs">
            <Declaration name="User" nameKind="struct" pub refkey={innerRef}>
              struct <Name />;
            </Declaration>
          </SourceFile>
          <SourceFile path="mod.rs">
            <UseStatement
              pub
              refkey={innerRef}
              alias="AppUser"
              reexportRefkey={reexportRef}
            />
          </SourceFile>
        </ModuleDirectory>
        <SourceFile path="lib.rs">
          type M = {stdRef};
          <hbr />
          type D = dyn {extRef};
          <hbr />
          type U = {reexportRef};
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
    "app/api/internal.rs": d`
      pub struct User;
    `,
    "app/api/mod.rs": d`
      mod internal;

      pub use crate::api::internal::User as AppUser;
    `,
    "app/lib.rs": d`
      pub mod api;

      use std::collections::HashMap;

      use serde::Deserialize;

      use crate::api::AppUser;

      type M = HashMap;
      type D = dyn Deserialize;
      type U = AppUser;
    `,
  });
});

it("aligns <Name /> and <MemberName /> with @alloy-js/core across nested Declaration and MemberDeclaration", () => {
  function NestedDemo() {
    const structSym = createStructSymbol("Outer", { pub: true });
    return (
      <Declaration symbol={structSym}>
        struct <Name />{" "}
        <Block>
          <MemberScope ownerSymbol={structSym}>
            <MemberDeclaration name="field" nameKind="field" pub>
              <MemberName />: fn(){" "}
              <BlockScope>
                <Declaration name="inner_var" nameKind="variable">
                  let <Name /> = 1; // inside <MemberName />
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
            let inner_var = 1; // inside field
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
      <CrateDirectory name="app" srcDir={null} includeCargoToml={false}>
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

it("escapes TOML basic strings including Windows paths and anchors standalone CargoTomlFile at crate root under default srcDir", () => {
  expect(
    <Output>
      <CrateDirectory name="win_app" path="win_app" includeCargoToml={false}>
        <CargoTomlFile
          dependencies={{
            local_dep: { path: 'C:\\temp\\my "crate"\nline2' },
          }}
        />
        <SourceFile path="lib.rs">pub fn ok() {"{}"}</SourceFile>
      </CrateDirectory>
    </Output>,
  ).toRenderTo({
    "win_app/Cargo.toml": d`
      [package]
      name = "win_app"
      version = "0.1.0"
      edition = "2021"

      [dependencies]
      local_dep = { path = "C:\\\\temp\\\\my \\"crate\\"\\nline2" }
    `,
    "win_app/src/lib.rs": d`
      pub fn ok() {}
    `,
  });
});

it("emits #[path] for non-raw keyword modules and treats nested api/lib.rs as a child module", () => {
  const selfItemRef = refkey();
  const crateDirItemRef = refkey();
  const nestedLibItemRef = refkey();

  expect(
    <Output>
      <CrateDirectory name="app" srcDir={null} includeCargoToml={false}>
        <SourceFile path="lib.rs">
          type A = {selfItemRef};
          <hbr />
          type B = {crateDirItemRef};
          <hbr />
          type C = {nestedLibItemRef};
        </SourceFile>
        <SourceFile path="self.rs" pub>
          <Declaration
            name="SelfItem"
            nameKind="struct"
            pub
            refkey={selfItemRef}
          >
            struct <Name />;
          </Declaration>
        </SourceFile>
        <ModuleDirectory path="crate" pub>
          <SourceFile path="mod.rs">
            <Declaration
              name="CrateItem"
              nameKind="struct"
              pub
              refkey={crateDirItemRef}
            >
              struct <Name />;
            </Declaration>
          </SourceFile>
        </ModuleDirectory>
        <ModuleDirectory path="api" pub>
          <SourceFile path="mod.rs" />
          <SourceFile path="lib.rs" pub>
            <Declaration
              name="NestedLib"
              nameKind="struct"
              pub
              refkey={nestedLibItemRef}
            >
              struct <Name />;
            </Declaration>
          </SourceFile>
        </ModuleDirectory>
      </CrateDirectory>
    </Output>,
  ).toRenderTo({
    "lib.rs": d`
      pub mod api;
      #[path = "crate/mod.rs"]
      pub mod crate_;
      #[path = "self.rs"]
      pub mod self_;

      use crate::api::lib::NestedLib;
      use crate::crate_::CrateItem;
      use crate::self_::SelfItem;

      type A = SelfItem;
      type B = CrateItem;
      type C = NestedLib;
    `,
    "self.rs": d`
      pub struct SelfItem;
    `,
    "crate/mod.rs": d`
      pub struct CrateItem;
    `,
    "api/mod.rs": d`
      pub mod lib;
    `,
    "api/lib.rs": d`
      pub struct NestedLib;
    `,
  });
});

it("separates lib.rs and main.rs targets in the same CrateDirectory and evaluates SourceFile function children in its own scope", () => {
  const libItemRef = refkey();
  const subItemRef = refkey();
  const extRef = refkey();

  expect(
    <Output>
      <CrateDirectory
        name="ext_log"
        version="0.5"
        path="vendor/ext_log"
        includeCargoToml={false}
      >
        <SourceFile path="lib.rs">
          <Declaration name="Logger" nameKind="struct" pub refkey={extRef}>
            struct <Name />;
          </Declaration>
        </SourceFile>
      </CrateDirectory>
      <CrateDirectory name="my-pkg" path="my-pkg">
        <SourceFile path="lib.rs">
          <Declaration name="Engine" nameKind="struct" pub refkey={libItemRef}>
            struct <Name />;
          </Declaration>
          <hbr />
          type S = {subItemRef};
        </SourceFile>
        <SourceFile path="sub.rs" pub>
          {() => {
            const sym = createStructSymbol("SubItem", {
              pub: true,
              refkeys: subItemRef,
            });
            return (
              <Declaration symbol={sym}>
                struct <Name />;
              </Declaration>
            );
          }}
        </SourceFile>
        <SourceFile path="main.rs">
          fn main() {"{"}
          <hbr />
          {"    "}let _: ({libItemRef}, {subItemRef}, {extRef});
          <hbr />
          {"}"}
        </SourceFile>
      </CrateDirectory>
    </Output>,
  ).toRenderTo({
    "vendor/ext_log/src/lib.rs": d`
      pub struct Logger;
    `,
    "my-pkg/Cargo.toml": d`
      [package]
      name = "my-pkg"
      version = "0.1.0"
      edition = "2021"

      [dependencies]
      ext_log = "0.5"
    `,
    "my-pkg/src/lib.rs": d`
      pub mod sub;

      use crate::sub::SubItem;

      pub struct Engine;
      type S = SubItem;
    `,
    "my-pkg/src/sub.rs": d`
      pub struct SubItem;
    `,
    "my-pkg/src/main.rs": d`
      use ext_log::Logger;
      use my_pkg::Engine;
      use my_pkg::sub::SubItem;

      fn main() {
          let _: (Engine, SubItem, Logger);
      }
    `,
  });
});

it("emits both [lib] and [[bin]] in Cargo.toml when lib.rs and main.rs coexist under non-standard srcDir", () => {
  const libItemRef = refkey();

  expect(
    <Output>
      <CrateDirectory name="dual-pkg" path="dual-pkg" srcDir={null}>
        <SourceFile path="lib.rs">
          <Declaration name="Core" nameKind="struct" pub refkey={libItemRef}>
            struct <Name />;
          </Declaration>
        </SourceFile>
        <SourceFile path="main.rs">
          fn main() {"{"} let _: {libItemRef}; {"}"}
        </SourceFile>
      </CrateDirectory>
    </Output>,
  ).toRenderTo({
    "dual-pkg/Cargo.toml": d`
      [package]
      name = "dual-pkg"
      version = "0.1.0"
      edition = "2021"

      [lib]
      path = "lib.rs"

      [[bin]]
      name = "dual-pkg"
      path = "main.rs"
    `,
    "dual-pkg/lib.rs": d`
      pub struct Core;
    `,
    "dual-pkg/main.rs": d`
      use dual_pkg::Core;

      fn main() { let _: Core; }
    `,
  });
});

it("shares the crate root scope for main-only crates with default CrateDirectory and handles main.rs before lib.rs", () => {
  // 1. Main-only crate with default CrateDirectory (crateType omitted)
  const helperRef = refkey();
  expect(
    <Output>
      <CrateDirectory name="cli_app" srcDir={null} includeCargoToml={false}>
        <SourceFile path="main.rs">
          fn main() {"{"} {helperRef}(); {"}"}
        </SourceFile>
        <SourceFile path="helpers.rs" pub>
          <Declaration name="run" nameKind="function" pub refkey={helperRef}>
            fn <Name />
            () {"{}"}
          </Declaration>
        </SourceFile>
      </CrateDirectory>
    </Output>,
  ).toRenderTo({
    "main.rs": d`
      pub mod helpers;

      use crate::helpers::run;

      fn main() { run(); }
    `,
    "helpers.rs": d`
      pub fn run() {}
    `,
  });

  // 2. Paired main.rs mounted BEFORE lib.rs still separates targets cleanly
  const libCoreRef = refkey();
  expect(
    <Output>
      <CrateDirectory name="dual-order" srcDir={null} includeCargoToml={false}>
        <SourceFile path="main.rs">
          fn main() {"{"} let _: {libCoreRef}; {"}"}
        </SourceFile>
        <SourceFile path="lib.rs">
          <Declaration name="Core" nameKind="struct" pub refkey={libCoreRef}>
            struct <Name />;
          </Declaration>
        </SourceFile>
      </CrateDirectory>
    </Output>,
  ).toRenderTo({
    "main.rs": d`
      use dual_order::Core;

      fn main() { let _: Core; }
    `,
    "lib.rs": d`
      pub struct Core;
    `,
  });
});

it("resolves refkeys inside SourceFile header in the file's own scope", () => {
  const localRef = refkey();
  const otherRef = refkey();

  // Standalone SourceFile with a refkey in header
  expect(
    <Output>
      <SourceFile path="standalone.rs" header={code`// Defines ${localRef}`}>
        <Declaration name="Item" nameKind="struct" pub refkey={localRef}>
          struct <Name />;
        </Declaration>
      </SourceFile>
    </Output>,
  ).toRenderTo(d`
    // Defines Item

    pub struct Item;
  `);

  // Cross-file refkey in header registers the import on this file's scope
  expect(
    <Output>
      <CrateDirectory name="app" srcDir={null} includeCargoToml={false}>
        <SourceFile path="models.rs" pub>
          <Declaration name="User" nameKind="struct" pub refkey={otherRef}>
            struct <Name />;
          </Declaration>
        </SourceFile>
        <SourceFile path="lib.rs" header={code`// Uses ${otherRef}`}>
          type Alias = {otherRef};
        </SourceFile>
      </CrateDirectory>
    </Output>,
  ).toRenderTo({
    "models.rs": d`
      pub struct User;
    `,
    "lib.rs": d`
      // Uses User

      pub mod models;

      use crate::models::User;

      type Alias = User;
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

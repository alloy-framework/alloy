import {
  createOutputBinder,
  createSymbol,
  Output,
  refkey,
} from "@alloy-js/core";
import { d } from "@alloy-js/core/testing";
import { expect, it } from "vitest";

import {
  CrateDirectory,
  createCrateScope,
  createRustNamePolicy,
  Declaration,
  Name,
  rustNameConflictResolver,
  RustOutputSymbol,
  SourceFile,
} from "../src/index.js";

it("applies Rust casing rules, raw identifier escaping, and non-raw keyword suffixes", () => {
  const policy = createRustNamePolicy();

  expect(policy.getName("my_struct", "struct")).toBe("MyStruct");
  expect(policy.getName("my_enum", "enum")).toBe("MyEnum");
  expect(policy.getName("my_variant", "enum-variant")).toBe("MyVariant");
  expect(policy.getName("my_trait", "trait")).toBe("MyTrait");
  expect(policy.getName("my_alias", "type-alias")).toBe("MyAlias");
  expect(policy.getName("item_type", "type-parameter")).toBe("ItemType");
  expect(policy.getName("maxRetries", "constant")).toBe("MAX_RETRIES");
  expect(policy.getName("getUserName", "function")).toBe("get_user_name");
  expect(policy.getName("userId", "field")).toBe("user_id");
  expect(policy.getName("myModule", "module")).toBe("my_module");

  // Strict and reserved keywords escape with r#
  expect(policy.getName("type", "field")).toBe("r#type");
  expect(policy.getName("match", "function")).toBe("r#match");
  expect(policy.getName("async", "variable")).toBe("r#async");
  expect(policy.getName("try", "function")).toBe("r#try");
  expect(policy.getName("gen", "parameter")).toBe("r#gen");

  // Non-raw keywords cannot use r# in Rust and must be suffixed instead
  expect(policy.getName("self", "parameter")).toBe("self_");
  expect(policy.getName("super", "module")).toBe("super_");
  expect(policy.getName("crate", "variable")).toBe("crate_");
  expect(policy.getName("Self", "struct")).toBe("Self_");
});

it("resolves same-scope local symbol collisions and raw-keyword collisions", () => {
  const firstRef = refkey();
  const secondRef = refkey();
  const kw1Ref = refkey();
  const kw2Ref = refkey();

  expect(
    <Output
      namePolicy={createRustNamePolicy()}
      nameConflictResolver={rustNameConflictResolver}
    >
      <SourceFile path="lib.rs">
        <Declaration name="doWork" nameKind="function" refkey={firstRef}>
          fn <Name />
          () {"{}"}
        </Declaration>
        <hbr />
        <Declaration name="doWork" nameKind="function" refkey={secondRef}>
          fn <Name />
          () {"{}"}
        </Declaration>
        <hbr />
        <Declaration name="type" nameKind="function" refkey={kw1Ref}>
          fn <Name />
          () {"{}"}
        </Declaration>
        <hbr />
        <Declaration name="type" nameKind="function" refkey={kw2Ref}>
          fn <Name />
          () {"{}"}
        </Declaration>
        <hbr />
        fn call() {"{"} {firstRef}(); {secondRef}(); {kw1Ref}(); {kw2Ref}();{" "}
        {"}"}
      </SourceFile>
    </Output>,
  ).toRenderTo(d`
    fn do_work() {}
    fn do_work_2() {}
    fn r#type() {}
    fn type_2() {}
    fn call() { do_work(); do_work_2(); r#type(); type_2(); }
  `);
});

it("aliases use-imported symbols when colliding with a local declaration", () => {
  const remoteConfig = refkey();
  const localConfig = refkey();

  expect(
    <Output nameConflictResolver={rustNameConflictResolver}>
      <CrateDirectory name="app">
        <SourceFile path="other.rs" pub>
          <Declaration
            name="Config"
            nameKind="struct"
            pub
            refkey={remoteConfig}
          >
            struct <Name />;
          </Declaration>
        </SourceFile>
        <SourceFile path="lib.rs">
          <Declaration name="Config" nameKind="struct" pub refkey={localConfig}>
            struct <Name />;
          </Declaration>
          <hbr />
          type Local = {localConfig};
          <hbr />
          type Remote = {remoteConfig};
        </SourceFile>
      </CrateDirectory>
    </Output>,
  ).toRenderTo({
    "other.rs": d`
      pub struct Config;
    `,
    "lib.rs": d`
      pub mod other;

      use crate::other::Config as Config_2;

      pub struct Config;
      type Local = Config;
      type Remote = Config_2;
    `,
  });
});

it("aliases colliding use-imports from two different modules", () => {
  const configA = refkey();
  const configB = refkey();

  expect(
    <Output nameConflictResolver={rustNameConflictResolver}>
      <CrateDirectory name="app">
        <SourceFile path="a.rs" pub>
          <Declaration name="Config" nameKind="struct" pub refkey={configA}>
            struct <Name />;
          </Declaration>
        </SourceFile>
        <SourceFile path="b.rs" pub>
          <Declaration name="Config" nameKind="struct" pub refkey={configB}>
            struct <Name />;
          </Declaration>
        </SourceFile>
        <SourceFile path="lib.rs">
          type First = {configA};
          <hbr />
          type Second = {configB};
        </SourceFile>
      </CrateDirectory>
    </Output>,
  ).toRenderTo({
    "a.rs": d`
      pub struct Config;
    `,
    "b.rs": d`
      pub struct Config;
    `,
    "lib.rs": d`
      pub mod a;
      pub mod b;

      use crate::a::Config;
      use crate::b::Config as Config_2;

      type First = Config;
      type Second = Config_2;
    `,
  });
});

it("reclaims plain names when a conflicting symbol is removed", () => {
  const binder = createOutputBinder({
    nameConflictResolver: rustNameConflictResolver,
  });
  const scope = createCrateScope("app", undefined, { binder });

  const localSym = createSymbol(RustOutputSymbol, "Config", scope.types, {
    binder,
  });
  const importSym = createSymbol(RustOutputSymbol, "Config", scope.types, {
    binder,
    isLocalImport: true,
    ignoreNamePolicy: true,
  });

  rustNameConflictResolver("Config", [localSym, importSym]);
  expect(localSym.name).toBe("Config");
  expect(importSym.name).toBe("Config_2");

  // Survivor reclaims plain name once the local symbol is gone
  rustNameConflictResolver("Config", [importSym]);
  expect(importSym.name).toBe("Config");
  expect(importSym.deconflictedName).toBeUndefined();
});

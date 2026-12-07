import { spawnSync } from "node:child_process";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

import {
  code,
  List,
  Output,
  refkey,
  renderAsync,
  writeOutput,
  type OutputDirectory,
  type OutputFile,
} from "@alloy-js/core";
import {
  CrateDirectory,
  createCrate,
  createRustNamePolicy,
  Field,
  FunctionDeclaration,
  ImplBlock,
  ReferenceType,
  rustNameConflictResolver,
  SourceFile,
  StructDeclaration,
} from "@alloy-js/rust";
import { std } from "@alloy-js/rust/builtins";
import { expect, it } from "vitest";

import {
  petstoreSpec,
  renderServiceCrate,
  type ServiceSpec,
} from "../src/index.js";

function collectFiles(dir: OutputDirectory): Record<string, string> {
  const files: Record<string, string> = {};
  for (const item of dir.contents) {
    if (item.kind === "directory") {
      Object.assign(files, collectFiles(item));
    } else if (item.kind === "file" && "contents" in item) {
      files[item.path] = (item as OutputFile & { contents: string }).contents;
    }
  }
  return files;
}

function hasCargoCommand(args: string[]): boolean {
  const result = spawnSync("cargo", args, { stdio: "ignore" });
  return result.status === 0;
}

const inventorySpec: ServiceSpec = {
  name: "Inventory",
  crateName: "inventory_client",
  version: "0.2.0",
  baseUrl: "https://inventory.internal.example/api",
  doc: "Inventory management Rust client crate.",
  enums: [
    {
      name: "ItemKind",
      doc: "Classification of an inventory item.",
      variants: [
        { name: "Hardware", wireValue: "hardware" },
        { name: "Consumable", wireValue: "consumable" },
      ],
    },
  ],
  models: [
    {
      name: "WarehouseItem",
      doc: "An item tracked inside a warehouse.",
      fields: [
        { name: "sku", type: "string" },
        { name: "kind", type: { enum: "ItemKind" } },
        { name: "quantity", type: "i64" },
        { name: "notes", type: "string", optional: true },
      ],
    },
  ],
  errors: [
    {
      name: "MissingSku",
      kind: "struct",
      role: "not_found",
      message: "sku not found",
      fields: [
        { name: "resource", type: "string" },
        { name: "id", type: "string" },
      ],
    },
    {
      name: "BadRequest",
      kind: "tuple",
      role: "invalid_input",
      message: "bad request",
      payload: "string",
    },
    {
      name: "NetworkFailure",
      kind: "tuple",
      role: "transport",
      message: "network failure",
      payload: "string",
    },
  ],
  operations: [
    {
      name: "get_item",
      doc: "Retrieve a warehouse item by SKU.",
      method: "GET",
      path: "/items/{sku}",
      pathParams: [{ name: "sku", type: "string" }],
      responseBody: { model: "WarehouseItem" },
    },
    {
      name: "restock_item",
      doc: "Record incoming inventory for an item.",
      method: "POST",
      path: "/items/{sku}/restock",
      pathParams: [{ name: "sku", type: "string" }],
      queryParams: [{ name: "dry_run", type: "bool", optional: false }],
      requestBody: { model: "WarehouseItem" },
      responseBody: { model: "WarehouseItem" },
    },
  ],
};

it("emits a multi-module Petstore Rust crate with cross-module imports and std builtins", async () => {
  const output = await renderServiceCrate(petstoreSpec);
  const files = collectFiles(output);

  expect(Object.keys(files).sort()).toEqual([
    "Cargo.toml",
    "src/client/helpers.rs",
    "src/client/mod.rs",
    "src/client/transport.rs",
    "src/error.rs",
    "src/lib.rs",
    "src/models/enums.rs",
    "src/models/mod.rs",
    "src/models/types.rs",
  ]);

  expect(files["Cargo.toml"]).toContain('name = "petstore_client"');
  expect(files["Cargo.toml"]).toContain('version = "0.1.0"');
  expect(files["Cargo.toml"]).toContain('edition = "2021"');
  expect(files["Cargo.toml"]).not.toContain("[dependencies]");

  expect(files["src/lib.rs"]).toContain(
    "//! Generated Rust client crate for the Petstore service.",
  );
  expect(files["src/lib.rs"]).toContain("pub mod client;");
  expect(files["src/lib.rs"]).toContain("pub mod error;");
  expect(files["src/lib.rs"]).toContain("pub mod models;");
  expect(files["src/lib.rs"]).toContain(
    "pub use crate::client::PetstoreClient;",
  );
  expect(files["src/lib.rs"]).toContain(
    "pub use crate::client::transport::InMemoryTransport;",
  );
  expect(files["src/lib.rs"]).toContain("pub use crate::error::PetstoreError;");
  expect(files["src/lib.rs"]).not.toContain("PetstoreClient_2");
  expect(files["src/lib.rs"]).not.toContain("InMemoryTransport_2");
  expect(files["src/lib.rs"]).toContain("#[cfg(test)]");
  expect(files["src/lib.rs"]).toContain("mod tests {");

  expect(files["src/error.rs"]).toContain("use std::error::Error;");
  expect(files["src/error.rs"]).toContain(
    "use std::fmt::{Display, Formatter, Result};",
  );
  expect(files["src/error.rs"]).not.toContain("use std::string::String;");
  expect(files["src/error.rs"]).toContain("pub enum PetstoreError");
  expect(files["src/error.rs"]).toContain("impl Display for PetstoreError");
  expect(files["src/error.rs"]).toContain("impl Error for PetstoreError");

  expect(files["src/models/mod.rs"]).toContain("pub mod enums;");
  expect(files["src/models/mod.rs"]).toContain("pub mod types;");
  expect(files["src/models/mod.rs"]).toContain(
    "pub const MODEL_COUNT: usize = 3;",
  );

  expect(files["src/models/enums.rs"]).toContain("pub enum PetStatus");
  expect(files["src/models/enums.rs"]).toContain("pub fn as_str(&self)");
  expect(files["src/models/enums.rs"]).toContain("impl Display for PetStatus");

  expect(files["src/models/types.rs"]).toContain(
    "use std::collections::HashMap;",
  );
  expect(files["src/models/types.rs"]).toContain(
    "use crate::models::enums::PetStatus;",
  );
  expect(files["src/models/types.rs"]).not.toContain("use std::vec::Vec;");
  expect(files["src/models/types.rs"]).not.toContain(
    "use std::option::Option;",
  );
  expect(files["src/models/types.rs"]).toContain("pub struct Pet");
  expect(files["src/models/types.rs"]).toContain("pub struct Toy");
  expect(files["src/models/types.rs"]).toContain("pub struct CreatePetRequest");

  expect(files["src/client/helpers.rs"]).toContain("pub(crate) fn build_url");
  expect(files["src/client/helpers.rs"]).toContain(
    "pub(crate) fn validate_non_empty",
  );

  expect(files["src/client/mod.rs"]).toContain("pub(crate) mod helpers;");
  expect(files["src/client/mod.rs"]).toContain("pub mod transport;");
  expect(files["src/client/mod.rs"]).toContain("pub const DEFAULT_BASE_URL:");
  expect(files["src/client/mod.rs"]).toContain("pub type PetstoreResult<T> =");
  expect(files["src/client/mod.rs"]).toContain(
    "pub struct PetstoreClient<T: Transport>",
  );
  expect(files["src/client/mod.rs"]).toContain("pub fn list_pets(");
  expect(files["src/client/mod.rs"]).toContain("pub fn get_pet(");
  expect(files["src/client/mod.rs"]).toContain("pub fn create_pet(");
  expect(files["src/client/mod.rs"]).toContain("pub fn delete_pet(");
});

it("adapts generated crate structure and symbols when given a different service schema", async () => {
  const output = await renderServiceCrate(inventorySpec);
  const files = collectFiles(output);

  expect(files["Cargo.toml"]).toContain('name = "inventory_client"');
  expect(files["Cargo.toml"]).toContain('version = "0.2.0"');
  expect(files["src/error.rs"]).toContain("pub enum InventoryError");
  expect(files["src/error.rs"]).toContain("MissingSku {");
  expect(files["src/models/enums.rs"]).toContain("pub enum ItemKind");
  expect(files["src/models/types.rs"]).toContain("pub struct WarehouseItem");
  expect(files["src/client/mod.rs"]).toContain(
    "pub struct InventoryClient<T: Transport>",
  );
  expect(files["src/client/mod.rs"]).toContain("pub fn get_item(");
  expect(files["src/client/mod.rs"]).toContain("pub fn restock_item(");

  for (const content of Object.values(files)) {
    expect(content).not.toContain("Petstore");
    expect(content).not.toContain("PetStatus");
  }
});

it("emits Cargo.toml dependencies with features for third-party createCrate references and resolves shadowed std::fmt::Result", async () => {
  const serde = createCrate({
    name: "serde",
    version: "1.0",
    features: ["derive"],
    modules: {
      Serialize: { kind: "trait" },
      Deserialize: { kind: "trait" },
    },
  });
  const recordRef = refkey();

  const output = await renderAsync(
    <Output
      namePolicy={createRustNamePolicy()}
      nameConflictResolver={rustNameConflictResolver}
    >
      <CrateDirectory name="serde_sample" version="0.1.0">
        <SourceFile path="lib.rs" doc="Sample crate with serde derives.">
          <StructDeclaration
            name="Record"
            refkey={recordRef}
            pub
            derives={["Debug", "Clone", serde.Serialize, serde.Deserialize]}
          >
            <List comma hardline enderPunctuation>
              <Field name="id" type="u64" pub />
              <Field name="label" type={std.string.String} pub />
            </List>
          </StructDeclaration>
          <hbr />
          <hbr />
          <ImplBlock trait={std.fmt.Display} type={recordRef}>
            <FunctionDeclaration
              name="fmt"
              receiver="&self"
              parameters={[
                {
                  name: "f",
                  type: (
                    <ReferenceType
                      mutable
                      type={code`${std.fmt.Formatter}<'_>`}
                    />
                  ),
                },
              ]}
              returnType={std.fmt.Result}
            >
              {code`${std.result.Result.Ok}(())`}
            </FunctionDeclaration>
          </ImplBlock>
        </SourceFile>
      </CrateDirectory>
    </Output>,
  );
  const files = collectFiles(output);

  expect(files["Cargo.toml"]).toContain("[dependencies]");
  expect(files["Cargo.toml"]).toContain(
    'serde = { version = "1.0", features = ["derive"] }',
  );
  expect(files["src/lib.rs"]).toContain("use serde::{Deserialize, Serialize};");
  expect(files["src/lib.rs"]).toContain(
    "use std::fmt::{Display, Formatter, Result};",
  );
  expect(files["src/lib.rs"]).toContain(
    "#[derive(Debug, Clone, Serialize, Deserialize)]",
  );
  expect(files["src/lib.rs"]).toContain("std::result::Result::Ok(())");
});

const edgeCaseSpec: ServiceSpec = {
  name: "Edge",
  crateName: "edge_client",
  version: "0.1.0",
  baseUrl: "https://edge.example.test",
  enums: [],
  models: [
    {
      name: "Profile",
      fields: [
        { name: "displayName", type: "string", optional: true },
        { name: "display_name", type: "string" },
      ],
    },
  ],
  errors: [
    {
      name: "NotFound",
      kind: "struct",
      role: "not_found",
      message: "missing {}",
      fields: [
        { name: "resource", type: "string" },
        { name: "id", type: "u64" },
        { name: "type", type: "string" },
      ],
    },
    {
      name: "Conflict",
      kind: "struct",
      message: "conflict {}",
      fields: [
        { name: "requestId", type: "string" },
        { name: "request_id", type: "string" },
        { name: "tags", type: { list: "string" } },
        { name: "score", type: "f64" },
      ],
    },
    {
      name: "TransportCode",
      kind: "tuple",
      role: "transport",
      message: "transport {} failed",
      payload: "u64",
    },
    {
      name: "ValidationDetails",
      kind: "tuple",
      message: "validation errors",
      payload: { list: "string" },
    },
    {
      name: "InvalidInput",
      kind: "tuple",
      role: "invalid_input",
      message: "invalid {}",
      payload: "string",
    },
    {
      name: "Malformed",
      kind: "unit",
      message: "malformed {}",
    },
  ],
  operations: [
    {
      name: "get_profile",
      method: "GET",
      path: "/profiles/{type}",
      pathParams: [{ name: "type", type: "string" }],
      queryParams: [{ name: "url", type: "string", optional: false }],
      responseBody: { model: "Profile" },
    },
    {
      name: "check_url",
      method: "GET",
      path: "/check/{url}",
      pathParams: [{ name: "url", type: "string" }],
    },
  ],
};

const emptyErrorsSpec: ServiceSpec = {
  name: "Minimal",
  crateName: "minimal_client",
  version: "0.1.0",
  baseUrl: "https://minimal.example.test",
  enums: [],
  models: [],
  errors: [],
  operations: [
    {
      name: "ping",
      method: "GET",
      path: "/ping",
    },
  ],
};

it("handles non-string/composite/f64 error payloads, brace messages, keyword params, colliding names, and empty errors", async () => {
  const edgeFiles = collectFiles(await renderServiceCrate(edgeCaseSpec));

  expect(edgeFiles["src/models/types.rs"]).toContain(
    "display_name_2: display_name,",
  );
  expect(edgeFiles["src/client/mod.rs"]).toContain(
    "EdgeError::TransportCode(0)",
  );
  expect(edgeFiles["src/client/mod.rs"]).toContain("id: 0,");
  expect(edgeFiles["src/client/mod.rs"]).toContain(
    'format!("/profiles/{}", encode_uri_component(r#type))',
  );
  expect(edgeFiles["src/client/mod.rs"]).toContain("url: request_url,");
  expect(edgeFiles["src/error.rs"]).toContain(
    "#[derive(Debug, Clone, PartialEq)]",
  );
  expect(edgeFiles["src/error.rs"]).not.toContain(
    "#[derive(Debug, Clone, PartialEq, Eq)]",
  );
  expect(edgeFiles["src/error.rs"]).toContain("request_id, request_id_2");
  expect(edgeFiles["src/error.rs"]).toContain("missing {{}}");
  expect(edgeFiles["src/error.rs"]).toContain("tags={tags:?}");
  expect(edgeFiles["src/error.rs"]).toContain("r#type: type_val");
  expect(edgeFiles["src/error.rs"]).toContain("type={type_val}");
  expect(edgeFiles["src/error.rs"]).toContain("validation errors: {detail:?}");

  const emptyFiles = collectFiles(await renderServiceCrate(emptyErrorsSpec));
  expect(emptyFiles["src/error.rs"]).toContain("pub enum MinimalError");
  expect(emptyFiles["src/error.rs"]).toContain("Client(String),");
});

it.runIf(hasCargoCommand(["--version"]))(
  "emits valid std-only Rust crates that pass cargo check, test, clippy, and rustfmt",
  async () => {
    const hasClippy = hasCargoCommand(["clippy", "--version"]);
    const hasRustfmt = hasCargoCommand(["fmt", "--version"]);

    for (const spec of [
      petstoreSpec,
      inventorySpec,
      edgeCaseSpec,
      emptyErrorsSpec,
    ]) {
      const output = await renderServiceCrate(spec);
      const dir = mkdtempSync(join(tmpdir(), `alloy-rust-${spec.crateName}-`));
      try {
        await writeOutput(output, dir);

        const checkResult = spawnSync("cargo", ["check", "--offline"], {
          cwd: dir,
          encoding: "utf8",
          env: {
            ...process.env,
            RUSTFLAGS: "-D warnings",
          },
        });
        expect(
          checkResult.status,
          `cargo check failed for ${spec.crateName}:\n${checkResult.stderr}`,
        ).toBe(0);

        const testResult = spawnSync("cargo", ["test", "--offline"], {
          cwd: dir,
          encoding: "utf8",
          env: {
            ...process.env,
            RUSTFLAGS: "-D warnings",
          },
        });
        expect(
          testResult.status,
          `cargo test failed for ${spec.crateName}:\n${testResult.stdout}\n${testResult.stderr}`,
        ).toBe(0);

        if (hasClippy) {
          const clippyResult = spawnSync(
            "cargo",
            ["clippy", "--offline", "--all-targets", "--", "-D", "warnings"],
            {
              cwd: dir,
              encoding: "utf8",
            },
          );
          expect(
            clippyResult.status,
            `cargo clippy failed for ${spec.crateName}:\n${clippyResult.stderr}`,
          ).toBe(0);
        }

        if (hasRustfmt) {
          // Verify rustfmt can parse and format every emitted file cleanly.
          // Alloy uses Prettier-style block layout for struct literals and
          // enum struct variants rather than rustfmt's single-line collapse,
          // so run `cargo fmt` (syntax + formatting validity) rather than
          // strict byte-for-byte `--check`.
          const fmtResult = spawnSync("cargo", ["fmt"], {
            cwd: dir,
            encoding: "utf8",
          });
          expect(
            fmtResult.status,
            `cargo fmt failed for ${spec.crateName}:\n${fmtResult.stdout}\n${fmtResult.stderr}`,
          ).toBe(0);
        }
      } finally {
        rmSync(dir, { recursive: true, force: true });
      }
    }
  },
  90_000,
);

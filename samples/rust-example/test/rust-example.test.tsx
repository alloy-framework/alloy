import { spawnSync } from "node:child_process";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

import {
  writeOutput,
  type OutputDirectory,
  type OutputFile,
} from "@alloy-js/core";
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

function hasCargoToolchain(): boolean {
  const result = spawnSync("cargo", ["--version"], { stdio: "ignore" });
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
  expect(files["Cargo.toml"]).toContain('path = "src/lib.rs"');
  expect(files["Cargo.toml"]).not.toContain("[dependencies]");

  expect(files["src/lib.rs"]).toContain(
    "//! Generated Rust client crate for the Petstore service.",
  );
  expect(files["src/lib.rs"]).toContain("pub mod client;");
  expect(files["src/lib.rs"]).toContain("pub mod error;");
  expect(files["src/lib.rs"]).toContain("pub mod models;");
  expect(files["src/lib.rs"]).toContain("use crate::client::PetstoreClient;");
  expect(files["src/lib.rs"]).toContain(
    "use crate::client::transport::InMemoryTransport;",
  );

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

it.runIf(hasCargoToolchain())(
  "emits valid std-only Rust crates that pass cargo check --offline",
  async () => {
    for (const spec of [petstoreSpec, inventorySpec]) {
      const output = await renderServiceCrate(spec);
      const dir = mkdtempSync(join(tmpdir(), `alloy-rust-${spec.crateName}-`));
      try {
        await writeOutput(output, dir);
        const result = spawnSync("cargo", ["check", "--offline"], {
          cwd: dir,
          encoding: "utf8",
          env: {
            ...process.env,
            RUSTFLAGS: "-D warnings",
          },
        });
        expect(
          result.status,
          `cargo check failed for ${spec.crateName}:\n${result.stderr}`,
        ).toBe(0);
      } finally {
        rmSync(dir, { recursive: true, force: true });
      }
    }
  },
  60_000,
);

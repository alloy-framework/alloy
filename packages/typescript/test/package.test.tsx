import { Output, refkey } from "@alloy-js/core";
import { expect, it } from "vitest";

import * as ts from "../src/components/index.js";
import { PackageDirectory } from "../src/components/PackageDirectory.js";

it("exports source files", () => {
  expect(
    <Output>
      <PackageDirectory name="greeting-js" path="." version="1.0.0">
        <ts.SourceFile path="greeting.ts">
          <ts.FunctionDeclaration
            name="getGreeting"
            refkey={refkey("getGreeting")}
          >
            return "Hello world!";
          </ts.FunctionDeclaration>
        </ts.SourceFile>

        <ts.SourceFile export path="printing.ts">
          <ts.VarDeclaration name="greeting">
            {refkey("getGreeting")}()
          </ts.VarDeclaration>
          ;<hbr />
          <ts.FunctionDeclaration
            export
            name="printGreeting"
            refkey={refkey("printGreeting")}
          >
            console.log(greeting);
          </ts.FunctionDeclaration>
        </ts.SourceFile>

        <ts.BarrelFile export="." />
      </PackageDirectory>
    </Output>,
  ).toRenderTo({
    "greeting.ts": `
      function getGreeting() {
        return "Hello world!";
      }
    `,
    "printing.ts": `
      import { getGreeting } from "./greeting.js";

      const greeting = getGreeting();
      export function printGreeting() {
        console.log(greeting);
      }
    `,
    "index.ts": `
      export * from "./greeting.js";
      export * from "./printing.js";
    `,
    "package.json": `
      {
        "name": "greeting-js",
        "version": "1.0.0",
        "type": "module",
        "devDependencies": {
          "typescript": "^7.1.1-rc"
        },
        "exports": {
          "./printing.js": "./dist/printing.js",
          ".": "./dist/index.js"
        }
      }
    `,
    "tsconfig.json": expect.anything(),
  });
});

it("combines ref'd exports with explicit exports", () => {
  expect(
    <Output>
      <PackageDirectory
        name="greeting-js"
        path="."
        version="1.0.0"
        devDependencies={{ typescript: "^5.5.2" }}
        exports={{
          "./foo": "./foo/test.js",
        }}
      >
        <ts.SourceFile export="." path="index.ts">
          <ts.FunctionDeclaration
            export
            name="printGreeting"
            refkey={refkey("printGreeting")}
          >
            console.log(greeting);
          </ts.FunctionDeclaration>
        </ts.SourceFile>
      </PackageDirectory>
    </Output>,
  ).toRenderTo({
    "index.ts": `
      export function printGreeting() {
        console.log(greeting);
      }
    `,
    "package.json": `
      {
        "name": "greeting-js",
        "version": "1.0.0",
        "type": "module",
        "devDependencies": {
          "typescript": "^5.5.2"
        },
        "exports": {
          "./foo": "./foo/test.js",
          ".": "./dist/index.js"
        }
      }
    `,
    "tsconfig.json": expect.anything(),
  });
});

it("keeps the emitted files and package exports aligned for a source directory", () => {
  expect(
    <Output>
      <PackageDirectory
        name="greeting-js"
        version="1.0.0"
        tsConfig={{ outDir: "lib" }}
      >
        <ts.SourceFile export="." path="src/index.ts">
          export const greeting = "Hello world!";
        </ts.SourceFile>
      </PackageDirectory>
    </Output>,
  ).toRenderTo({
    "src/index.ts": expect.anything(),
    "package.json": expect.stringContaining('".": "./lib/index.js"'),
    "tsconfig.json": expect.stringContaining(
      '"rootDir": "src",\n    "outDir": "lib"',
    ),
  });
});

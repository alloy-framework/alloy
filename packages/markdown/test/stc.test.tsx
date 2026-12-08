import { Output } from "@alloy-js/core";
import { expect, it } from "vitest";

import * as md from "../src/components/stc/index.js";

it("renders Markdown components with STC", () => {
  expect(
    <Output>
      {md.SourceFile({ path: "test.md" }).children(
        md.Section({ heading: "Guide" }).children(
          md.Code({ lang: "ts" }).text`
const answer = 42;
          `,
        ),
      )}
    </Output>,
  ).toRenderTo({
    "test.md": "# Guide\n\n```ts\nconst answer = 42;\n```",
  });
});

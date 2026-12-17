import { expect, it } from "vitest";

import * as py from "../src/components/stc/index.js";
import { TestOutputDirectory } from "./utils.jsx";

it("renders Python components with STC", () => {
  expect(
    <TestOutputDirectory>
      {py
        .SourceFile({ path: "test.py" })
        .children(
          py.FunctionDeclaration({ name: "answer", returnType: "int" })
            .code`return 42`,
        )}
    </TestOutputDirectory>,
  ).toRenderTo({
    "test.py": `
    def answer() -> int:
        return 42

  `,
  });
});

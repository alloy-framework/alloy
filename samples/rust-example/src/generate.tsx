import { writeOutput } from "@alloy-js/core";

import { renderServiceCrate } from "./index.js";
import { petstoreSpec } from "./schema.js";

const output = await renderServiceCrate(petstoreSpec);
await writeOutput(output, "./alloy-output");

import { Output, renderAsync, type OutputDirectory } from "@alloy-js/core";
import { createRustNamePolicy, rustNameConflictResolver } from "@alloy-js/rust";

import { ServiceCrate } from "./components/service-crate.jsx";
import { petstoreSpec, type ServiceSpec } from "./schema.js";

export {
  ServiceCrate,
  type ServiceCrateProps,
} from "./components/service-crate.jsx";
export {
  createServiceContext,
  ServiceContext,
  useService,
  type ServiceContextValue,
  type ServiceRefs,
} from "./context/service-context.js";
export * from "./schema.js";

export async function renderServiceCrate(
  spec: ServiceSpec = petstoreSpec,
): Promise<OutputDirectory> {
  const namePolicy = createRustNamePolicy();

  return renderAsync(
    <Output
      namePolicy={namePolicy}
      nameConflictResolver={rustNameConflictResolver}
    >
      <ServiceCrate spec={spec} />
    </Output>,
  );
}

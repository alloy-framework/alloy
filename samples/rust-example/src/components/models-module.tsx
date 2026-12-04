import { For, Show, type Children } from "@alloy-js/core";
import {
  ConstDeclaration,
  ModuleDirectory,
  SourceFile,
  ValueExpression,
} from "@alloy-js/rust";

import { useService } from "../context/service-context.js";
import { ModelEnum } from "./model-enum.jsx";
import { ModelStruct } from "./model-struct.jsx";

export function ModelsModule(): Children {
  const { spec } = useService();

  return (
    <ModuleDirectory path="models" pub>
      <SourceFile
        path="mod.rs"
        doc={`Domain models and enums for the ${spec.name} service.`}
      >
        <ConstDeclaration
          name="model_count"
          pub
          type="usize"
          doc="Number of schema-defined model structs in this crate."
        >
          <ValueExpression value={spec.models.length} />
        </ConstDeclaration>
      </SourceFile>
      <Show when={spec.enums.length > 0}>
        <SourceFile
          path="enums.rs"
          pub
          doc={`Schema-defined enums for the ${spec.name} service.`}
        >
          <For each={spec.enums} doubleHardline>
            {(enumSpec) => <ModelEnum enumSpec={enumSpec} />}
          </For>
        </SourceFile>
      </Show>
      <Show when={spec.models.length > 0}>
        <SourceFile
          path="types.rs"
          pub
          doc={`Schema-defined structs for the ${spec.name} service.`}
        >
          <For each={spec.models} doubleHardline>
            {(model) => <ModelStruct model={model} />}
          </For>
        </SourceFile>
      </Show>
    </ModuleDirectory>
  );
}

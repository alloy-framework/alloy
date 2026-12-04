import { For, Show, type Children } from "@alloy-js/core";
import {
  ConstDeclaration,
  InnerDocComment,
  ModuleDirectory,
  SourceFile,
  Value,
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
        header={
          <InnerDocComment>
            {`Domain models and enums for the ${spec.name} service.`}
          </InnerDocComment>
        }
      >
        <ConstDeclaration
          name="model_count"
          pub
          type="usize"
          doc="Number of schema-defined model structs in this crate."
        >
          <Value value={spec.models.length} />
        </ConstDeclaration>
      </SourceFile>
      <Show when={spec.enums.length > 0}>
        <SourceFile
          path="enums.rs"
          pub
          header={
            <InnerDocComment>
              {`Schema-defined enums for the ${spec.name} service.`}
            </InnerDocComment>
          }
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
          header={
            <InnerDocComment>
              {`Schema-defined structs for the ${spec.name} service.`}
            </InnerDocComment>
          }
        >
          <For each={spec.models} doubleHardline>
            {(model) => <ModelStruct model={model} />}
          </For>
        </SourceFile>
      </Show>
    </ModuleDirectory>
  );
}

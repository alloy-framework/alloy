import { code, For, refkey, Show, type Children } from "@alloy-js/core";
import {
  Field,
  FieldInit,
  FunctionDeclaration,
  ImplBlock,
  StructDeclaration,
  StructExpression,
  useRustNamePolicy,
  Value,
} from "@alloy-js/rust";

import type { FieldSpec, ModelSpec } from "../schema.js";
import { TypeExpression } from "./type-ref.jsx";

export interface ModelStructProps {
  model: ModelSpec;
}

export function ModelStruct(props: ModelStructProps): Children {
  const namePolicy = useRustNamePolicy();
  const modelRef = refkey(props.model);
  const requiredFields = props.model.fields.filter((field) => !field.optional);
  const optionalFields = props.model.fields.filter((field) => field.optional);

  const paramRef = (field: FieldSpec) =>
    refkey(props.model, "new-param", field);

  return (
    <>
      <StructDeclaration
        name={props.model.name}
        refkey={modelRef}
        pub
        derives={["Debug", "Clone", "PartialEq"]}
        doc={props.model.doc}
      >
        <For each={props.model.fields} hardline>
          {(field) => (
            <Field
              name={field.name}
              refkey={refkey(field)}
              type={
                <TypeExpression type={field.type} optional={field.optional} />
              }
              pub
              doc={field.doc}
            />
          )}
        </For>
      </StructDeclaration>
      <hbr />
      <hbr />
      <ImplBlock type={modelRef}>
        <FunctionDeclaration
          name="new"
          pub
          receiver="none"
          doc={`Creates a new ${props.model.name} with required fields populated.`}
          parameters={requiredFields.map((field) => ({
            name: field.name,
            type: <TypeExpression type={field.type} />,
            refkey: paramRef(field),
          }))}
          returnType="Self"
        >
          <StructExpression type="Self">
            <For each={props.model.fields} hardline>
              {(field) => (
                <FieldInit name={namePolicy.getName(field.name, "field")}>
                  {field.optional ? <Value value={null} /> : paramRef(field)}
                </FieldInit>
              )}
            </For>
          </StructExpression>
        </FunctionDeclaration>
        <Show when={optionalFields.length > 0}>
          <hbr />
          <hbr />
          <For each={optionalFields} doubleHardline>
            {(field) => {
              const valueParamRef = refkey(props.model, "with-param", field);
              const rustFieldName = namePolicy.getName(field.name, "field");
              return (
                <FunctionDeclaration
                  name={`with_${field.name}`}
                  pub
                  receiver="mut self"
                  doc={`Sets the optional \`${rustFieldName}\` field.`}
                  parameters={[
                    {
                      name: field.name,
                      type: <TypeExpression type={field.type} />,
                      refkey: valueParamRef,
                    },
                  ]}
                  returnType="Self"
                >
                  {code`self.${rustFieldName} = Some(${valueParamRef});`}
                  <hbr />
                  self
                </FunctionDeclaration>
              );
            }}
          </For>
        </Show>
      </ImplBlock>
    </>
  );
}

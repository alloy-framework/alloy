import {
  code,
  computed,
  For,
  namekey,
  refkey,
  Show,
  useBinder,
  type Children,
  type Refkey,
} from "@alloy-js/core";
import {
  Field,
  FieldInit,
  FunctionDeclaration,
  ImplBlock,
  StructDeclaration,
  StructExpression,
} from "@alloy-js/rust";
import { std } from "@alloy-js/rust/builtins";

import type { FieldSpec, ModelSpec } from "../schema.js";
import { TypeExpression } from "./type-ref.jsx";

export interface ModelStructProps {
  model: ModelSpec;
}

interface ConstructorFieldInitProps {
  fieldRef: Refkey;
  paramRef: Refkey;
}

function ConstructorFieldInit(props: ConstructorFieldInitProps): Children {
  const binder = useBinder();
  const useShorthand = computed(() => {
    const fieldSym = binder?.getSymbolForRefkey(props.fieldRef).value;
    const paramSym = binder?.getSymbolForRefkey(props.paramRef).value;
    return (
      fieldSym !== undefined &&
      paramSym !== undefined &&
      fieldSym.name === paramSym.name
    );
  });

  return (
    <>
      <Show when={useShorthand.value}>
        <FieldInit refkey={props.fieldRef} />
      </Show>
      <Show when={!useShorthand.value}>
        <FieldInit refkey={props.fieldRef}>{props.paramRef}</FieldInit>
      </Show>
    </>
  );
}

export function ModelStruct(props: ModelStructProps): Children {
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
        <For each={props.model.fields} comma hardline enderPunctuation>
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
          doc={`Creates a new ${props.model.name} with required fields populated.`}
          parameters={requiredFields.map((field) => ({
            name: field.name,
            type: <TypeExpression type={field.type} />,
            refkey: paramRef(field),
          }))}
          returnType="Self"
        >
          <StructExpression type="Self">
            <For each={props.model.fields} comma hardline enderPunctuation>
              {(field) =>
                field.optional ? (
                  <FieldInit refkey={refkey(field)}>
                    {std.option.Option.None}
                  </FieldInit>
                ) : (
                  <ConstructorFieldInit
                    fieldRef={refkey(field)}
                    paramRef={paramRef(field)}
                  />
                )
              }
            </For>
          </StructExpression>
        </FunctionDeclaration>
        <Show when={optionalFields.length > 0}>
          <hbr />
          <hbr />
          <For each={optionalFields} doubleHardline>
            {(field) => {
              const valueParam = namekey(field.name);
              return (
                <FunctionDeclaration
                  name={`with_${field.name}`}
                  pub
                  receiver="mut self"
                  doc={`Sets the optional \`${field.name}\` field.`}
                  parameters={[
                    {
                      name: valueParam,
                      type: <TypeExpression type={field.type} />,
                    },
                  ]}
                  returnType="Self"
                >
                  {code`${refkey(field)} = ${std.option.Option.Some}(${valueParam});`}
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

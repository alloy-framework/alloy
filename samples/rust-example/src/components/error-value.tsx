import { code, For, memberRefkey, refkey, type Children } from "@alloy-js/core";
import { FieldInit, StructExpression } from "@alloy-js/rust";

import { useService } from "../context/service-context.js";
import type { ErrorVariantSpec } from "../schema.js";
import { DefaultValueExpression } from "./type-ref.jsx";

export interface ErrorValueExpressionProps {
  variant: ErrorVariantSpec;
  message: Children;
  resource?: Children;
  id?: Children;
}

export function ErrorValueExpression(
  props: ErrorValueExpressionProps,
): Children {
  const { refs } = useService();
  const variantRef = memberRefkey(refs.errorType, refkey(props.variant));

  if (props.variant.kind === "tuple") {
    const payloadType = props.variant.payload ?? "string";
    const payloadValue: Children =
      payloadType === "string" ? (
        props.message
      ) : (
        <DefaultValueExpression type={payloadType} />
      );
    return code`${variantRef}(${payloadValue})`;
  }

  if (props.variant.kind === "struct") {
    const fields = props.variant.fields ?? [];
    return (
      <StructExpression type={variantRef}>
        <For each={fields} comma hardline enderPunctuation>
          {(field) => {
            let value: Children;
            if (field.type === "string") {
              if (field.name === "resource" && props.resource !== undefined) {
                value = props.resource;
              } else if (field.name === "id" && props.id !== undefined) {
                value = props.id;
              } else {
                value = props.message;
              }
            } else {
              value = <DefaultValueExpression type={field.type} />;
            }
            return <FieldInit refkey={refkey(field)}>{value}</FieldInit>;
          }}
        </For>
      </StructExpression>
    );
  }

  return variantRef;
}

import { code, For, memberRefkey, refkey, type Children } from "@alloy-js/core";
import {
  FieldInit,
  Reference,
  StructExpression,
  useRustNamePolicy,
} from "@alloy-js/rust";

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
  const namePolicy = useRustNamePolicy();
  const variantRef = memberRefkey(refs.errorType, refkey(props.variant));

  if (props.variant.kind === "tuple") {
    return code`${variantRef}(${props.message})`;
  }

  if (props.variant.kind === "struct") {
    const fields = props.variant.fields ?? [];
    return (
      <StructExpression type={variantRef}>
        <For each={fields} hardline>
          {(field) => {
            const rustName = namePolicy.getName(field.name, "field");
            let value: Children;
            if (field.name === "resource" && props.resource !== undefined) {
              value = props.resource;
            } else if (field.name === "id" && props.id !== undefined) {
              value = props.id;
            } else if (field.type === "string") {
              value = props.message;
            } else {
              value = <DefaultValueExpression type={field.type} />;
            }
            return <FieldInit name={rustName}>{value}</FieldInit>;
          }}
        </For>
      </StructExpression>
    );
  }

  return <Reference refkey={variantRef} />;
}

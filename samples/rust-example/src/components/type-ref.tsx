import { code, For, memberRefkey, refkey, type Children } from "@alloy-js/core";
import {
  FieldInit,
  FunctionCallExpression,
  Reference,
  StructExpression,
  useRustNamePolicy,
  Value,
} from "@alloy-js/rust";
import { std } from "@alloy-js/rust/builtins";

import { useService } from "../context/service-context.js";
import type { PrimitiveType, TypeRef } from "../schema.js";

export interface TypeExpressionProps {
  type: TypeRef;
  optional?: boolean;
}

export interface DefaultValueExpressionProps {
  type: TypeRef;
}

function renderPrimitive(type: PrimitiveType): Children {
  switch (type) {
    case "string":
      return std.string.String;
    case "i64":
    case "u64":
    case "f64":
    case "bool":
      return type;
  }
}

export function TypeExpression(props: TypeExpressionProps): Children {
  const { resolveModel, resolveEnum } = useService();

  const renderBase = (typeRef: TypeRef): Children => {
    if (typeof typeRef === "string") {
      return renderPrimitive(typeRef);
    }
    if ("model" in typeRef) {
      const model = resolveModel(typeRef.model);
      return <Reference refkey={refkey(model)} />;
    }
    if ("enum" in typeRef) {
      const enumSpec = resolveEnum(typeRef.enum);
      return <Reference refkey={refkey(enumSpec)} />;
    }
    if ("list" in typeRef) {
      return code`${std.vec.Vec}<${renderBase(typeRef.list)}>`;
    }
    return code`${std.collections.HashMap}<${std.string.String}, ${renderBase(typeRef.map)}>`;
  };

  const base = renderBase(props.type);
  if (props.optional) {
    return code`${std.option.Option}<${base}>`;
  }
  return base;
}

export function DefaultValueExpression(
  props: DefaultValueExpressionProps,
): Children {
  const { resolveModel, resolveEnum } = useService();
  const namePolicy = useRustNamePolicy();

  const renderDefault = (typeRef: TypeRef): Children => {
    if (typeof typeRef === "string") {
      switch (typeRef) {
        case "string":
          return <FunctionCallExpression target={std.string.String.new} />;
        case "i64":
        case "u64":
          return <Value value={0} />;
        case "f64":
          return "0.0";
        case "bool":
          return <Value value={false} />;
      }
    }
    if ("list" in typeRef) {
      return <FunctionCallExpression target={std.vec.Vec.new} />;
    }
    if ("map" in typeRef) {
      return <FunctionCallExpression target={std.collections.HashMap.new} />;
    }
    if ("enum" in typeRef) {
      const enumSpec = resolveEnum(typeRef.enum);
      const firstVariant = enumSpec.variants[0];
      return (
        <Reference
          refkey={memberRefkey(refkey(enumSpec), refkey(firstVariant))}
        />
      );
    }

    const model = resolveModel(typeRef.model);
    return (
      <StructExpression type={refkey(model)}>
        <For each={model.fields} hardline>
          {(field) => (
            <FieldInit name={namePolicy.getName(field.name, "field")}>
              {field.optional ? (
                <Value value={null} />
              ) : (
                renderDefault(field.type)
              )}
            </FieldInit>
          )}
        </For>
      </StructExpression>
    );
  };

  return renderDefault(props.type);
}

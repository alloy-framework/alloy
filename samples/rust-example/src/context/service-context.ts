import { createContext, refkey, useContext, type Refkey } from "@alloy-js/core";

import type {
  EnumSpec,
  ErrorVariantSpec,
  ModelSpec,
  ServiceSpec,
} from "../schema.js";

export interface ServiceRefs {
  errorType: Refkey;
  resultAlias: Refkey;
  headersAlias: Refkey;
  requestStruct: Refkey;
  responseStruct: Refkey;
  transportTrait: Refkey;
  inMemoryTransportStruct: Refkey;
  inMemoryDefaultStatusField: Refkey;
  clientStruct: Refkey;
  clientBaseUrlField: Refkey;
  clientDefaultHeadersField: Refkey;
  clientTransportField: Refkey;
  defaultBaseUrlConst: Refkey;
  apiVersionConst: Refkey;
  encodeUriComponentFn: Refkey;
  buildUrlFn: Refkey;
  validateNonEmptyFn: Refkey;
  createInMemoryClientFn: Refkey;
}

export interface ServiceContextValue {
  spec: ServiceSpec;
  errors: readonly ErrorVariantSpec[];
  hasStringPathParams: boolean;
  refs: ServiceRefs;
  resolveModel: (name: string) => ModelSpec;
  resolveEnum: (name: string) => EnumSpec;
  findErrorVariant: (
    role: NonNullable<ErrorVariantSpec["role"]>,
  ) => ErrorVariantSpec | undefined;
}

export const ServiceContext = createContext<ServiceContextValue>();

export function useService(): ServiceContextValue {
  const ctx = useContext(ServiceContext);
  if (!ctx) {
    throw new Error("useService must be called within a ServiceContext.");
  }
  return ctx;
}

export function createServiceContext(spec: ServiceSpec): ServiceContextValue {
  const modelsByName = new Map(spec.models.map((model) => [model.name, model]));
  const enumsByName = new Map(
    spec.enums.map((enumSpec) => [enumSpec.name, enumSpec]),
  );

  const errors: readonly ErrorVariantSpec[] =
    spec.errors.length > 0
      ? spec.errors
      : [
          {
            name: "Client",
            kind: "tuple",
            role: "transport",
            message: "client error",
            payload: "string",
            doc: "Fallback error returned when no custom error variants are declared.",
          },
        ];

  const refs: ServiceRefs = {
    errorType: refkey(spec, "error"),
    resultAlias: refkey(spec, "result"),
    headersAlias: refkey(spec, "headers"),
    requestStruct: refkey(spec, "request"),
    responseStruct: refkey(spec, "response"),
    transportTrait: refkey(spec, "transport"),
    inMemoryTransportStruct: refkey(spec, "in-memory-transport"),
    inMemoryDefaultStatusField: refkey(spec, "in-memory-default-status"),
    clientStruct: refkey(spec, "client"),
    clientBaseUrlField: refkey(spec, "client-base-url"),
    clientDefaultHeadersField: refkey(spec, "client-default-headers"),
    clientTransportField: refkey(spec, "client-transport"),
    defaultBaseUrlConst: refkey(spec, "default-base-url"),
    apiVersionConst: refkey(spec, "api-version"),
    encodeUriComponentFn: refkey(spec, "encode-uri-component"),
    buildUrlFn: refkey(spec, "build-url"),
    validateNonEmptyFn: refkey(spec, "validate-non-empty"),
    createInMemoryClientFn: refkey(spec, "create-in-memory-client"),
  };

  const hasStringPathParams = spec.operations.some((op) =>
    (op.pathParams ?? []).some((param) => param.type === "string"),
  );

  return {
    spec,
    errors,
    hasStringPathParams,
    refs,
    resolveModel(name: string): ModelSpec {
      const model = modelsByName.get(name);
      if (!model) {
        throw new Error(`Unknown model "${name}" in service "${spec.name}".`);
      }
      return model;
    },
    resolveEnum(name: string): EnumSpec {
      const enumSpec = enumsByName.get(name);
      if (!enumSpec) {
        throw new Error(`Unknown enum "${name}" in service "${spec.name}".`);
      }
      return enumSpec;
    },
    findErrorVariant(role) {
      return errors.find((variant) => variant.role === role);
    },
  };
}

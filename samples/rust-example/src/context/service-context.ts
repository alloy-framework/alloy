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
  clientStruct: Refkey;
  defaultBaseUrlConst: Refkey;
  apiVersionConst: Refkey;
  buildUrlFn: Refkey;
  validateNonEmptyFn: Refkey;
}

export interface ServiceContextValue {
  spec: ServiceSpec;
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

  const refs: ServiceRefs = {
    errorType: refkey(spec, "error"),
    resultAlias: refkey(spec, "result"),
    headersAlias: refkey(spec, "headers"),
    requestStruct: refkey(spec, "request"),
    responseStruct: refkey(spec, "response"),
    transportTrait: refkey(spec, "transport"),
    inMemoryTransportStruct: refkey(spec, "in-memory-transport"),
    clientStruct: refkey(spec, "client"),
    defaultBaseUrlConst: refkey(spec, "default-base-url"),
    apiVersionConst: refkey(spec, "api-version"),
    buildUrlFn: refkey(spec, "build-url"),
    validateNonEmptyFn: refkey(spec, "validate-non-empty"),
  };

  return {
    spec,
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
      return spec.errors.find((variant) => variant.role === role);
    },
  };
}

import { code, For, refkey, type Children } from "@alloy-js/core";
import {
  ConstDeclaration,
  Field,
  FieldInit,
  FunctionCallExpression,
  FunctionDeclaration,
  ImplBlock,
  InnerDocComment,
  MethodChainExpression,
  ModuleDirectory,
  SourceFile,
  StructDeclaration,
  StructExpression,
  TypeAlias,
  Value,
} from "@alloy-js/rust";
import { std } from "@alloy-js/rust/builtins";

import { useService } from "../context/service-context.js";
import { ClientHelpers } from "./client-helpers.jsx";
import { ClientOperation } from "./client-operation.jsx";
import { TransportModule } from "./transport-module.jsx";

export function ClientModule(): Children {
  const { spec, refs } = useService();
  const resultTypeParamRef = refkey(spec, "result-t");
  const structTypeParamRef = refkey(spec, "client-struct-t");
  const implTypeParamRef = refkey(spec, "client-impl-t");
  const newTransportParamRef = refkey(spec, "client-new-transport");
  const withBaseUrlParamRef = refkey(spec, "client-base-url");
  const headerNameParamRef = refkey(spec, "client-header-name");
  const headerValueParamRef = refkey(spec, "client-header-value");

  return (
    <ModuleDirectory path="client" pub>
      <SourceFile
        path="mod.rs"
        header={
          <InnerDocComment>
            {`Service client and generated operation methods for ${spec.name}.`}
          </InnerDocComment>
        }
      >
        <ConstDeclaration
          name="default_base_url"
          refkey={refs.defaultBaseUrlConst}
          pub
          type="&str"
          doc={`Default base URL for the ${spec.name} service.`}
        >
          <Value value={spec.baseUrl} />
        </ConstDeclaration>
        <hbr />
        <ConstDeclaration
          name="api_version"
          refkey={refs.apiVersionConst}
          pub
          type="&str"
          doc="Service schema version."
        >
          <Value value={spec.version} />
        </ConstDeclaration>
        <hbr />
        <hbr />
        <TypeAlias
          name={`${spec.name}Result`}
          refkey={refs.resultAlias}
          pub
          typeParameters={[{ name: "T", refkey: resultTypeParamRef }]}
          doc={`Convenience result alias for ${spec.name} client operations.`}
        >
          {code`${std.result.Result}<${resultTypeParamRef}, ${refs.errorType}>`}
        </TypeAlias>
        <hbr />
        <hbr />
        <StructDeclaration
          name={`${spec.name}Client`}
          refkey={refs.clientStruct}
          pub
          typeParameters={[
            {
              name: "T",
              constraint: refs.transportTrait,
              refkey: structTypeParamRef,
            },
          ]}
          derives={["Debug", "Clone"]}
          doc={`Typed client for calling ${spec.name} service operations.`}
        >
          <Field name="base_url" type={std.string.String} />
          <hbr />
          <Field name="default_headers" type={refs.headersAlias} />
          <hbr />
          <Field name="transport" type={structTypeParamRef} />
        </StructDeclaration>
        <hbr />
        <hbr />
        <ImplBlock
          type={refs.clientStruct}
          typeParameters={[
            {
              name: "T",
              constraint: refs.transportTrait,
              refkey: implTypeParamRef,
            },
          ]}
        >
          <FunctionDeclaration
            name="new"
            pub
            receiver="none"
            parameters={[
              {
                name: "transport",
                type: implTypeParamRef,
                refkey: newTransportParamRef,
              },
            ]}
            returnType="Self"
            doc="Creates a client targeting the default service base URL."
          >
            <FunctionCallExpression
              target="Self::with_base_url"
              args={[refs.defaultBaseUrlConst, newTransportParamRef]}
            />
          </FunctionDeclaration>
          <hbr />
          <hbr />
          <FunctionDeclaration
            name="with_base_url"
            pub
            receiver="none"
            parameters={[
              {
                name: "base_url",
                type: code`impl Into<${std.string.String}>`,
                refkey: withBaseUrlParamRef,
              },
              {
                name: "transport",
                type: implTypeParamRef,
              },
            ]}
            returnType="Self"
            doc="Creates a client targeting a custom base URL."
          >
            <StructExpression type="Self">
              <FieldInit name="base_url">
                <MethodChainExpression receiver={withBaseUrlParamRef}>
                  <MethodChainExpression.Call name="into" />
                </MethodChainExpression>
              </FieldInit>
              <FieldInit name="default_headers">
                <FunctionCallExpression target={std.collections.HashMap.new} />
              </FieldInit>
              <FieldInit name="transport" />
            </StructExpression>
          </FunctionDeclaration>
          <hbr />
          <hbr />
          <FunctionDeclaration
            name="base_url"
            pub
            receiver="&self"
            returnType="&str"
            doc="Returns the configured service base URL."
          >
            &self.base_url
          </FunctionDeclaration>
          <hbr />
          <hbr />
          <FunctionDeclaration
            name="with_header"
            pub
            receiver="mut self"
            parameters={[
              {
                name: "name",
                type: code`impl Into<${std.string.String}>`,
                refkey: headerNameParamRef,
              },
              {
                name: "value",
                type: code`impl Into<${std.string.String}>`,
                refkey: headerValueParamRef,
              },
            ]}
            returnType="Self"
            doc="Adds a default HTTP header sent on every request."
          >
            <MethodChainExpression receiver="self.default_headers">
              <MethodChainExpression.Call
                name="insert"
                args={[
                  code`${headerNameParamRef}.into()`,
                  code`${headerValueParamRef}.into()`,
                ]}
              />
            </MethodChainExpression>
            ;
            <hbr />
            self
          </FunctionDeclaration>
          <hbr />
          <hbr />
          <For each={spec.operations} doubleHardline>
            {(operation) => <ClientOperation operation={operation} />}
          </For>
        </ImplBlock>
      </SourceFile>
      <TransportModule />
      <ClientHelpers />
    </ModuleDirectory>
  );
}

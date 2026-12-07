import { code, For, List, namekey, type Children } from "@alloy-js/core";
import {
  ConstDeclaration,
  Field,
  FieldInit,
  FunctionCallExpression,
  FunctionDeclaration,
  ImplBlock,
  ModuleDirectory,
  SourceFile,
  StructDeclaration,
  StructExpression,
  TypeAlias,
  ValueExpression,
} from "@alloy-js/rust";
import { std } from "@alloy-js/rust/builtins";

import { useService } from "../context/service-context.js";
import { ClientHelpers } from "./client-helpers.jsx";
import { ClientOperation } from "./client-operation.jsx";
import { TransportModule } from "./transport-module.jsx";

export function ClientModule(): Children {
  const { spec, refs } = useService();
  const resultTypeParam = namekey("T");
  const structTypeParam = namekey("T");
  const implTypeParam = namekey("T");
  const newTransportParam = namekey("transport");
  const withBaseUrlParam = namekey("base_url");
  const headerNameParam = namekey("name");
  const headerValueParam = namekey("value");

  return (
    <ModuleDirectory path="client" pub>
      <SourceFile
        path="mod.rs"
        doc={`Service client and generated operation methods for ${spec.name}.`}
      >
        <ConstDeclaration
          name="default_base_url"
          refkey={refs.defaultBaseUrlConst}
          pub
          type="&str"
          doc={`Default base URL for the ${spec.name} service.`}
        >
          <ValueExpression value={spec.baseUrl} />
        </ConstDeclaration>
        <hbr />
        <ConstDeclaration
          name="api_version"
          refkey={refs.apiVersionConst}
          pub
          type="&str"
          doc="Service schema version."
        >
          <ValueExpression value={spec.version} />
        </ConstDeclaration>
        <hbr />
        <hbr />
        <TypeAlias
          name={`${spec.name}Result`}
          refkey={refs.resultAlias}
          pub
          typeParameters={[{ name: resultTypeParam }]}
          doc={`Convenience result alias for ${spec.name} client operations.`}
        >
          {code`${std.result.Result}<${resultTypeParam}, ${refs.errorType}>`}
        </TypeAlias>
        <hbr />
        <hbr />
        <StructDeclaration
          name={`${spec.name}Client`}
          refkey={refs.clientStruct}
          pub
          typeParameters={[
            {
              name: structTypeParam,
              bounds: refs.transportTrait,
            },
          ]}
          derives={["Debug", "Clone"]}
          doc={`Typed client for calling ${spec.name} service operations.`}
        >
          <List comma hardline enderPunctuation>
            <Field
              name="base_url"
              refkey={refs.clientBaseUrlField}
              type={std.string.String}
            />
            <Field
              name="default_headers"
              refkey={refs.clientDefaultHeadersField}
              type={refs.headersAlias}
            />
            <Field
              name="transport"
              refkey={refs.clientTransportField}
              type={structTypeParam}
            />
          </List>
        </StructDeclaration>
        <hbr />
        <hbr />
        <ImplBlock
          type={refs.clientStruct}
          typeParameters={[
            {
              name: implTypeParam,
              bounds: refs.transportTrait,
            },
          ]}
        >
          <FunctionDeclaration
            name="new"
            pub
            parameters={[{ name: newTransportParam, type: implTypeParam }]}
            returnType="Self"
            doc="Creates a client targeting the default service base URL."
          >
            <FunctionCallExpression
              target="Self::with_base_url"
              args={[refs.defaultBaseUrlConst, newTransportParam]}
            />
          </FunctionDeclaration>
          <hbr />
          <hbr />
          <FunctionDeclaration
            name="with_base_url"
            pub
            parameters={[
              {
                name: withBaseUrlParam,
                type: code`impl Into<${std.string.String}>`,
              },
              {
                name: "transport",
                type: implTypeParam,
              },
            ]}
            returnType="Self"
            doc="Creates a client targeting a custom base URL."
          >
            <StructExpression type="Self">
              <List comma hardline enderPunctuation>
                <FieldInit refkey={refs.clientBaseUrlField}>
                  {code`${withBaseUrlParam}.into()`}
                </FieldInit>
                <FieldInit refkey={refs.clientDefaultHeadersField}>
                  <FunctionCallExpression
                    target={std.collections.HashMap.new}
                  />
                </FieldInit>
                <FieldInit refkey={refs.clientTransportField} />
              </List>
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
            {code`&${refs.clientBaseUrlField}`}
          </FunctionDeclaration>
          <hbr />
          <hbr />
          <FunctionDeclaration
            name="with_header"
            pub
            receiver="mut self"
            parameters={[
              {
                name: headerNameParam,
                type: code`impl Into<${std.string.String}>`,
              },
              {
                name: headerValueParam,
                type: code`impl Into<${std.string.String}>`,
              },
            ]}
            returnType="Self"
            doc="Adds a default HTTP header sent on every request."
          >
            {code`${refs.clientDefaultHeadersField}.insert(${headerNameParam}.into(), ${headerValueParam}.into());`}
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

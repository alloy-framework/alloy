import { code, refkey, type Children } from "@alloy-js/core";
import {
  Field,
  FieldInit,
  FunctionCallExpression,
  FunctionDeclaration,
  IfExpression,
  ImplBlock,
  InnerDocComment,
  MacroCall,
  ReturnExpression,
  SourceFile,
  StructDeclaration,
  StructExpression,
  TraitDeclaration,
  TypeAlias,
  Value,
} from "@alloy-js/rust";
import { std } from "@alloy-js/rust/builtins";

import { useService } from "../context/service-context.js";
import { ErrorValueExpression } from "./error-value.jsx";

export function TransportModule(): Children {
  const { spec, refs, findErrorVariant } = useService();
  const sendReqParamRef = refkey(spec, "in-memory-send-req-param");
  const transportError = findErrorVariant("transport") ?? spec.errors[0];

  return (
    <SourceFile
      path="transport.rs"
      pub
      header={
        <InnerDocComment>
          {`HTTP transport abstraction and in-memory implementation for ${spec.name}.`}
        </InnerDocComment>
      }
    >
      <TypeAlias
        name="Headers"
        refkey={refs.headersAlias}
        pub
        doc="Key-value map of HTTP request and response headers."
      >
        {code`${std.collections.HashMap}<${std.string.String}, ${std.string.String}>`}
      </TypeAlias>
      <hbr />
      <hbr />
      <StructDeclaration
        name="HttpRequest"
        refkey={refs.requestStruct}
        pub
        derives={["Debug", "Clone", "PartialEq", "Eq"]}
        doc="An outgoing HTTP request constructed by the client."
      >
        <Field name="method" type={std.string.String} pub />
        <hbr />
        <Field name="url" type={std.string.String} pub />
        <hbr />
        <Field name="headers" type={refs.headersAlias} pub />
        <hbr />
        <Field
          name="body"
          type={code`${std.option.Option}<${std.string.String}>`}
          pub
        />
      </StructDeclaration>
      <hbr />
      <hbr />
      <StructDeclaration
        name="HttpResponse"
        refkey={refs.responseStruct}
        pub
        derives={["Debug", "Clone", "PartialEq", "Eq"]}
        doc="An HTTP response returned by a transport implementation."
      >
        <Field name="status" type="u16" pub />
        <hbr />
        <Field name="headers" type={refs.headersAlias} pub />
        <hbr />
        <Field name="body" type={std.string.String} pub />
      </StructDeclaration>
      <hbr />
      <hbr />
      <TraitDeclaration
        name="Transport"
        refkey={refs.transportTrait}
        pub
        doc="Executes HTTP requests on behalf of the generated client."
      >
        <FunctionDeclaration
          name="send"
          receiver="&self"
          parameters={[{ name: "request", type: refs.requestStruct }]}
          returnType={code`${std.result.Result}<${refs.responseStruct}, ${refs.errorType}>`}
          doc="Sends a request and returns the raw HTTP response."
        />
      </TraitDeclaration>
      <hbr />
      <hbr />
      <StructDeclaration
        name="InMemoryTransport"
        refkey={refs.inMemoryTransportStruct}
        pub
        derives={["Debug", "Clone"]}
        doc="Lightweight std-only transport returning synthetic responses."
      >
        <Field name="default_status" type="u16" />
      </StructDeclaration>
      <hbr />
      <hbr />
      <ImplBlock type={refs.inMemoryTransportStruct}>
        <FunctionDeclaration
          name="new"
          pub
          receiver="none"
          parameters={[
            {
              name: "default_status",
              type: "u16",
            },
          ]}
          returnType="Self"
          doc="Creates an in-memory transport that replies with the given HTTP status code."
        >
          <StructExpression type="Self">
            <FieldInit name="default_status" />
          </StructExpression>
        </FunctionDeclaration>
      </ImplBlock>
      <hbr />
      <hbr />
      <ImplBlock
        trait={refs.transportTrait}
        type={refs.inMemoryTransportStruct}
      >
        <FunctionDeclaration
          name="send"
          receiver="&self"
          parameters={[
            {
              name: "request",
              type: refs.requestStruct,
              refkey: sendReqParamRef,
            },
          ]}
          returnType={code`${std.result.Result}<${refs.responseStruct}, ${refs.errorType}>`}
        >
          <IfExpression condition={code`${sendReqParamRef}.url.is_empty()`}>
            <ReturnExpression>
              {code`Err(`}
              <ErrorValueExpression
                variant={transportError}
                message={
                  <MacroCall
                    name="format"
                    args={[<Value value="request URL must not be empty" />]}
                  />
                }
              />
              {`)`}
            </ReturnExpression>
            ;
          </IfExpression>
          <hbr />
          {code`Ok(`}
          <StructExpression type={refs.responseStruct}>
            <FieldInit name="status">self.default_status</FieldInit>
            <FieldInit name="headers">
              <FunctionCallExpression target={std.collections.HashMap.new} />
            </FieldInit>
            <FieldInit name="body">
              <MacroCall
                name="format"
                args={[
                  <Value value="{} {}" />,
                  code`${sendReqParamRef}.method`,
                  code`${sendReqParamRef}.url`,
                ]}
              />
            </FieldInit>
          </StructExpression>
          {`)`}
        </FunctionDeclaration>
      </ImplBlock>
    </SourceFile>
  );
}

import { code, List, namekey, type Children } from "@alloy-js/core";
import {
  Field,
  FieldInit,
  FunctionCallExpression,
  FunctionDeclaration,
  IfExpression,
  ImplBlock,
  MacroCall,
  SourceFile,
  StructDeclaration,
  StructExpression,
  TraitDeclaration,
  TypeAlias,
  ValueExpression,
} from "@alloy-js/rust";
import { std } from "@alloy-js/rust/builtins";

import { useService } from "../context/service-context.js";
import { ErrorValueExpression } from "./error-value.jsx";

export function TransportModule(): Children {
  const { spec, errors, refs, findErrorVariant } = useService();
  const requestParam = namekey("request");
  const transportError = findErrorVariant("transport") ?? errors[0];

  return (
    <SourceFile
      path="transport.rs"
      pub
      doc={`HTTP transport abstraction and in-memory implementation for ${spec.name}.`}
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
        <List comma hardline enderPunctuation>
          <Field name="method" type={std.string.String} pub />
          <Field name="url" type={std.string.String} pub />
          <Field name="headers" type={refs.headersAlias} pub />
          <Field
            name="body"
            type={code`${std.option.Option}<${std.string.String}>`}
            pub
          />
        </List>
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
        <List comma hardline enderPunctuation>
          <Field name="status" type="u16" pub />
          <Field name="headers" type={refs.headersAlias} pub />
          <Field name="body" type={std.string.String} pub />
        </List>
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
        <List comma hardline enderPunctuation>
          <Field
            name="default_status"
            refkey={refs.inMemoryDefaultStatusField}
            type="u16"
          />
        </List>
      </StructDeclaration>
      <hbr />
      <hbr />
      <ImplBlock type={refs.inMemoryTransportStruct}>
        <FunctionDeclaration
          name="new"
          pub
          parameters={[{ name: "default_status", type: "u16" }]}
          returnType="Self"
          doc="Creates an in-memory transport that replies with the given HTTP status code."
        >
          <StructExpression type="Self">
            <List comma hardline enderPunctuation>
              <FieldInit refkey={refs.inMemoryDefaultStatusField} />
            </List>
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
          parameters={[{ name: requestParam, type: refs.requestStruct }]}
          returnType={code`${std.result.Result}<${refs.responseStruct}, ${refs.errorType}>`}
        >
          <IfExpression condition={code`${requestParam}.url.is_empty()`}>
            {code`return ${std.result.Result.Err}(`}
            <ErrorValueExpression
              variant={transportError}
              message={code`${<ValueExpression value="request URL must not be empty" />}.to_string()`}
            />
            {code`);`}
          </IfExpression>
          <hbr />
          {code`${std.result.Result.Ok}(`}
          <StructExpression type={refs.responseStruct}>
            <List comma hardline enderPunctuation>
              <FieldInit name="status">
                {refs.inMemoryDefaultStatusField}
              </FieldInit>
              <FieldInit name="headers">
                <FunctionCallExpression target={std.collections.HashMap.new} />
              </FieldInit>
              <FieldInit name="body">
                <MacroCall
                  name={std.macros.format}
                  args={[
                    <ValueExpression value="{} {}" />,
                    code`${requestParam}.method`,
                    code`${requestParam}.url`,
                  ]}
                />
              </FieldInit>
            </List>
          </StructExpression>
          {`)`}
        </FunctionDeclaration>
      </ImplBlock>
    </SourceFile>
  );
}

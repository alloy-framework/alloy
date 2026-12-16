import { code, namekey, Show, type Children } from "@alloy-js/core";
import {
  AccessExpression,
  ConstDeclaration,
  ElseClause,
  ForExpression,
  FunctionCallExpression,
  FunctionDeclaration,
  IfExpression,
  LetStatement,
  MacroCall,
  ReferenceType,
  SourceFile,
  ValueExpression,
} from "@alloy-js/rust";
import { std } from "@alloy-js/rust/builtins";

import { useService } from "../context/service-context.js";
import { ErrorValueExpression } from "./error-value.jsx";

export function ClientHelpers(): Children {
  const { spec, errors, hasStringPathParams, refs, findErrorVariant } =
    useService();
  const encodeValueParam = namekey("value");
  const encodedVar = namekey("encoded");
  const hexConst = namekey("hex");
  const byteVar = namekey("byte");

  const baseUrlParam = namekey("base_url");
  const pathParam = namekey("path");
  const queryParam = namekey("query");
  const trimmedVar = namekey("trimmed");
  const urlVar = namekey("url");
  const pairsVar = namekey("pairs");

  const fieldNameParam = namekey("field_name");
  const valueParam = namekey("value");

  const invalidInputError = findErrorVariant("invalid_input") ?? errors[0];

  return (
    <SourceFile
      path="helpers.rs"
      pub="crate"
      doc={`Crate-internal URL formatting and parameter validation helpers for ${spec.name}.`}
    >
      <FunctionDeclaration
        name="encode_uri_component"
        refkey={refs.encodeUriComponentFn}
        pub="crate"
        parameters={[
          { name: encodeValueParam, type: <ReferenceType type="str" /> },
        ]}
        returnType={std.string.String}
        doc="Percent-encodes a single URI path segment or query component per RFC 3986."
      >
        <ConstDeclaration name={hexConst} type="&[u8; 16]">
          b&quot;0123456789ABCDEF&quot;
        </ConstDeclaration>
        <hbr />
        <LetStatement name={encodedVar} mutable>
          <FunctionCallExpression
            target={std.string.String.with_capacity}
            args={[code`${encodeValueParam}.len()`]}
          />
        </LetStatement>
        <hbr />
        <ForExpression
          name={byteVar}
          iterator={code`${encodeValueParam}.bytes()`}
        >
          <IfExpression
            condition={code`${byteVar}.is_ascii_alphanumeric() || ${<MacroCall name={std.macros.matches} args={[byteVar, "b'-' | b'_' | b'.' | b'~'"]} />}`}
          >
            {code`${encodedVar}.push(char::from(${byteVar}));`}
          </IfExpression>
          <ElseClause>
            {code`${encodedVar}.push('%');`}
            <hbr />
            {code`${encodedVar}.push(char::from(${hexConst}[(${byteVar} >> 4) as usize]));`}
            <hbr />
            {code`${encodedVar}.push(char::from(${hexConst}[(${byteVar} & 0x0f) as usize]));`}
          </ElseClause>
        </ForExpression>
        <hbr />
        {encodedVar}
      </FunctionDeclaration>
      <hbr />
      <hbr />
      <FunctionDeclaration
        name="build_url"
        refkey={refs.buildUrlFn}
        pub="crate"
        parameters={[
          { name: baseUrlParam, type: <ReferenceType type="str" /> },
          { name: pathParam, type: <ReferenceType type="str" /> },
          {
            name: queryParam,
            type: (
              <ReferenceType
                type={code`[(${std.string.String}, ${std.string.String})]`}
              />
            ),
          },
        ]}
        returnType={std.string.String}
        doc="Combines base URL, path, and optional query pairs into a full URL."
      >
        <LetStatement name={trimmedVar}>
          {code`${baseUrlParam}.trim_end_matches('/')`}
        </LetStatement>
        <hbr />
        <LetStatement name={urlVar}>
          <MacroCall
            name={std.macros.format}
            args={[code`"{${trimmedVar}}{${pathParam}}"`]}
          />
        </LetStatement>
        <hbr />
        <IfExpression condition={code`${queryParam}.is_empty()`}>
          {code`return ${urlVar};`}
        </IfExpression>
        <hbr />
        <LetStatement
          name={pairsVar}
          type={code`${std.vec.Vec}<${std.string.String}>`}
        >
          <AccessExpression>
            <AccessExpression.Part refkey={queryParam} />
            <AccessExpression.Part id="iter" args />
            <AccessExpression.Part
              id="map"
              args={[
                code`|(k, v)| ${<MacroCall name={std.macros.format} args={[<ValueExpression value="{}={}" />, <FunctionCallExpression target={refs.encodeUriComponentFn} args={["k"]} />, <FunctionCallExpression target={refs.encodeUriComponentFn} args={["v"]} />]} />}`,
              ]}
            />
            <AccessExpression.Part id="collect" args />
          </AccessExpression>
        </LetStatement>
        <hbr />
        <MacroCall
          name={std.macros.format}
          args={[code`"{${urlVar}}?{}"`, code`${pairsVar}.join("&")`]}
        />
      </FunctionDeclaration>
      <Show when={hasStringPathParams}>
        <hbr />
        <hbr />
        <FunctionDeclaration
          name="validate_non_empty"
          refkey={refs.validateNonEmptyFn}
          pub="crate"
          parameters={[
            { name: fieldNameParam, type: <ReferenceType type="str" /> },
            { name: valueParam, type: <ReferenceType type="str" /> },
          ]}
          returnType={code`${std.result.Result}<(), ${refs.errorType}>`}
          doc="Ensures a required string parameter is not blank."
        >
          <IfExpression
            condition={
              <AccessExpression>
                <AccessExpression.Part refkey={valueParam} />
                <AccessExpression.Part id="trim" args />
                <AccessExpression.Part id="is_empty" args />
              </AccessExpression>
            }
          >
            {code`return ${std.result.Result.Err}(`}
            <ErrorValueExpression
              variant={invalidInputError}
              message={
                <MacroCall
                  name={std.macros.format}
                  args={[code`"{${fieldNameParam}} must not be empty"`]}
                />
              }
            />
            {code`);`}
          </IfExpression>
          <hbr />
          {code`${std.result.Result.Ok}(())`}
        </FunctionDeclaration>
      </Show>
    </SourceFile>
  );
}

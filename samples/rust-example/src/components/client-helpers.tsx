import { code, refkey, type Children } from "@alloy-js/core";
import {
  ElseClause,
  FunctionDeclaration,
  IfExpression,
  InnerDocComment,
  LetBinding,
  MacroCall,
  MethodChainExpression,
  ReturnExpression,
  SourceFile,
  Value,
} from "@alloy-js/rust";
import { std } from "@alloy-js/rust/builtins";

import { useService } from "../context/service-context.js";
import { ErrorValueExpression } from "./error-value.jsx";

export function ClientHelpers(): Children {
  const { spec, refs, findErrorVariant } = useService();
  const baseUrlParamRef = refkey(spec, "helpers-base-url");
  const pathParamRef = refkey(spec, "helpers-path");
  const queryParamRef = refkey(spec, "helpers-query");
  const trimmedRef = refkey(spec, "helpers-trimmed");
  const urlVarRef = refkey(spec, "helpers-url");
  const pairsVarRef = refkey(spec, "helpers-pairs");

  const fieldNameParamRef = refkey(spec, "helpers-field-name");
  const valueParamRef = refkey(spec, "helpers-value");

  const invalidInputError = findErrorVariant("invalid_input") ?? spec.errors[0];

  return (
    <SourceFile
      path="helpers.rs"
      pub="crate"
      header={
        <InnerDocComment>
          {`Crate-internal URL formatting and parameter validation helpers for ${spec.name}.`}
        </InnerDocComment>
      }
    >
      <FunctionDeclaration
        name="build_url"
        refkey={refs.buildUrlFn}
        pub="crate"
        parameters={[
          {
            name: "base_url",
            type: "str",
            refType: "&",
            refkey: baseUrlParamRef,
          },
          { name: "path", type: "str", refType: "&", refkey: pathParamRef },
          {
            name: "query",
            type: code`[(${std.string.String}, ${std.string.String})]`,
            refType: "&",
            refkey: queryParamRef,
          },
        ]}
        returnType={std.string.String}
        doc="Combines base URL, path, and optional query pairs into a full URL."
      >
        <LetBinding name="trimmed" refkey={trimmedRef}>
          <MethodChainExpression receiver={baseUrlParamRef}>
            <MethodChainExpression.Call
              name="trim_end_matches"
              args={["'/'"]}
            />
          </MethodChainExpression>
        </LetBinding>
        <hbr />
        <LetBinding name="url" refkey={urlVarRef}>
          <MacroCall
            name="format"
            args={[<Value value="{}{}" />, trimmedRef, pathParamRef]}
          />
        </LetBinding>
        <hbr />
        <IfExpression condition={code`${queryParamRef}.is_empty()`}>
          <ReturnExpression>{urlVarRef}</ReturnExpression>;
        </IfExpression>
        <ElseClause>
          <LetBinding
            name="pairs"
            type={code`${std.vec.Vec}<${std.string.String}>`}
            refkey={pairsVarRef}
          >
            <MethodChainExpression receiver={queryParamRef}>
              <MethodChainExpression.Call name="iter" />
              <MethodChainExpression.Call
                name="map"
                args={[
                  code`|(k, v)| ${<MacroCall name="format" args={[<Value value="{}={}" />, "k", "v"]} />}`,
                ]}
              />
              <MethodChainExpression.Call name="collect" />
            </MethodChainExpression>
          </LetBinding>
          <hbr />
          <MacroCall
            name="format"
            args={[
              <Value value="{}?{}" />,
              urlVarRef,
              <MethodChainExpression receiver={pairsVarRef}>
                <MethodChainExpression.Call
                  name="join"
                  args={[<Value value="&" />]}
                />
              </MethodChainExpression>,
            ]}
          />
        </ElseClause>
      </FunctionDeclaration>
      <hbr />
      <hbr />
      <FunctionDeclaration
        name="validate_non_empty"
        refkey={refs.validateNonEmptyFn}
        pub="crate"
        parameters={[
          {
            name: "field_name",
            type: "str",
            refType: "&",
            refkey: fieldNameParamRef,
          },
          { name: "value", type: "str", refType: "&", refkey: valueParamRef },
        ]}
        returnType={code`${std.result.Result}<(), ${refs.errorType}>`}
        doc="Ensures a required string parameter is not blank."
      >
        <IfExpression
          condition={
            <MethodChainExpression receiver={valueParamRef}>
              <MethodChainExpression.Call name="trim" />
              <MethodChainExpression.Call name="is_empty" />
            </MethodChainExpression>
          }
        >
          <ReturnExpression>
            {code`Err(`}
            <ErrorValueExpression
              variant={invalidInputError}
              message={
                <MacroCall
                  name="format"
                  args={[
                    <Value value="{} must not be empty" />,
                    fieldNameParamRef,
                  ]}
                />
              }
            />
            {`)`}
          </ReturnExpression>
          ;
        </IfExpression>
        <hbr />
        Ok(())
      </FunctionDeclaration>
    </SourceFile>
  );
}

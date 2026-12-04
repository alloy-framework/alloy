import { code, For, refkey, Show, type Children } from "@alloy-js/core";
import {
  ElseIfClause,
  FieldInit,
  FunctionCallExpression,
  FunctionDeclaration,
  IfExpression,
  LetBinding,
  MacroCall,
  MethodChainExpression,
  ReturnExpression,
  StructExpression,
  useRustNamePolicy,
  Value,
  type ParameterDescriptor,
} from "@alloy-js/rust";
import { std } from "@alloy-js/rust/builtins";

import { useService } from "../context/service-context.js";
import type { OperationParamSpec, OperationSpec } from "../schema.js";
import { ErrorValueExpression } from "./error-value.jsx";
import { DefaultValueExpression, TypeExpression } from "./type-ref.jsx";

export interface ClientOperationProps {
  operation: OperationSpec;
}

export function ClientOperation(props: ClientOperationProps): Children {
  const { spec, refs, findErrorVariant } = useService();
  const namePolicy = useRustNamePolicy();
  const op = props.operation;
  const pathParams = op.pathParams ?? [];
  const queryParams = op.queryParams ?? [];

  const pathParamRef = (param: OperationParamSpec) =>
    refkey(op, "path-param", param);
  const queryParamRef = (param: OperationParamSpec) =>
    refkey(op, "query-param", param);
  const bodyParamRef = refkey(op, "body-param");

  const pathVarRef = refkey(op, "path-var");
  const queryVarRef = refkey(op, "query-var");
  const bodyVarRef = refkey(op, "body-var");
  const requestVarRef = refkey(op, "request-var");
  const responseVarRef = refkey(op, "response-var");

  const parameters: ParameterDescriptor[] = [
    ...pathParams.map((param) => ({
      name: param.name,
      type: param.type === "string" ? "str" : param.type,
      refType: param.type === "string" ? ("&" as const) : undefined,
      refkey: pathParamRef(param),
    })),
    ...queryParams.map((param) => ({
      name: param.name,
      type: <TypeExpression type={param.type} optional={param.optional} />,
      refkey: queryParamRef(param),
    })),
    ...(op.requestBody !== undefined
      ? [
          {
            name: "body",
            type: <TypeExpression type={op.requestBody} />,
            refType: "&" as const,
            refkey: bodyParamRef,
          },
        ]
      : []),
  ];

  const returnInner: Children =
    op.responseBody !== undefined ? (
      <TypeExpression type={op.responseBody} />
    ) : (
      "()"
    );

  const stringPathParams = pathParams.filter(
    (param) => param.type === "string",
  );
  const formatPathTemplate = op.path.replace(/\{[^}]+\}/g, "{}");
  const notFoundError = findErrorVariant("not_found");
  const transportError = findErrorVariant("transport") ?? spec.errors[0];
  const primaryIdExpr: Children =
    pathParams.length > 0 ? (
      code`${pathParamRef(pathParams[0])}.to_string()`
    ) : (
      <MethodChainExpression receiver={<Value value={op.path} />}>
        <MethodChainExpression.Call name="to_string" />
      </MethodChainExpression>
    );

  return (
    <FunctionDeclaration
      name={op.name}
      refkey={refkey(op)}
      pub
      receiver="&self"
      parameters={parameters}
      returnType={code`${refs.resultAlias}<${returnInner}>`}
      doc={op.doc}
    >
      <Show when={stringPathParams.length > 0}>
        <For each={stringPathParams} hardline>
          {(param) => (
            <>
              <FunctionCallExpression
                target={refs.validateNonEmptyFn}
                args={[
                  <Value value={namePolicy.getName(param.name, "parameter")} />,
                  pathParamRef(param),
                ]}
              />
              ?;
            </>
          )}
        </For>
        <hbr />
      </Show>
      <LetBinding name="path" refkey={pathVarRef}>
        <Show when={pathParams.length > 0}>
          <MacroCall
            name="format"
            args={[
              <Value value={formatPathTemplate} />,
              ...pathParams.map((param) => pathParamRef(param)),
            ]}
          />
        </Show>
        <Show when={pathParams.length === 0}>
          <Value value={op.path} />
        </Show>
      </LetBinding>
      <hbr />
      <LetBinding
        name="query"
        mutable={queryParams.length > 0}
        type={code`${std.vec.Vec}<(${std.string.String}, ${std.string.String})>`}
        refkey={queryVarRef}
      >
        <MacroCall name="vec" bracket="bracket" />
      </LetBinding>
      <hbr />
      <Show when={queryParams.length > 0}>
        <For each={queryParams} hardline>
          {(param) => {
            const keyLit = (
              <MethodChainExpression receiver={<Value value={param.name} />}>
                <MethodChainExpression.Call name="to_string" />
              </MethodChainExpression>
            );
            if (param.optional) {
              return (
                <IfExpression
                  condition={code`let Some(value) = ${queryParamRef(param)}`}
                >
                  <MethodChainExpression receiver={queryVarRef}>
                    <MethodChainExpression.Call
                      name="push"
                      args={[code`(${keyLit}, value.to_string())`]}
                    />
                  </MethodChainExpression>
                  ;
                </IfExpression>
              );
            }
            return (
              <>
                <MethodChainExpression receiver={queryVarRef}>
                  <MethodChainExpression.Call
                    name="push"
                    args={[
                      code`(${keyLit}, ${queryParamRef(param)}.to_string())`,
                    ]}
                  />
                </MethodChainExpression>
                ;
              </>
            );
          }}
        </For>
        <hbr />
      </Show>
      <LetBinding name="url">
        <FunctionCallExpression
          target={refs.buildUrlFn}
          args={[
            "&self.base_url",
            pathParams.length > 0 ? code`&${pathVarRef}` : pathVarRef,
            code`&${queryVarRef}`,
          ]}
        />
      </LetBinding>
      <hbr />
      <LetBinding name="request_body" refkey={bodyVarRef}>
        <Show when={op.requestBody !== undefined}>
          {code`Some(`}
          <MacroCall
            name="format"
            args={[<Value value="{:?}" />, bodyParamRef]}
          />
          {`)`}
        </Show>
        <Show when={op.requestBody === undefined}>
          <Value value={null} />
        </Show>
      </LetBinding>
      <hbr />
      <LetBinding name="request" refkey={requestVarRef}>
        <StructExpression type={refs.requestStruct}>
          <FieldInit name="method">
            <MethodChainExpression receiver={<Value value={op.method} />}>
              <MethodChainExpression.Call name="to_string" />
            </MethodChainExpression>
          </FieldInit>
          <FieldInit name="url" />
          <FieldInit name="headers">
            <MethodChainExpression receiver="self.default_headers">
              <MethodChainExpression.Call name="clone" />
            </MethodChainExpression>
          </FieldInit>
          <FieldInit name="body">{bodyVarRef}</FieldInit>
        </StructExpression>
      </LetBinding>
      <hbr />
      <LetBinding name="response" refkey={responseVarRef}>
        <MethodChainExpression receiver="self.transport">
          <MethodChainExpression.Call name="send" args={[requestVarRef]} try />
        </MethodChainExpression>
      </LetBinding>
      <hbr />
      <Show when={notFoundError !== undefined}>
        <IfExpression condition={code`${responseVarRef}.status == 404`}>
          <ReturnExpression>
            {code`Err(`}
            <ErrorValueExpression
              variant={notFoundError!}
              message={
                <MacroCall
                  name="format"
                  args={[<Value value="not found: {}" />, op.path]}
                />
              }
              resource={
                <MethodChainExpression receiver={<Value value={op.name} />}>
                  <MethodChainExpression.Call name="to_string" />
                </MethodChainExpression>
              }
              id={primaryIdExpr}
            />
            {`)`}
          </ReturnExpression>
          ;
        </IfExpression>
        <ElseIfClause condition={code`${responseVarRef}.status >= 400`}>
          <ReturnExpression>
            {code`Err(`}
            <ErrorValueExpression
              variant={transportError}
              message={
                <MacroCall
                  name="format"
                  args={[
                    <Value value="unexpected HTTP status {}" />,
                    code`${responseVarRef}.status`,
                  ]}
                />
              }
            />
            {`)`}
          </ReturnExpression>
          ;
        </ElseIfClause>
      </Show>
      <Show when={notFoundError === undefined}>
        <IfExpression condition={code`${responseVarRef}.status >= 400`}>
          <ReturnExpression>
            {code`Err(`}
            <ErrorValueExpression
              variant={transportError}
              message={
                <MacroCall
                  name="format"
                  args={[
                    <Value value="unexpected HTTP status {}" />,
                    code`${responseVarRef}.status`,
                  ]}
                />
              }
            />
            {`)`}
          </ReturnExpression>
          ;
        </IfExpression>
      </Show>
      <hbr />
      <Show when={op.responseBody !== undefined}>
        {code`Ok(`}
        <DefaultValueExpression type={op.responseBody!} />
        {`)`}
      </Show>
      <Show when={op.responseBody === undefined}>Ok(())</Show>
    </FunctionDeclaration>
  );
}

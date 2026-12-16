import {
  code,
  For,
  List,
  namekey,
  refkey,
  Show,
  type Children,
} from "@alloy-js/core";
import {
  ElseIfClause,
  FieldInit,
  FunctionCallExpression,
  FunctionDeclaration,
  IfExpression,
  LetStatement,
  MacroCall,
  ReferenceType,
  StructExpression,
  ValueExpression,
  type FunctionParameterDescriptor,
} from "@alloy-js/rust";
import { std } from "@alloy-js/rust/builtins";

import { useService } from "../context/service-context.js";
import type { OperationParamSpec, OperationSpec } from "../schema.js";
import { ErrorValueExpression } from "./error-value.jsx";
import { DefaultValueExpression, TypeExpression } from "./type-ref.jsx";

export interface ClientOperationProps {
  operation: OperationSpec;
}

function resolvePathPlaceholders(
  op: OperationSpec,
  pathParams: readonly OperationParamSpec[],
): { template: string; orderedParams: OperationParamSpec[] } {
  const paramsByName = new Map(pathParams.map((param) => [param.name, param]));
  const orderedParams: OperationParamSpec[] = [];
  let template = "";
  let lastIndex = 0;

  for (const match of op.path.matchAll(/\{([^}]+)\}/g)) {
    const start = match.index ?? 0;
    const rawName = match[1];
    const param = paramsByName.get(rawName);
    if (!param) {
      throw new Error(
        `Path placeholder "{${rawName}}" in operation "${op.name}" has no matching pathParams entry.`,
      );
    }
    if (start > lastIndex) {
      template += op.path
        .slice(lastIndex, start)
        .replaceAll("{", "{{")
        .replaceAll("}", "}}");
    }
    orderedParams.push(param);
    template += "{}";
    lastIndex = start + match[0].length;
  }

  if (lastIndex < op.path.length) {
    template += op.path
      .slice(lastIndex)
      .replaceAll("{", "{{")
      .replaceAll("}", "}}");
  }

  return { template, orderedParams };
}

export function ClientOperation(props: ClientOperationProps): Children {
  const { errors, refs, findErrorVariant } = useService();
  const op = props.operation;
  const pathParams = op.pathParams ?? [];
  const queryParams = op.queryParams ?? [];

  const pathParamRef = (param: OperationParamSpec) =>
    refkey(op, "path-param", param);
  const queryParamRef = (param: OperationParamSpec) =>
    refkey(op, "query-param", param);
  const bodyParam = namekey("body");

  const pathVar = namekey("path");
  const queryVar = namekey("query");
  const urlVar = namekey("request_url");
  const bodyVar = namekey("request_body");
  const requestVar = namekey("request");
  const responseVar = namekey("response");

  const parameters: FunctionParameterDescriptor[] = [
    ...pathParams.map((param) => ({
      name: param.name,
      type: param.type === "string" ? <ReferenceType type="str" /> : param.type,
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
            name: bodyParam,
            type: (
              <ReferenceType type={<TypeExpression type={op.requestBody} />} />
            ),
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
  const requiredQueryParams = queryParams.filter((param) => !param.optional);
  const optionalQueryParams = queryParams.filter((param) => param.optional);
  const { template: formatPathTemplate, orderedParams: orderedPathParams } =
    resolvePathPlaceholders(op, pathParams);
  const notFoundError = findErrorVariant("not_found");
  const transportError = findErrorVariant("transport") ?? errors[0];
  const primaryIdExpr: Children =
    orderedPathParams.length > 0
      ? code`${pathParamRef(orderedPathParams[0])}.to_string()`
      : code`${<ValueExpression value={op.path} />}.to_string()`;

  const renderUnexpectedStatusReturn = (): Children => (
    <>
      {code`return ${std.result.Result.Err}(`}
      <ErrorValueExpression
        variant={transportError}
        message={
          <MacroCall
            name={std.macros.format}
            args={[
              <ValueExpression value="unexpected HTTP status {}" />,
              code`${responseVar}.status`,
            ]}
          />
        }
      />
      {code`);`}
    </>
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
                  <ValueExpression value={param.name} />,
                  pathParamRef(param),
                ]}
              />
              ?;
            </>
          )}
        </For>
        <hbr />
      </Show>
      <LetStatement name={pathVar}>
        <Show when={orderedPathParams.length > 0}>
          <MacroCall
            name={std.macros.format}
            args={[
              <ValueExpression value={formatPathTemplate} />,
              ...orderedPathParams.map((param) => (
                <FunctionCallExpression
                  target={refs.encodeUriComponentFn}
                  args={[
                    param.type === "string"
                      ? pathParamRef(param)
                      : code`&${pathParamRef(param)}.to_string()`,
                  ]}
                />
              )),
            ]}
          />
        </Show>
        <Show when={orderedPathParams.length === 0}>
          <ValueExpression value={op.path} />
        </Show>
      </LetStatement>
      <hbr />
      <LetStatement
        name={queryVar}
        mutable={optionalQueryParams.length > 0}
        type={code`${std.vec.Vec}<(${std.string.String}, ${std.string.String})>`}
      >
        <MacroCall
          name={std.macros.vec}
          delimiter="bracket"
          args={requiredQueryParams.map(
            (param) =>
              code`(${<ValueExpression value={param.name} />}.to_string(), ${queryParamRef(param)}.to_string())`,
          )}
        />
      </LetStatement>
      <hbr />
      <Show when={optionalQueryParams.length > 0}>
        <For each={optionalQueryParams} hardline>
          {(param) => {
            const keyExpr = code`${<ValueExpression value={param.name} />}.to_string()`;
            return (
              <IfExpression
                condition={code`let ${std.option.Option.Some}(value) = ${queryParamRef(param)}`}
              >
                {code`${queryVar}.push((${keyExpr}, value.to_string()));`}
              </IfExpression>
            );
          }}
        </For>
        <hbr />
      </Show>
      <LetStatement name={urlVar}>
        <FunctionCallExpression
          target={refs.buildUrlFn}
          args={[
            code`&${refs.clientBaseUrlField}`,
            orderedPathParams.length > 0 ? code`&${pathVar}` : pathVar,
            code`&${queryVar}`,
          ]}
        />
      </LetStatement>
      <hbr />
      <LetStatement name={bodyVar}>
        <Show when={op.requestBody !== undefined}>
          {code`${std.option.Option.Some}(`}
          <MacroCall
            name={std.macros.format}
            args={[code`"{${bodyParam}:?}"`]}
          />
          {`)`}
        </Show>
        <Show when={op.requestBody === undefined}>
          {std.option.Option.None}
        </Show>
      </LetStatement>
      <hbr />
      <LetStatement name={requestVar}>
        <StructExpression type={refs.requestStruct}>
          <List comma hardline enderPunctuation>
            <FieldInit name="method">
              {code`${<ValueExpression value={op.method} />}.to_string()`}
            </FieldInit>
            <FieldInit name="url">{urlVar}</FieldInit>
            <FieldInit name="headers">
              {code`${refs.clientDefaultHeadersField}.clone()`}
            </FieldInit>
            <FieldInit name="body">{bodyVar}</FieldInit>
          </List>
        </StructExpression>
      </LetStatement>
      <hbr />
      <LetStatement name={responseVar}>
        {code`${refs.clientTransportField}.send(${requestVar})?`}
      </LetStatement>
      <hbr />
      <Show when={notFoundError !== undefined}>
        <IfExpression condition={code`${responseVar}.status == 404`}>
          {code`return ${std.result.Result.Err}(`}
          <ErrorValueExpression
            variant={notFoundError!}
            message={
              <MacroCall
                name={std.macros.format}
                args={[
                  <ValueExpression value="not found: {}" />,
                  <ValueExpression value={op.path} />,
                ]}
              />
            }
            resource={code`${<ValueExpression value={op.name} />}.to_string()`}
            id={primaryIdExpr}
          />
          {code`);`}
        </IfExpression>
        <ElseIfClause condition={code`${responseVar}.status >= 400`}>
          {renderUnexpectedStatusReturn()}
        </ElseIfClause>
      </Show>
      <Show when={notFoundError === undefined}>
        <IfExpression condition={code`${responseVar}.status >= 400`}>
          {renderUnexpectedStatusReturn()}
        </IfExpression>
      </Show>
      <hbr />
      <Show when={op.responseBody !== undefined}>
        {code`${std.result.Result.Ok}(`}
        <DefaultValueExpression type={op.responseBody!} />
        {`)`}
      </Show>
      <Show when={op.responseBody === undefined}>
        {code`${std.result.Result.Ok}(())`}
      </Show>
    </FunctionDeclaration>
  );
}

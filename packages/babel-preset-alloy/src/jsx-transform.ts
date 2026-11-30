import type { NodePath, PluginObject, PluginPass } from "@babel/core";
import { addNamed } from "@babel/helper-module-imports";
import SyntaxJSX from "@babel/plugin-syntax-jsx";
import * as t from "@babel/types";

const MAX_EXPR_NAME_LEN = 50;

export interface AlloyJsxTransformOptions {
  /** Module name providing the JSX runtime helpers. @default "@alloy-js/core/jsx-runtime" */
  moduleName?: string;
  /** Wrap conditional expressions (`&&`, `?:`) containing JSX in memoized tests. @default true */
  wrapConditionals?: boolean;
  /** Preserve JSX text whitespace verbatim instead of HTML-collapsing it. @default true */
  preserveWhitespace?: boolean;
  /**
   * Emit `import.meta.url` source locations on components and readable names on
   * `memo()` calls. Defaults to `true` unless `BABEL_ENV`/`NODE_ENV` is `"production"`.
   */
  addSourceInfo?: boolean;
  /** Leading comment marker that opts an expression out of reactive wrapping. @default "@once" */
  staticMarker?: string;
  /** Runtime helper name for memoizing dynamic child expressions. @default "memo" */
  memoWrapper?: string;
  /** Component names to auto-import from `moduleName` when not bound in scope. @default [] */
  builtIns?: string[];
  /** Only transform files containing a `@jsxImportSource <value>` pragma. @default false */
  requireImportSource?: string | false;
}

interface ResolvedOptions {
  moduleName: string;
  wrapConditionals: boolean;
  preserveWhitespace: boolean;
  addSourceInfo: boolean;
  staticMarker: string;
  memoWrapper: string;
  builtIns: string[];
  requireImportSource: string | false;
}

interface FileState {
  opts: ResolvedOptions;
  imports: Map<string, t.Identifier>;
  skip: boolean;
}

interface ChildTransformResult {
  expr: t.Expression;
  dynamic: boolean;
}

function defaultAddSourceInfo(): boolean {
  const envMode = process.env.BABEL_ENV ?? process.env.NODE_ENV;
  return envMode === undefined ? true : envMode !== "production";
}

function resolveOptions(opts: AlloyJsxTransformOptions = {}): ResolvedOptions {
  return {
    moduleName: opts.moduleName ?? "@alloy-js/core/jsx-runtime",
    wrapConditionals: opts.wrapConditionals ?? true,
    preserveWhitespace: opts.preserveWhitespace ?? true,
    addSourceInfo: opts.addSourceInfo ?? defaultAddSourceInfo(),
    staticMarker: opts.staticMarker ?? "@once",
    memoWrapper: opts.memoWrapper ?? "memo",
    builtIns: opts.builtIns ?? [],
    requireImportSource: opts.requireImportSource ?? false,
  };
}

/**
 * Babel 8 plugin that compiles Alloy JSX into reactive `@alloy-js/core/jsx-runtime`
 * calls (`createComponent`, `createIntrinsic`, `memo`, `mergeProps`).
 */
export default function alloyJsxTransform(): PluginObject<PluginPass> {
  const fileStates = new WeakMap<object, FileState>();

  function getFileState(state: PluginPass): FileState {
    let fs = fileStates.get(state.file);
    if (!fs) {
      fs = {
        opts: resolveOptions(state.opts as AlloyJsxTransformOptions),
        imports: new Map(),
        skip: false,
      };
      fileStates.set(state.file, fs);
    }
    return fs;
  }

  function transformRootJSX(
    path: NodePath<t.JSXElement | t.JSXFragment>,
    state: PluginPass,
  ) {
    const fileState = getFileState(state);
    if (fileState.skip) return;
    if ((path.node as { alloyCreated?: boolean }).alloyCreated) return;

    const wrapThis = transformThis(path);
    const expr = path.isJSXFragment()
      ? transformFragment(path, fileState)
      : transformElement(path as NodePath<t.JSXElement>, fileState);

    path.replaceWith(wrapThis(expr));
  }

  return {
    name: "Alloy JSX Runtime Transform",
    inherits:
      (SyntaxJSX as unknown as { default?: PluginObject["inherits"] })
        .default ?? (SyntaxJSX as unknown as PluginObject["inherits"]),
    visitor: {
      Program: {
        enter(_path, state) {
          const fileState = getFileState(state);
          const requiredSource = fileState.opts.requireImportSource;
          if (requiredSource) {
            const comments = state.file.ast.comments ?? [];
            const matched = comments.some((comment) => {
              const pieces = comment.value.split("@jsxImportSource");
              return pieces.length === 2 && pieces[1].trim() === requiredSource;
            });
            if (!matched) {
              fileState.skip = true;
            }
          }
        },
      },
      JSXElement: transformRootJSX,
      JSXFragment: transformRootJSX,
    },
  };
}

function registerImport(
  path: NodePath,
  fileState: FileState,
  name: string,
): t.Identifier {
  const key = `${fileState.opts.moduleName}:${name}`;
  let id = fileState.imports.get(key);
  if (!id) {
    id = addNamed(path, name, fileState.opts.moduleName, {
      nameHint: `_$${name}`,
    });
    fileState.imports.set(key, id);
  }
  return t.cloneNode(id);
}

function getTagName(node: t.JSXElement): string {
  return jsxNameToString(node.openingElement.name);
}

function jsxNameToString(name: t.JSXOpeningElement["name"]): string {
  if (t.isJSXMemberExpression(name)) {
    return `${jsxNameToString(name.object)}.${name.property.name}`;
  }
  if (t.isJSXIdentifier(name)) {
    return name.name;
  }
  return `${name.namespace.name}:${name.name.name}`;
}

function isComponentTag(tagName: string): boolean {
  return Boolean(
    (tagName[0] && tagName[0].toLowerCase() !== tagName[0]) ||
    tagName.includes(".") ||
    /[^a-zA-Z]/.test(tagName[0]),
  );
}

function convertComponentIdentifier(
  node: t.JSXOpeningElement["name"],
): t.Expression {
  if (t.isJSXIdentifier(node)) {
    if (node.name === "this") return t.thisExpression();
    if (t.isValidIdentifier(node.name)) return t.identifier(node.name);
    return t.stringLiteral(node.name);
  }
  if (t.isJSXMemberExpression(node)) {
    const prop = convertComponentIdentifier(node.property);
    return t.memberExpression(
      convertComponentIdentifier(node.object),
      prop,
      t.isStringLiteral(prop),
    );
  }
  return t.stringLiteral(`${node.namespace.name}:${node.name.name}`);
}

function convertAttributeKey(name: t.JSXAttribute["name"]): {
  key: t.Identifier | t.StringLiteral;
  name: string;
} {
  if (t.isJSXIdentifier(name)) {
    if (t.isValidIdentifier(name.name)) {
      return { key: t.identifier(name.name), name: name.name };
    }
    return { key: t.stringLiteral(name.name), name: name.name };
  }
  const fullName = `${name.namespace.name}:${name.name.name}`;
  return { key: t.stringLiteral(fullName), name: fullName };
}

function transformElement(
  path: NodePath<t.JSXElement>,
  fileState: FileState,
): t.Expression {
  const { opts } = fileState;
  const tagName = getTagName(path.node);
  const isComponent = isComponentTag(tagName);

  let tagId: t.Expression = isComponent
    ? convertComponentIdentifier(path.node.openingElement.name)
    : t.stringLiteral(tagName);

  if (
    isComponent &&
    t.isIdentifier(tagId) &&
    opts.builtIns.includes(tagId.name) &&
    !path.scope.hasBinding(tagId.name)
  ) {
    tagId = registerImport(path, fileState, tagId.name);
  }

  const props: t.Expression[] = [];
  let runningObject: (t.ObjectProperty | t.ObjectMethod)[] = [];
  let dynamicSpread = false;
  const hasChildren = path.node.children.length > 0;

  for (const attrPath of path.get("openingElement").get("attributes")) {
    const attr = attrPath.node;
    if (t.isJSXSpreadAttribute(attr)) {
      if (runningObject.length > 0) {
        props.push(t.objectExpression(runningObject));
        runningObject = [];
      }
      const argPath = (attrPath as NodePath<t.JSXSpreadAttribute>).get(
        "argument",
      );
      if (isDynamic(argPath, fileState, { checkMember: true })) {
        dynamicSpread = true;
        props.push(
          isUnwrappableZeroArgCall(attr.argument)
            ? attr.argument.callee
            : t.arrowFunctionExpression([], attr.argument),
        );
      } else {
        props.push(attr.argument);
      }
      continue;
    }

    const { key, name } = convertAttributeKey(attr.name);
    if (hasChildren && name === "children") continue;

    const rawValue = attr.value;
    if (rawValue === null || rawValue === undefined) {
      runningObject.push(t.objectProperty(key, t.booleanLiteral(true)));
    } else if (t.isStringLiteral(rawValue)) {
      // Fresh StringLiteral avoids Babel re-emitting raw JSX entities.
      runningObject.push(
        t.objectProperty(key, t.stringLiteral(rawValue.value)),
      );
    } else if (t.isJSXExpressionContainer(rawValue)) {
      const valuePath = (attrPath as NodePath<t.JSXAttribute>).get(
        "value",
      ) as NodePath<t.JSXExpressionContainer>;
      const exprPath = valuePath.get("expression");
      if (exprPath.isJSXEmptyExpression()) continue;

      const expr = exprPath.node as t.Expression;
      if (
        isDynamic(exprPath, fileState, { checkMember: true, checkTags: true })
      ) {
        if (
          opts.wrapConditionals &&
          (t.isLogicalExpression(expr) || t.isConditionalExpression(expr))
        ) {
          const wrapped = transformCondition(
            exprPath as NodePath<t.LogicalExpression | t.ConditionalExpression>,
            fileState,
          );
          runningObject.push(
            t.objectMethod(
              "get",
              key,
              [],
              t.blockStatement([
                t.returnStatement(wrapped.body as t.Expression),
              ]),
            ),
          );
        } else if (
          t.isCallExpression(expr) &&
          expr.arguments.length === 0 &&
          t.isArrowFunctionExpression(expr.callee) &&
          expr.callee.params.length === 0
        ) {
          const body = t.isBlockStatement(expr.callee.body)
            ? expr.callee.body
            : t.blockStatement([t.returnStatement(expr.callee.body)]);
          runningObject.push(t.objectMethod("get", key, [], body));
        } else {
          runningObject.push(
            t.objectMethod(
              "get",
              key,
              [],
              t.blockStatement([t.returnStatement(expr)]),
            ),
          );
        }
      } else {
        runningObject.push(t.objectProperty(key, expr));
      }
    } else if (t.isJSXElement(rawValue) || t.isJSXFragment(rawValue)) {
      const valuePath = (attrPath as NodePath<t.JSXAttribute>).get("value") as
        | NodePath<t.JSXElement>
        | NodePath<t.JSXFragment>;
      const compiled = valuePath.isJSXFragment()
        ? transformFragment(valuePath, fileState)
        : transformElement(valuePath as NodePath<t.JSXElement>, fileState);
      runningObject.push(
        t.objectMethod(
          "get",
          key,
          [],
          t.blockStatement([t.returnStatement(compiled)]),
        ),
      );
    }
  }

  const childResult = transformElementChildren(path.get("children"), fileState);
  if (childResult) {
    if (childResult.dynamic) {
      const body = t.isArrowFunctionExpression(childResult.expr)
        ? childResult.expr.body
        : childResult.expr;
      runningObject.push(
        t.objectMethod(
          "get",
          t.identifier("children"),
          [],
          t.isBlockStatement(body)
            ? body
            : t.blockStatement([t.returnStatement(body)]),
        ),
      );
    } else {
      runningObject.push(
        t.objectProperty(t.identifier("children"), childResult.expr),
      );
    }
  }

  if (runningObject.length > 0 || props.length === 0) {
    props.push(t.objectExpression(runningObject));
  }

  const propsExpr =
    props.length > 1 || dynamicSpread
      ? t.callExpression(registerImport(path, fileState, "mergeProps"), props)
      : props[0];

  const args: t.Expression[] = [tagId, propsExpr];
  if (isComponent && opts.addSourceInfo && path.node.loc?.start) {
    args.push(createSourceInfoNode(path.node.loc));
  }

  return t.callExpression(
    registerImport(
      path,
      fileState,
      isComponent ? "createComponent" : "createIntrinsic",
    ),
    args,
  );
}

function transformElementChildren(
  children: NodePath<t.JSXElement["children"][number]>[],
  fileState: FileState,
): ChildTransformResult | undefined {
  const { preserveWhitespace } = fileState.opts;
  const filtered = filterChildren(children, preserveWhitespace);
  if (filtered.length === 0) return undefined;

  const nonEmpty: (
    | { kind: "text"; text: string; node: t.JSXText }
    | { kind: "path"; path: NodePath<t.JSXElement["children"][number]> }
  )[] = [];

  for (const childPath of filtered) {
    if (childPath.isJSXText()) {
      const text = preserveWhitespace
        ? childPath.node.value
        : trimWhitespace(childPath.node.value);
      if (text.length > 0) {
        nonEmpty.push({ kind: "text", text, node: childPath.node });
      }
    } else {
      nonEmpty.push({ kind: "path", path: childPath });
    }
  }

  if (nonEmpty.length === 0) return undefined;

  const multi = nonEmpty.length > 1;
  let dynamic = false;
  const pathNodes: t.Node[] = [];
  const transformed: t.Expression[] = [];

  for (const item of nonEmpty) {
    if (item.kind === "text") {
      pathNodes.push(item.node);
      transformed.push(t.stringLiteral(item.text));
    } else {
      const child = transformChild(item.path, fileState, {
        componentChild: true,
        wrapMemo: multi,
      });
      if (child) {
        dynamic = dynamic || child.dynamic;
        pathNodes.push(item.path.node);
        transformed.push(child.expr);
      }
    }
  }

  if (transformed.length === 0) return undefined;

  if (transformed.length === 1) {
    const first = transformed[0];
    const firstNode = pathNodes[0];
    if (
      !t.isJSXExpressionContainer(firstNode) &&
      !t.isJSXSpreadChild(firstNode) &&
      !t.isJSXText(firstNode)
    ) {
      return { expr: t.arrowFunctionExpression([], first), dynamic: true };
    }
    return { expr: first, dynamic };
  }

  return {
    expr: t.arrowFunctionExpression([], t.arrayExpression(transformed)),
    dynamic: true,
  };
}

function transformFragment(
  path: NodePath<t.JSXFragment>,
  fileState: FileState,
): t.ArrayExpression {
  const { preserveWhitespace } = fileState.opts;
  const filtered = filterChildren(path.get("children"), preserveWhitespace);
  const elements: t.Expression[] = [];

  for (const childPath of filtered) {
    if (childPath.isJSXText()) {
      const text = preserveWhitespace
        ? childPath.node.value
        : trimWhitespace(childPath.node.value);
      if (text.length > 0) {
        elements.push(t.stringLiteral(text));
      }
    } else {
      const child = transformChild(childPath, fileState, {
        componentChild: false,
        wrapMemo: true,
      });
      if (child) {
        elements.push(child.expr);
      }
    }
  }

  return t.arrayExpression(elements);
}

function transformChild(
  path: NodePath<t.JSXElement["children"][number]>,
  fileState: FileState,
  info: { componentChild: boolean; wrapMemo: boolean },
): ChildTransformResult | undefined {
  if (path.isJSXElement()) {
    return { expr: transformElement(path, fileState), dynamic: false };
  }
  if (path.isJSXFragment()) {
    return { expr: transformFragment(path, fileState), dynamic: false };
  }
  if (path.isJSXExpressionContainer()) {
    const exprPath = path.get("expression");
    if (exprPath.isJSXEmptyExpression()) return undefined;
    const expr = exprPath.node as t.Expression;

    if (
      !isDynamic(exprPath, fileState, {
        checkMember: true,
        checkTags: info.componentChild,
      })
    ) {
      return { expr, dynamic: false };
    }

    let wrapped: t.Expression;
    if (
      fileState.opts.wrapConditionals &&
      (t.isLogicalExpression(expr) || t.isConditionalExpression(expr))
    ) {
      wrapped = transformCondition(
        exprPath as NodePath<t.LogicalExpression | t.ConditionalExpression>,
        fileState,
      );
    } else if (!info.componentChild && isUnwrappableZeroArgCall(expr)) {
      wrapped = expr.callee;
    } else {
      wrapped = t.arrowFunctionExpression([], expr);
    }

    return {
      expr: info.wrapMemo ? wrapInMemo(path, fileState, wrapped) : wrapped,
      dynamic: true,
    };
  }
  if (path.isJSXSpreadChild()) {
    const exprPath = path.get("expression");
    if (!isDynamic(exprPath, fileState, { checkMember: true })) {
      return { expr: exprPath.node, dynamic: false };
    }
    const wrapped = t.arrowFunctionExpression([], exprPath.node);
    return {
      expr: info.wrapMemo ? wrapInMemo(path, fileState, wrapped) : wrapped,
      dynamic: true,
    };
  }
  return undefined;
}

function wrapInMemo(
  path: NodePath,
  fileState: FileState,
  expr: t.Expression,
): t.Expression {
  const { memoWrapper, addSourceInfo } = fileState.opts;
  if (!memoWrapper) return expr;

  const args: t.Expression[] = [expr];
  if (addSourceInfo) {
    const target = t.isArrowFunctionExpression(expr) ? expr.body : expr;
    const name = describeExpression(target);
    if (name) {
      args.push(t.booleanLiteral(false), t.stringLiteral(name));
    }
  }
  return t.callExpression(registerImport(path, fileState, memoWrapper), args);
}

function isUnwrappableZeroArgCall(
  expr: t.Expression,
): expr is t.CallExpression & { callee: t.Expression } {
  return (
    t.isCallExpression(expr) &&
    expr.arguments.length === 0 &&
    !t.isV8IntrinsicIdentifier(expr.callee) &&
    !t.isCallExpression(expr.callee) &&
    !t.isMemberExpression(expr.callee) &&
    !t.isOptionalMemberExpression(expr.callee)
  );
}

function isDynamic(
  path: NodePath<t.Node | null>,
  fileState: FileState,
  options: { checkMember?: boolean; checkTags?: boolean },
): boolean {
  const { checkMember = false, checkTags = false } = options;
  const expr = path.node;
  if (!expr || t.isFunction(expr)) return false;

  if (
    expr.leadingComments &&
    expr.leadingComments[0] &&
    expr.leadingComments[0].value.trim() === fileState.opts.staticMarker
  ) {
    expr.leadingComments.shift();
    return false;
  }

  if (t.isCallExpression(expr) || t.isOptionalCallExpression(expr)) {
    return true;
  }

  if (checkMember && t.isMemberExpression(expr)) {
    const object = expr.object;
    if (
      t.isIdentifier(object) &&
      (!expr.computed ||
        !isDynamic(
          (path as NodePath<t.MemberExpression>).get("property"),
          fileState,
          options,
        ))
    ) {
      const binding = path.scope.getBinding(object.name);
      if (binding && binding.path.isImportNamespaceSpecifier()) {
        return false;
      }
    }
    return true;
  }

  if (
    checkMember &&
    (t.isOptionalMemberExpression(expr) ||
      t.isSpreadElement(expr) ||
      (t.isBinaryExpression(expr) && expr.operator === "in"))
  ) {
    return true;
  }

  if (
    checkTags &&
    (t.isJSXElement(expr) ||
      (t.isJSXFragment(expr) && expr.children.length > 0))
  ) {
    return true;
  }

  let dynamic = false;
  path.traverse({
    Function(p) {
      if (p.isObjectMethod() && p.node.computed) {
        if (isDynamic(p.get("key"), fileState, options)) {
          dynamic = true;
          p.stop();
        }
      }
      p.skip();
    },
    CallExpression(p) {
      dynamic = true;
      p.stop();
    },
    OptionalCallExpression(p) {
      dynamic = true;
      p.stop();
    },
    MemberExpression(p) {
      if (checkMember) {
        dynamic = true;
        p.stop();
      }
    },
    OptionalMemberExpression(p) {
      if (checkMember) {
        dynamic = true;
        p.stop();
      }
    },
    SpreadElement(p) {
      if (checkMember) {
        dynamic = true;
        p.stop();
      }
    },
    BinaryExpression(p) {
      if (checkMember && p.node.operator === "in") {
        dynamic = true;
        p.stop();
      }
    },
    JSXElement(p) {
      if (checkTags) {
        dynamic = true;
        p.stop();
      } else {
        p.skip();
      }
    },
    JSXFragment(p) {
      if (checkTags && p.node.children.length > 0) {
        dynamic = true;
        p.stop();
      } else {
        p.skip();
      }
    },
  });

  return dynamic;
}

function transformCondition(
  path: NodePath<t.LogicalExpression | t.ConditionalExpression>,
  fileState: FileState,
): t.ArrowFunctionExpression;
function transformCondition(
  path: NodePath<t.LogicalExpression | t.ConditionalExpression>,
  fileState: FileState,
  deep: true,
): t.Expression;
function transformCondition(
  path: NodePath<t.LogicalExpression | t.ConditionalExpression>,
  fileState: FileState,
  deep = false,
): t.Expression {
  const expr = path.node;
  const memoWrapTest = (test: t.Expression): t.Expression => {
    const cond = t.isBinaryExpression(test)
      ? test
      : t.unaryExpression("!", t.unaryExpression("!", test, true), true);
    const fn = t.arrowFunctionExpression([], cond);
    const wrapped = fileState.opts.memoWrapper
      ? t.callExpression(
          registerImport(path, fileState, fileState.opts.memoWrapper),
          [fn],
        )
      : fn;
    return t.callExpression(wrapped, []);
  };

  if (
    t.isConditionalExpression(expr) &&
    (isDynamic(path.get("consequent"), fileState, { checkTags: true }) ||
      isDynamic(path.get("alternate"), fileState, { checkTags: true }))
  ) {
    if (isDynamic(path.get("test"), fileState, { checkMember: true })) {
      expr.test = memoWrapTest(expr.test);
      if (
        t.isConditionalExpression(expr.consequent) ||
        t.isLogicalExpression(expr.consequent)
      ) {
        expr.consequent = transformCondition(
          path.get("consequent") as NodePath<
            t.LogicalExpression | t.ConditionalExpression
          >,
          fileState,
          true,
        );
      }
      if (
        t.isConditionalExpression(expr.alternate) ||
        t.isLogicalExpression(expr.alternate)
      ) {
        expr.alternate = transformCondition(
          path.get("alternate") as NodePath<
            t.LogicalExpression | t.ConditionalExpression
          >,
          fileState,
          true,
        );
      }
    }
  } else if (t.isLogicalExpression(expr)) {
    let nextPath: NodePath<t.LogicalExpression> =
      path as NodePath<t.LogicalExpression>;
    // Handle top-level `||`, e.g. `cond && <A /> || <B />`
    while (
      nextPath.node.operator !== "&&" &&
      t.isLogicalExpression(nextPath.node.left)
    ) {
      nextPath = nextPath.get("left") as NodePath<t.LogicalExpression>;
    }
    if (
      nextPath.node.operator === "&&" &&
      isDynamic(nextPath.get("right"), fileState, { checkTags: true }) &&
      isDynamic(nextPath.get("left"), fileState, { checkMember: true })
    ) {
      nextPath.node.left = memoWrapTest(nextPath.node.left);
    }
  }

  return deep ? expr : t.arrowFunctionExpression([], expr);
}

function getTargetFunctionParent(
  path: NodePath,
  parent: ReturnType<NodePath["scope"]["getFunctionParent"]>,
) {
  let current = path.scope.getFunctionParent();
  while (
    current &&
    current !== parent &&
    current.path.isArrowFunctionExpression()
  ) {
    current = current.path.parentPath.scope.getFunctionParent();
  }
  return current;
}

function transformThis(
  path: NodePath<t.JSXElement | t.JSXFragment>,
): (node: t.Expression) => t.Expression {
  const parent = path.scope.getFunctionParent();
  let thisId: t.Identifier | undefined;

  const ensureThisId = (subPath: NodePath) => {
    thisId ??= subPath.scope.generateUidIdentifier("self$");
    return thisId;
  };

  const replaceJSXThis = (subPath: NodePath<t.JSXElement>) => {
    let source: NodePath = subPath.get("openingElement").get("name");
    while (source.isJSXMemberExpression()) {
      source = source.get("object");
    }
    if (
      source.isJSXIdentifier() &&
      source.node.name === "this" &&
      getTargetFunctionParent(subPath, parent) === parent
    ) {
      const id = ensureThisId(subPath);
      source.replaceWith(t.jsxIdentifier(id.name));
      if (subPath.node.closingElement) {
        subPath.node.closingElement.name = t.cloneNode(
          subPath.node.openingElement.name,
        );
      }
    }
  };

  if (path.isJSXElement()) {
    replaceJSXThis(path);
  }

  path.traverse({
    ThisExpression(subPath) {
      if (getTargetFunctionParent(subPath, parent) === parent) {
        subPath.replaceWith(t.cloneNode(ensureThisId(subPath)));
      }
    },
    JSXElement: replaceJSXThis,
  });

  return (node) => {
    if (!thisId) return node;

    const decl = t.variableDeclaration("const", [
      t.variableDeclarator(thisId, t.thisExpression()),
    ]);
    let inClassField = false;
    for (
      let cur: NodePath | null = path.parentPath;
      cur && cur !== parent?.path;
      cur = cur.parentPath
    ) {
      if (cur.isClassProperty() || cur.isClassPrivateProperty()) {
        inClassField = true;
        break;
      }
    }

    if (!inClassField) {
      if (
        parent &&
        parent.block.type !== "ClassMethod" &&
        t.isBlockStatement((parent.block as t.Function).body)
      ) {
        parent.push({ id: thisId, init: t.thisExpression(), kind: "const" });
        return node;
      }

      const stmt = path.getStatementParent();
      if (stmt && stmt.parentPath?.isBlockParent()) {
        stmt.insertBefore(decl);
        return node;
      }
    }

    return t.callExpression(
      t.arrowFunctionExpression(
        [],
        t.blockStatement([decl, t.returnStatement(node)]),
      ),
      [],
    );
  };
}

function filterChildren(
  children: NodePath<t.JSXElement["children"][number]>[],
  preserveWhitespace: boolean,
): NodePath<t.JSXElement["children"][number]>[] {
  return children.filter(({ node }) => {
    if (
      t.isJSXExpressionContainer(node) &&
      t.isJSXEmptyExpression(node.expression)
    ) {
      return false;
    }
    if (!preserveWhitespace && t.isJSXText(node)) {
      const raw = String(node.extra?.raw ?? node.value);
      if (/^[\r\n]\s*$/.test(raw)) return false;
    }
    return true;
  });
}

function trimWhitespace(text: string): string {
  let out = text.replace(/\r/g, "");
  if (/\n/.test(out)) {
    out = out
      .split("\n")
      .map((line, i) => (i ? line.replace(/^\s*/g, "") : line))
      .filter((line) => !/^\s*$/.test(line))
      .join(" ");
  }
  return out.replace(/\s+/g, " ");
}

function createSourceInfoNode(loc: t.SourceLocation): t.ObjectExpression {
  const importMetaUrl = t.memberExpression(
    t.metaProperty(t.identifier("import"), t.identifier("meta")),
    t.identifier("url"),
  );
  return t.objectExpression([
    t.objectProperty(t.identifier("fileName"), importMetaUrl),
    t.objectProperty(
      t.identifier("lineNumber"),
      t.numericLiteral(loc.start.line),
    ),
    t.objectProperty(
      t.identifier("columnNumber"),
      t.numericLiteral(loc.start.column + 1),
    ),
  ]);
}

function describeExpression(node: t.Node, depth = 0): string | null {
  if (depth > 4) return "…";
  if (t.isIdentifier(node)) return node.name;
  if (t.isMemberExpression(node) || t.isOptionalMemberExpression(node)) {
    const obj = describeExpression(node.object, depth + 1);
    if (!obj) return null;
    if (node.computed) {
      const prop = t.isIdentifier(node.property)
        ? node.property.name
        : t.isStringLiteral(node.property)
          ? node.property.value
          : t.isNumericLiteral(node.property)
            ? String(node.property.value)
            : "…";
      return truncName(`${obj}[${prop}]`);
    }
    const propName = t.isIdentifier(node.property) ? node.property.name : "?";
    return truncName(`${obj}.${propName}`);
  }
  if (t.isCallExpression(node) || t.isOptionalCallExpression(node)) {
    const callee = describeExpression(node.callee, depth + 1);
    return callee ? truncName(`${callee}(…)`) : null;
  }
  if (t.isConditionalExpression(node)) {
    const test = describeExpression(node.test, depth + 1);
    return test ? truncName(`${test} ? …`) : null;
  }
  if (t.isLogicalExpression(node)) {
    const left = describeExpression(node.left, depth + 1);
    return left ? truncName(`${left} ${node.operator} …`) : null;
  }
  if (t.isTemplateLiteral(node)) return "template";
  if (t.isArrowFunctionExpression(node) || t.isFunctionExpression(node)) {
    const body = t.isBlockStatement(node.body)
      ? null
      : describeExpression(node.body, depth + 1);
    return body ? truncName(`() => ${body}`) : null;
  }
  return null;
}

function truncName(s: string | null): string | null {
  return s != null && s.length > MAX_EXPR_NAME_LEN
    ? s.slice(0, MAX_EXPR_NAME_LEN - 1) + "…"
    : s;
}

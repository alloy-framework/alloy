/**
 * Alloy Babel 8 JSX runtime transform (`alloyJsxTransform`).
 *
 * **Purpose:** Standard JSX evaluates props and children eagerly, which breaks
 * Alloy's reactive execution model (components run once lazily in their target
 * scope, and dynamic props/children must re-evaluate when signals change). This
 * plugin compiles JSX directly against `@alloy-js/core/jsx-runtime`:
 * - PascalCase / member tags → `createComponent(Tag, props, source?)`
 * - Lowercase tags (`<group>`, `<indent>`, `<hbr />`, …) → `createIntrinsic(name, props)`
 * - Dynamic props & children → getters / `memo()` thunks; spreads → `mergeProps()`
 * - Fragments (`<>…</>`) → arrays (preserving single-child fragments for `preserveFragments`)
 *
 * **Why this replaces `@alloy-js/babel-plugin-jsx-dom-expressions`:**
 * Alloy only targets its own `AlloyNode` runtime, never DOM templates, SSR,
 * hydration, event delegation, or HTML nesting validation. Owning this small,
 * typed Babel 8 plugin drops ~20k lines of forked SolidJS code, Rollup/CJS
 * bundling, and HTML-entity/validation dependencies, while letting Alloy emit
 * clean runtime code directly (e.g. source info only on components, no Solid
 * `ref` rewriting, accurate single-child memo checks).
 *
 * **How it works:** Runs in the same Babel pass after `@alloy-js/babel-plugin`
 * (whitespace normalization and `.jsx` → `.js` rewrites). For each root
 * `JSXElement` / `JSXFragment`:
 * 1. Hoists enclosing `this` references (`transformThis`) safely before
 *    expressions are wrapped in getters or thunks.
 * 2. Classifies tags as components vs. intrinsics and inspects each prop/child
 *    with `isDynamic` (respecting `@once` comments and `import * as` static imports).
 * 3. Wraps dynamic props in getters, dynamic spreads in `mergeProps`, dynamic
 *    multi-child/fragment slots in `memo()`, and conditional JSX tests (`&&`,
 *    `?:`) in memoized boolean checks (`wrapConditionals`).
 * 4. When `addSourceInfo` is enabled, attaches `import.meta.url` source
 *    locations to components and readable expression labels to `memo()` calls.
 */

import type { NodePath, PluginObject, PluginPass } from "@babel/core";
import { addNamed } from "@babel/helper-module-imports";
import SyntaxJSX from "@babel/plugin-syntax-jsx";
import * as t from "@babel/types";

const MAX_EXPR_NAME_LEN = 50;
const BOOLEAN_BINARY_OPS = new Set([
  "==",
  "!=",
  "===",
  "!==",
  "<",
  "<=",
  ">",
  ">=",
  "in",
  "instanceof",
]);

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
}

interface Ctx {
  moduleName: string;
  wrapConditionals: boolean;
  preserveWhitespace: boolean;
  addSourceInfo: boolean;
  imports: Map<string, t.Identifier>;
}

function getCtx(state: PluginPass): Ctx {
  let ctx = state.get("alloyCtx") as Ctx | undefined;
  if (!ctx) {
    const opts = (state.opts ?? {}) as AlloyJsxTransformOptions;
    const env = process.env.BABEL_ENV ?? process.env.NODE_ENV;
    ctx = {
      moduleName: opts.moduleName ?? "@alloy-js/core/jsx-runtime",
      wrapConditionals: opts.wrapConditionals ?? true,
      preserveWhitespace: opts.preserveWhitespace ?? true,
      addSourceInfo: opts.addSourceInfo ?? env !== "production",
      imports: new Map(),
    };
    state.set("alloyCtx", ctx);
  }
  return ctx;
}

/**
 * Babel 8 plugin that compiles Alloy JSX into reactive `@alloy-js/core/jsx-runtime`
 * calls (`createComponent`, `createIntrinsic`, `memo`, `mergeProps`).
 */
export default function alloyJsxTransform(): PluginObject<PluginPass> {
  const visitJSX = (
    path: NodePath<t.JSXElement | t.JSXFragment>,
    state: PluginPass,
  ) => {
    if ((path.node as { alloyCreated?: boolean }).alloyCreated) return;
    const ctx = getCtx(state);
    const wrapThis = transformThis(path);
    const expr = path.isJSXFragment()
      ? transformFragment(path, ctx)
      : transformElement(path as NodePath<t.JSXElement>, ctx);
    path.replaceWith(wrapThis(expr));
  };

  return {
    name: "Alloy JSX Runtime Transform",
    inherits:
      (SyntaxJSX as unknown as { default?: PluginObject["inherits"] })
        .default ?? (SyntaxJSX as unknown as PluginObject["inherits"]),
    visitor: { JSXElement: visitJSX, JSXFragment: visitJSX },
  };
}

function helper(path: NodePath, ctx: Ctx, name: string): t.Identifier {
  let id = ctx.imports.get(name);
  if (!id) {
    id = addNamed(path, name, ctx.moduleName, { nameHint: `_$${name}` });
    ctx.imports.set(name, id);
  }
  return t.cloneNode(id);
}

const getter = (
  key: t.Identifier | t.StringLiteral,
  body: t.Expression | t.BlockStatement,
) =>
  t.objectMethod(
    "get",
    key,
    [],
    t.isBlockStatement(body)
      ? body
      : t.blockStatement([t.returnStatement(body)]),
  );

const idOrStr = (name: string) =>
  t.isValidIdentifier(name) ? t.identifier(name) : t.stringLiteral(name);

function convertTag(node: t.JSXOpeningElement["name"]): t.Expression {
  if (t.isJSXMemberExpression(node)) {
    const prop = convertTag(node.property);
    return t.memberExpression(
      convertTag(node.object),
      prop,
      t.isStringLiteral(prop),
    );
  }
  if (t.isJSXIdentifier(node)) {
    return node.name === "this" ? t.thisExpression() : idOrStr(node.name);
  }
  return t.stringLiteral(`${node.namespace.name}:${node.name.name}`);
}

function isIntrinsicTag(name: t.JSXOpeningElement["name"]): string | null {
  if (!t.isJSXIdentifier(name)) return null;
  const n = name.name;
  return n[0] && n[0] === n[0].toLowerCase() && /^[a-zA-Z]/.test(n[0])
    ? n
    : null;
}

function transformElement(
  path: NodePath<t.JSXElement>,
  ctx: Ctx,
): t.Expression {
  const openingName = path.node.openingElement.name;
  if (t.isJSXNamespacedName(openingName)) {
    throw path.buildCodeFrameError(
      `Namespaced JSX tag <${openingName.namespace.name}:${openingName.name.name}> is not supported in Alloy.`,
    );
  }
  const intrinsic = isIntrinsicTag(openingName);
  const tagId = intrinsic
    ? t.stringLiteral(intrinsic)
    : convertTag(openingName);

  const childrenProp = transformElementChildren(path.get("children"), ctx);
  const props: t.Expression[] = [];
  let objProps: (t.ObjectProperty | t.ObjectMethod)[] = [];
  let dynamicSpread = false;

  for (const attrPath of path.get("openingElement").get("attributes")) {
    if (attrPath.isJSXSpreadAttribute()) {
      if (objProps.length > 0) {
        props.push(t.objectExpression(objProps));
        objProps = [];
      }
      const argPath = attrPath.get("argument");
      if (isDynamic(argPath, true, false)) {
        dynamicSpread = true;
        props.push(
          isUnwrappableCall(argPath.node)
            ? argPath.node.callee
            : t.arrowFunctionExpression([], argPath.node),
        );
      } else {
        props.push(argPath.node);
      }
      continue;
    }

    const attr = attrPath as NodePath<t.JSXAttribute>;
    const name = t.isJSXIdentifier(attr.node.name)
      ? attr.node.name.name
      : `${attr.node.name.namespace.name}:${attr.node.name.name.name}`;
    if (childrenProp && name === "children") continue;

    const key = idOrStr(name);
    const valPath = attr.get("value");
    if (!valPath.node) {
      objProps.push(t.objectProperty(key, t.booleanLiteral(true)));
    } else if (valPath.isStringLiteral()) {
      // Fresh StringLiteral avoids Babel re-emitting raw JSX entities.
      objProps.push(t.objectProperty(key, t.stringLiteral(valPath.node.value)));
    } else if (valPath.isJSXElement()) {
      objProps.push(getter(key, transformElement(valPath, ctx)));
    } else if (valPath.isJSXFragment()) {
      const frag = transformFragment(valPath, ctx);
      objProps.push(
        frag.elements.length > 0
          ? getter(key, frag)
          : t.objectProperty(key, frag),
      );
    } else if (valPath.isJSXExpressionContainer()) {
      const exprPath = valPath.get("expression");
      if (exprPath.isJSXEmptyExpression()) continue;
      const expr = exprPath.node as t.Expression;
      if (!isDynamic(exprPath, true, true)) {
        objProps.push(t.objectProperty(key, expr));
      } else if (
        ctx.wrapConditionals &&
        (t.isLogicalExpression(expr) || t.isConditionalExpression(expr))
      ) {
        const fn = transformCondition(
          exprPath as NodePath<t.LogicalExpression | t.ConditionalExpression>,
          ctx,
        );
        objProps.push(getter(key, (fn as t.ArrowFunctionExpression).body));
      } else if (
        t.isCallExpression(expr) &&
        expr.arguments.length === 0 &&
        t.isArrowFunctionExpression(expr.callee) &&
        !expr.callee.async &&
        expr.callee.params.length === 0
      ) {
        objProps.push(getter(key, expr.callee.body));
      } else {
        objProps.push(getter(key, expr));
      }
    }
  }

  if (childrenProp) objProps.push(childrenProp);
  if (objProps.length > 0 || props.length === 0) {
    props.push(t.objectExpression(objProps));
  }

  const propsExpr =
    props.length > 1 || dynamicSpread
      ? t.callExpression(helper(path, ctx, "mergeProps"), props)
      : props[0];

  const args: t.Expression[] = [tagId, propsExpr];
  if (!intrinsic && ctx.addSourceInfo && path.node.loc?.start) {
    args.push(
      t.objectExpression([
        t.objectProperty(
          t.identifier("fileName"),
          t.memberExpression(
            t.metaProperty(t.identifier("import"), t.identifier("meta")),
            t.identifier("url"),
          ),
        ),
        t.objectProperty(
          t.identifier("lineNumber"),
          t.numericLiteral(path.node.loc.start.line),
        ),
        t.objectProperty(
          t.identifier("columnNumber"),
          t.numericLiteral(path.node.loc.start.column + 1),
        ),
      ]),
    );
  }

  return t.callExpression(
    helper(path, ctx, intrinsic ? "createIntrinsic" : "createComponent"),
    args,
  );
}

function collectChildren(
  children: NodePath<t.JSXElement["children"][number]>[],
  ctx: Ctx,
  componentChild: boolean,
) {
  const items: (
    | { text: string; node: t.JSXText }
    | { path: NodePath<t.JSXElement["children"][number]> }
  )[] = [];

  for (const child of children) {
    if (child.isJSXText()) {
      const raw = String(child.node.extra?.raw ?? child.node.value);
      if (!ctx.preserveWhitespace && /^[\r\n]\s*$/.test(raw)) continue;
      const text = ctx.preserveWhitespace
        ? child.node.value
        : trimWhitespace(child.node.value);
      if (text.length > 0) items.push({ text, node: child.node });
    } else if (
      !child.isJSXExpressionContainer() ||
      !child.get("expression").isJSXEmptyExpression()
    ) {
      items.push({ path: child });
    }
  }

  const wrapMemo = !componentChild || items.length > 1;
  const exprs: t.Expression[] = [];
  const nodes: t.Node[] = [];
  let dynamic = false;

  for (const item of items) {
    if ("text" in item) {
      nodes.push(item.node);
      exprs.push(t.stringLiteral(item.text));
      continue;
    }
    const child = transformChild(item.path, ctx, componentChild, wrapMemo);
    if (child) {
      dynamic ||= child.dynamic;
      nodes.push(item.path.node);
      exprs.push(child.expr);
    }
  }

  return { exprs, nodes, dynamic };
}

function transformElementChildren(
  children: NodePath<t.JSXElement["children"][number]>[],
  ctx: Ctx,
) {
  const { exprs, nodes, dynamic } = collectChildren(children, ctx, true);
  if (exprs.length === 0) return undefined;

  const key = t.identifier("children");
  if (exprs.length > 1) return getter(key, t.arrayExpression(exprs));

  const [first] = exprs;
  const isNodeTag =
    !t.isJSXExpressionContainer(nodes[0]) &&
    !t.isJSXSpreadChild(nodes[0]) &&
    !t.isJSXText(nodes[0]);
  if (dynamic || isNodeTag) {
    return getter(key, t.isArrowFunctionExpression(first) ? first.body : first);
  }
  return t.objectProperty(key, first);
}

function transformFragment(path: NodePath<t.JSXFragment>, ctx: Ctx) {
  return t.arrayExpression(
    collectChildren(path.get("children"), ctx, false).exprs,
  );
}

function transformChild(
  path: NodePath<t.JSXElement["children"][number]>,
  ctx: Ctx,
  componentChild: boolean,
  wrapMemo: boolean,
): { expr: t.Expression; dynamic: boolean } | undefined {
  if (path.isJSXElement()) {
    return { expr: transformElement(path, ctx), dynamic: false };
  }
  if (path.isJSXFragment()) {
    return { expr: transformFragment(path, ctx), dynamic: false };
  }
  if (!path.isJSXExpressionContainer() && !path.isJSXSpreadChild()) {
    return undefined;
  }

  const exprPath = path.get("expression");
  if (exprPath.isJSXEmptyExpression()) return undefined;
  const expr = exprPath.node as t.Expression;
  const isContainer = path.isJSXExpressionContainer();

  if (!isDynamic(exprPath, true, componentChild && isContainer)) {
    return { expr, dynamic: false };
  }

  // Compute the debug label before `transformCondition` rewrites `expr` in place.
  const unwrapCall = isContainer && !componentChild && isUnwrappableCall(expr);
  const memoLabel =
    wrapMemo && ctx.addSourceInfo
      ? describeExpression(unwrapCall ? expr.callee : expr)
      : null;

  let wrapped: t.Expression;
  if (
    isContainer &&
    ctx.wrapConditionals &&
    (t.isLogicalExpression(expr) || t.isConditionalExpression(expr))
  ) {
    wrapped = transformCondition(
      exprPath as NodePath<t.LogicalExpression | t.ConditionalExpression>,
      ctx,
    );
  } else if (unwrapCall) {
    wrapped = expr.callee;
  } else {
    wrapped = t.arrowFunctionExpression([], expr);
  }

  if (!wrapMemo) return { expr: wrapped, dynamic: true };

  const args: t.Expression[] = [wrapped];
  if (memoLabel) {
    args.push(t.booleanLiteral(false), t.stringLiteral(memoLabel));
  }
  return {
    expr: t.callExpression(helper(path, ctx, "memo"), args),
    dynamic: true,
  };
}

function isUnwrappableCall(
  expr: t.Expression,
): expr is t.CallExpression & { callee: t.Identifier } {
  return (
    t.isCallExpression(expr) &&
    expr.arguments.length === 0 &&
    t.isIdentifier(expr.callee)
  );
}

function isStaticNamespaceMember(
  path: NodePath<t.MemberExpression>,
  checkMember: boolean,
  checkTags: boolean,
): boolean {
  const node = path.node;
  return Boolean(
    t.isIdentifier(node.object) &&
    (!node.computed ||
      !isDynamic(path.get("property"), checkMember, checkTags)) &&
    path.scope.getBinding(node.object.name)?.path.isImportNamespaceSpecifier(),
  );
}

function isDynamicNode(
  path: NodePath<t.Node | null>,
  checkMember: boolean,
  checkTags: boolean,
): boolean {
  const node = path.node;
  if (!node) return false;
  if (t.isCallExpression(node) || t.isOptionalCallExpression(node)) return true;
  if (checkMember) {
    if (t.isMemberExpression(node)) {
      return !isStaticNamespaceMember(
        path as NodePath<t.MemberExpression>,
        checkMember,
        checkTags,
      );
    }
    if (
      t.isOptionalMemberExpression(node) ||
      t.isSpreadElement(node) ||
      (t.isBinaryExpression(node) && node.operator === "in")
    ) {
      return true;
    }
  }
  return (
    checkTags &&
    (t.isJSXElement(node) ||
      (t.isJSXFragment(node) && node.children.length > 0))
  );
}

function isDynamic(
  path: NodePath<t.Node | null>,
  checkMember: boolean,
  checkTags: boolean,
): boolean {
  const node = path.node;
  if (!node || t.isFunction(node)) return false;
  const onceIdx = node.leadingComments?.findIndex(
    (c) => c.value.trim() === "@once",
  );
  if (onceIdx !== undefined && onceIdx >= 0) {
    node.leadingComments!.splice(onceIdx, 1);
    return false;
  }
  if (
    checkMember &&
    t.isMemberExpression(node) &&
    isStaticNamespaceMember(
      path as NodePath<t.MemberExpression>,
      checkMember,
      checkTags,
    )
  ) {
    return false;
  }
  if (isDynamicNode(path, checkMember, checkTags)) return true;

  let dynamic = false;
  path.traverse({
    enter(p: NodePath) {
      if (p.isFunction()) {
        if (
          p.isObjectMethod() &&
          p.node.computed &&
          isDynamic(p.get("key"), checkMember, checkTags)
        ) {
          dynamic = true;
          p.stop();
        }
        p.skip();
      } else if (
        checkMember &&
        p.isMemberExpression() &&
        isStaticNamespaceMember(p, checkMember, checkTags)
      ) {
        p.skip();
      } else if (isDynamicNode(p, checkMember, checkTags)) {
        dynamic = true;
        p.stop();
      } else if (!checkTags && (p.isJSXElement() || p.isJSXFragment())) {
        p.skip();
      }
    },
  });
  return dynamic;
}

function transformCondition(
  path: NodePath<t.LogicalExpression | t.ConditionalExpression>,
  ctx: Ctx,
  deep = false,
): t.Expression {
  const expr = path.node;
  const memoTest = (test: t.Expression) => {
    const cond =
      t.isBinaryExpression(test) && BOOLEAN_BINARY_OPS.has(test.operator)
        ? test
        : t.unaryExpression("!", t.unaryExpression("!", test, true), true);
    return t.callExpression(
      t.callExpression(helper(path, ctx, "memo"), [
        t.arrowFunctionExpression([], cond),
      ]),
      [],
    );
  };

  if (
    t.isConditionalExpression(expr) &&
    (isDynamic(path.get("consequent"), false, true) ||
      isDynamic(path.get("alternate"), false, true)) &&
    isDynamic(path.get("test"), true, false)
  ) {
    expr.test = memoTest(expr.test);
    for (const branch of ["consequent", "alternate"] as const) {
      const b = path.get(branch);
      if (b.isConditionalExpression() || b.isLogicalExpression()) {
        expr[branch] = transformCondition(b, ctx, true);
      }
    }
  } else if (t.isLogicalExpression(expr)) {
    let cur = path as NodePath<t.LogicalExpression>;
    while (
      cur.node.operator !== "&&" &&
      cur.get("left").isLogicalExpression()
    ) {
      cur = cur.get("left") as NodePath<t.LogicalExpression>;
    }
    if (
      cur.node.operator === "&&" &&
      isDynamic(cur.get("right"), false, true) &&
      isDynamic(cur.get("left"), true, false)
    ) {
      cur.node.left = memoTest(cur.node.left);
    }
  }

  return deep ? expr : t.arrowFunctionExpression([], expr);
}

function transformThis(
  path: NodePath<t.JSXElement | t.JSXFragment>,
): (node: t.Expression) => t.Expression {
  const parent = path.scope.getFunctionParent();
  let thisId: t.Identifier | undefined;

  const sameThis = (p: NodePath) => {
    let cur = p.scope.getFunctionParent();
    while (cur && cur !== parent && cur.path.isArrowFunctionExpression()) {
      cur = cur.path.parentPath.scope.getFunctionParent();
    }
    return cur === parent;
  };
  const getId = (p: NodePath) =>
    (thisId ??= p.scope.generateUidIdentifier("self$"));

  const replaceJSXThis = (el: NodePath<t.JSXElement>) => {
    let src: NodePath = el.get("openingElement").get("name");
    if (!src.isJSXMemberExpression()) return;
    while (src.isJSXMemberExpression()) src = src.get("object");
    if (src.isJSXIdentifier() && src.node.name === "this" && sameThis(el)) {
      src.replaceWith(t.jsxIdentifier(getId(el).name));
      if (el.node.closingElement) {
        el.node.closingElement.name = t.cloneNode(el.node.openingElement.name);
      }
    }
  };

  path.traverse({
    ThisExpression(p) {
      if (sameThis(p)) p.replaceWith(t.cloneNode(getId(p)));
    },
    JSXElement: replaceJSXThis,
  });

  return (node) => {
    if (!thisId) return node;
    const decl = t.variableDeclaration("const", [
      t.variableDeclarator(thisId, t.thisExpression()),
    ]);
    const inConstructor =
      parent?.path.isClassMethod() && parent.path.node.kind === "constructor";
    const stmt = path.getStatementParent();
    let canHoist = Boolean(
      !inConstructor &&
      stmt?.parentPath?.isBlockParent() &&
      !stmt.isFunction() &&
      !stmt.isClass(),
    );
    if (canHoist) {
      for (
        let cur: NodePath | null = path.parentPath;
        cur && cur !== stmt;
        cur = cur.parentPath
      ) {
        if (
          cur.isFunction() ||
          cur.isClass() ||
          cur.isClassProperty() ||
          cur.isClassPrivateProperty()
        ) {
          canHoist = false;
          break;
        }
      }
    }
    if (canHoist && stmt) {
      stmt.insertBefore(decl);
      return node;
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

function trimWhitespace(text: string): string {
  let out = text.replace(/\r/g, "");
  if (/\n/.test(out)) {
    out = out
      .split("\n")
      .map((line, i) => (i ? line.replace(/^[ \t]*/g, "") : line))
      .filter((line) => !/^[ \t]*$/.test(line))
      .join(" ");
  }
  return out.replace(/[ \t]+/g, " ");
}

function unwrapTS(node: t.Node): t.Node {
  let cur = node;
  while (
    t.isTSAsExpression(cur) ||
    t.isTSNonNullExpression(cur) ||
    t.isTSSatisfiesExpression(cur) ||
    t.isTSTypeAssertion(cur)
  ) {
    cur = cur.expression;
  }
  return cur;
}

function describeExpression(rawNode: t.Node, depth = 0): string | null {
  if (depth > 4) return "…";
  const node = unwrapTS(rawNode);
  let out: string | null = null;
  if (t.isIdentifier(node)) {
    out = node.name;
  } else if (t.isMemberExpression(node) || t.isOptionalMemberExpression(node)) {
    const obj = describeExpression(node.object, depth + 1);
    if (obj) {
      const prop = node.computed
        ? t.isIdentifier(node.property)
          ? node.property.name
          : t.isStringLiteral(node.property)
            ? node.property.value
            : t.isNumericLiteral(node.property)
              ? String(node.property.value)
              : "…"
        : t.isIdentifier(node.property)
          ? node.property.name
          : t.isPrivateName(node.property)
            ? `#${node.property.id.name}`
            : "?";
      out = node.computed ? `${obj}[${prop}]` : `${obj}.${prop}`;
    }
  } else if (t.isCallExpression(node) || t.isOptionalCallExpression(node)) {
    const callee = describeExpression(node.callee, depth + 1);
    if (callee) out = `${callee}(…)`;
  } else if (t.isConditionalExpression(node)) {
    const test = describeExpression(node.test, depth + 1);
    if (test) out = `${test} ? …`;
  } else if (t.isLogicalExpression(node)) {
    const left = describeExpression(node.left, depth + 1);
    if (left) out = `${left} ${node.operator} …`;
  } else if (t.isTemplateLiteral(node)) {
    out = "template";
  } else if (
    t.isArrowFunctionExpression(node) ||
    t.isFunctionExpression(node)
  ) {
    const body = t.isBlockStatement(node.body)
      ? null
      : describeExpression(node.body, depth + 1);
    if (body) out = `() => ${body}`;
  }
  return out && out.length > MAX_EXPR_NAME_LEN
    ? out.slice(0, MAX_EXPR_NAME_LEN - 1) + "…"
    : out;
}

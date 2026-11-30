import { transformSync } from "@babel/core";
import { describe, expect, it } from "vitest";

import alloyPreset, {
  alloyJsxTransform,
  type AlloyJsxTransformOptions,
} from "../src/index.js";

function compile(code: string, options: AlloyJsxTransformOptions = {}): string {
  const result = transformSync(code, {
    configFile: false,
    babelrc: false,
    filename: "test.tsx",
    plugins: [[alloyJsxTransform, { addSourceInfo: false, ...options }]],
  });
  return result?.code ?? "";
}

describe("alloyJsxTransform", () => {
  it("routes components to createComponent and lowercase tags to createIntrinsic", () => {
    const out = compile(
      "const x = <Widget><group shouldBreak><hbr /></group></Widget>;",
    );
    expect(out).toContain("_$createComponent(Widget,");
    expect(out).toContain('_$createIntrinsic("group",');
    expect(out).toContain("shouldBreak: true");
    expect(out).toContain('_$createIntrinsic("hbr", {})');
  });

  it("emits getters for dynamic props, plain values for static props and @once / namespace imports", () => {
    const out = compile(`
      import * as ns from "./ns.js";
      const x = (
        <Widget
          staticStr="hi"
          staticNum={42}
          nsVal={ns.CONST}
          onceVal={/*@once*/ state.value}
          dynVal={state.value}
          fnProp={() => state.value}
          zeroIife={(() => compute())()}
          paramIife={((n) => n + 1)(state.x)}
        />
      );
    `);
    expect(out).toContain('staticStr: "hi"');
    expect(out).toContain("staticNum: 42");
    expect(out).toContain("nsVal: ns.CONST");
    expect(out).toContain("onceVal: state.value");
    expect(out).toContain("get dynVal() {\n    return state.value;\n  }");
    expect(out).toContain("fnProp: () => state.value");
    expect(out).toContain("get zeroIife() {\n    return compute();\n  }");
    expect(out).toContain(
      "get paramIife() {\n    return (n => n + 1)(state.x);\n  }",
    );
  });

  it("uses mergeProps for spreads and preserves reactivity for dynamic spreads", () => {
    const out = compile(
      "const x = <Widget a={1} {...props} {...getProps()} b={state.b} />;",
    );
    expect(out).toContain("_$mergeProps({");
    expect(out).toContain("}, props, getProps, {");
    expect(out).toContain("get b() {\n    return state.b;\n  }");
  });

  it("always emits arrays for fragments and handles JSX comments without crashing", () => {
    const single = compile("const x = <>1</>;");
    expect(single).toContain('const x = ["1"];');

    const withComment = compile(`
      const a = <>{/* a comment */}<Child /></>;
      const b = <Parent>{/* a comment */}<Child /></Parent>;
    `);
    expect(withComment).toContain("const a = [_$createComponent(Child, {})];");
    expect(withComment).toContain("_$createComponent(Parent, {");
    expect(withComment).toContain(
      "get children() {\n    return _$createComponent(Child, {});\n  }",
    );
  });

  it("wraps conditional JSX tests in memo when wrapConditionals is enabled", () => {
    const out = compile(
      "const x = <Parent>{state.cond && <Child />}{state.a ? <A /> : <B />}</Parent>;",
    );
    expect(out).toContain("_$memo(() => !!state.cond)()");
    expect(out).toContain("_$memo(() => !!state.a)()");
  });

  it("hoists this safely in methods and class fields", () => {
    const out = compile(`
      class C {
        field = <Widget val={this.x} />;
        render() {
          return <this.Comp val={this.y} />;
        }
      }
    `);
    expect(out).toContain("const _self$ = this;");
    expect(out).toContain("return _self$.x;");
    expect(out).toContain("_$createComponent(_self$2.Comp,");
  });

  it("emits source info on components only and names memo expressions when addSourceInfo is true", () => {
    const out = compile(
      `
      const a = <Widget><group>{signal.value}</group></Widget>;
      const b = <>{a.b.c}{getData()}{arr[0]}{obj["key"]}{x?.y}</>;
    `,
      { addSourceInfo: true },
    );
    expect(out).toContain("fileName: import.meta.url");
    expect(out.match(/fileName:/g)).toHaveLength(1);
    expect(out).toContain('false, "a.b.c"');
    expect(out).toContain('false, "getData"');
    expect(out).toContain('false, "arr[0]"');
    expect(out).toContain('false, "obj[key]"');
    expect(out).toContain('false, "x.y"');
  });

  it("omits memo names when addSourceInfo is false", () => {
    const out = compile("const x = <>{signal.value}</>;", {
      addSourceInfo: false,
    });
    expect(out).toContain("_$memo");
    expect(out).not.toContain('"signal.value"');
  });

  it("preserves whitespace through the full alloyPreset pipeline and does not memo-wrap a single expression", () => {
    const multi = transformSync(
      `
      const x = (
        <Widget>
          hello {state.name}!
        </Widget>
      );
    `,
      {
        configFile: false,
        babelrc: false,
        filename: "test.tsx",
        presets: [[alloyPreset, { addSourceInfo: false }]],
      },
    );
    expect(multi?.code).toContain(
      'return ["hello ", _$memo(() => state.name), "!"];',
    );

    const singleExpr = transformSync(
      `
      const x = (
        <Widget>
          {state.items}
        </Widget>
      );
    `,
      {
        configFile: false,
        babelrc: false,
        filename: "test.tsx",
        presets: [[alloyPreset, { addSourceInfo: false }]],
      },
    );
    expect(singleExpr?.code).toContain("return state.items;");
    expect(singleExpr?.code).not.toContain("_$memo");
  });
});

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
          nsOnceKey={ns[/*@once*/ getKey()]}
          onceVal={/* note */ /*@once*/ state.value}
          dynVal={state.value}
          fnProp={() => state.value}
          zeroIife={(() => compute())()}
          asyncIife={(async () => await fetch())()}
          paramIife={((n) => n + 1)(state.x)}
          bareEl=<Child />
          bareFrag=<></>
        />
      );
    `);
    expect(out).toContain('staticStr: "hi"');
    expect(out).toContain("staticNum: 42");
    expect(out).toContain("nsVal: ns.CONST");
    expect(out).toContain("nsOnceKey: ns[getKey()]");
    expect(out).toContain("onceVal: /* note */state.value");
    expect(out).toContain("get dynVal() {\n    return state.value;\n  }");
    expect(out).toContain("fnProp: () => state.value");
    expect(out).toContain("get zeroIife() {\n    return compute();\n  }");
    expect(out).toContain(
      "get asyncIife() {\n    return (async () => await fetch())();\n  }",
    );
    expect(out).toContain(
      "get paramIife() {\n    return (n => n + 1)(state.x);\n  }",
    );
    expect(out).toContain(
      "get bareEl() {\n    return _$createComponent(Child, {});\n  }",
    );
    expect(out).toContain("bareFrag: []");
  });

  it("uses mergeProps for spreads and keeps dynamic callees reactive", () => {
    const out = compile(
      "const x = <Widget a={1} {...props} {...getProps()} {...(cond ? getA : getB)()} b={state.b} />;",
    );
    expect(out).toContain("_$mergeProps({");
    expect(out).toContain(
      "}, props, getProps, () => (cond ? getA : getB)(), {",
    );
    expect(out).toContain("get b() {\n    return state.b;\n  }");

    const fragCall = compile("const y = <>{(cond ? a : b)()}</>;");
    expect(fragCall).toContain("_$memo(() => (cond ? a : b)())");
  });

  it("always emits arrays for fragments and handles JSX comments without crashing", () => {
    const single = compile("const x = <>1</>;");
    expect(single).toContain('const x = ["1"];');

    const withComment = compile(`
      const a = <>{/* a comment */}<Child /></>;
      const b = <Parent>{/* a comment */}<Child /></Parent>;
      const c = <Parent children={x}>{/* a comment */}</Parent>;
    `);
    expect(withComment).toContain("const a = [_$createComponent(Child, {})];");
    expect(withComment).toContain("_$createComponent(Parent, {");
    expect(withComment).toContain(
      "get children() {\n    return _$createComponent(Child, {});\n  }",
    );
    expect(withComment).toContain("children: x");
  });

  it("wraps conditional JSX tests in memo when wrapConditionals is enabled", () => {
    const out = compile(
      "const x = <Parent>{state.cond && <Child />}{state.a + state.b ? <A /> : <B />}{state.a === 1 ? <A /> : <B />}</Parent>;",
    );
    expect(out).toContain("_$memo(() => !!state.cond)()");
    expect(out).toContain("_$memo(() => !!(state.a + state.b))()");
    expect(out).toContain("_$memo(() => state.a === 1)()");
  });

  it("hoists this safely in methods, class fields, arrow fields, constructors, and default params", () => {
    const out = compile(`
      class C extends Base {
        field = <Widget val={this.x} />;
        arrowField = () => <Widget val={this.x} />;
        constructor() {
          const make = () => <Widget val={this.x} />;
          const rootTag = (super(), <this.Comp />);
          const withProp = (super(), <Widget val={this.x} />);
          this.v = [make(), rootTag, withProp];
        }
        render(a = <Widget val={this.x} />) {
          return <this.Comp val={this.y}><this.Child /></this.Comp>;
        }
      }
    `);
    // Class field arrow and default param must not hoist `const _self$ = this`
    // above `class C`, and constructor captures must stay expression-local
    // rather than hoisting before `super()`.
    expect(out.indexOf("class C")).toBeLessThan(out.indexOf("const _self$"));
    expect(out).toMatch(
      /arrowField = \(\) => \(\(\) => \{\s*const _self\$\d* = this;/,
    );
    expect(out).toMatch(
      /const make = \(\) => \(\(\) => \{\s*const _self\$\d* = this;/,
    );
    expect(out).toContain(
      "const rootTag = (super(), _$createComponent(this.Comp, {}));",
    );
    expect(out).toMatch(
      /const withProp = \(super\(\), \(\(\) => \{\s*const _self\$\d* = this;/,
    );
    expect(out).toMatch(/render\(a = \(\(\) => \{\s*const _self\$\d* = this;/);
    expect(out).toContain("_$createComponent(this.Comp,");
    expect(out).toMatch(/_\$createComponent\(_self\$\d+\.Child, \{\}\)/);
  });

  it("preserves non-breaking space entities when preserveWhitespace is false", () => {
    const out = compile("const x = <Widget>a&nbsp;  b</Widget>;", {
      preserveWhitespace: false,
    });
    expect(out).toContain('children: "a\\xA0 b"');
  });

  it("emits source info on components only and names memo expressions when addSourceInfo is true", () => {
    const out = compile(
      `
      const a = <Widget><group>{signal.value}</group></Widget>;
      const b = <>{a.b.c}{getData()}{arr[0]}{obj["key"]}{x?.y}{state.cond && <Child />}</>;
    `,
      { addSourceInfo: true },
    );
    expect(out).toContain("fileName: import.meta.url");
    expect(out.match(/fileName:/g)).toHaveLength(2);
    expect(out).toContain('false, "a.b.c"');
    expect(out).toContain('false, "getData"');
    expect(out).toContain('false, "arr[0]"');
    expect(out).toContain('false, "obj[key]"');
    expect(out).toContain('false, "x.y"');
    expect(out).toContain('false, "state.cond && …"');
  });

  it("rejects unsupported namespaced JSX tags at compile time", () => {
    expect(() => compile("const x = <ns:tag />;")).toThrow(
      /Namespaced JSX tag <ns:tag> is not supported/,
    );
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

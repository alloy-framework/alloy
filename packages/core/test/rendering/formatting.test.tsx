import { describe, expect, it } from "vitest";

import { For, Output, SourceFile } from "../../src/index.js";

describe("group", () => {
  it("breaks when shouldBreak is passed", () => {
    expect(
      <group shouldBreak>
        hi
        <sbr />
        bye
      </group>,
    ).toRenderTo(
      `
        hi
        bye
      `,
    );
  });

  it("breaks when flat content exceeds maxWidth even if printWidth allows it", () => {
    expect(
      <>
        call(
        <group maxWidth={10}>
          <indent>
            <sbr />
            12345,
            <br />
            678
          </indent>
          <sbr />
        </group>
        )
      </>,
    ).toRenderTo(`call(12345, 678)`, { printWidth: 80 });

    expect(
      <>
        call(
        <group maxWidth={10}>
          <indent>
            <sbr />
            12345,
            <br />
            6789
          </indent>
          <sbr />
        </group>
        )
      </>,
    ).toRenderTo(
      `
        call(
          12345,
          6789
        )
      `,
      { printWidth: 80 },
    );
  });

  it("still breaks on printWidth when flat content fits within maxWidth", () => {
    expect(
      <>
        long_prefix(
        <group maxWidth={20}>
          <indent>
            <sbr />
            alpha,
            <br />
            beta
          </indent>
          <sbr />
        </group>
        )
      </>,
    ).toRenderTo(
      `
        long_prefix(
          alpha,
          beta
        )
      `,
      { printWidth: 20 },
    );
  });

  it("handles maxWidth={0} and ignores negative, NaN, and infinite values", () => {
    const emptyId = Symbol("empty");
    expect(
      <>
        <group id={emptyId} maxWidth={0}>
          {undefined}
        </group>
        <ifBreak groupId={emptyId} flatContents="flat">
          broken
        </ifBreak>
      </>,
    ).toRenderTo(`flat`, { printWidth: 80 });

    expect(
      <group maxWidth={0}>
        a<sbr />b
      </group>,
    ).toRenderTo(
      `
        a
        b
      `,
      { printWidth: 80 },
    );

    for (const invalid of [-1, Number.NaN, Infinity, -Infinity]) {
      expect(
        <group maxWidth={invalid}>
          alpha,
          <br />
          beta
        </group>,
      ).toRenderTo(`alpha, beta`, { printWidth: 80 });
    }
  });

  it("enforces maxWidth when nested inside an already-flat parent group", () => {
    const innerId = Symbol("inner");
    expect(
      <group>
        pat{" => "}
        <ifBreak>{"{"}</ifBreak>
        foo(
        <group id={innerId} maxWidth={10}>
          <indent>
            <sbr />
            12345,
            <br />
            67890
          </indent>
          <sbr />
        </group>
        )<ifBreak flatContents=",">{"}"}</ifBreak>
        <ifBreak groupId={innerId} flatContents="">
          {" /* broken */"}
        </ifBreak>
      </group>,
    ).toRenderTo(
      `
        pat => foo(
          12345,
          67890
        ), /* broken */
      `,
      { printWidth: 80 },
    );
  });

  it("keeps outer group flat in lookahead when nested maxWidth group breaks onto a new line", () => {
    expect(
      <group>
        long_pattern{" => "}
        <ifBreak>{"{"}</ifBreak>
        foo(
        <group maxWidth={10}>
          <indent>
            <sbr />
            123456,
            <br />
            78901234567890
          </indent>
          <sbr />
        </group>
        )<ifBreak flatContents=",">{"}"}</ifBreak>
      </group>,
    ).toRenderTo(
      `
        long_pattern => foo(
          123456,
          78901234567890
        ),
      `,
      { printWidth: 30 },
    );
  });

  it("breaks an outer maxWidth group when a nested maxWidth group overflows", () => {
    expect(
      <>
        call(
        <group maxWidth={30}>
          <indent>
            <sbr />
            arg1,
            <br />[
            <group maxWidth={15}>
              <indent>
                <sbr />
                12345678,
                <br />
                12345678
              </indent>
              <sbr />
            </group>
            ]
          </indent>
          <sbr />
        </group>
        )
      </>,
    ).toRenderTo(
      `
        call(
          arg1,
          [
            12345678,
            12345678
          ]
        )
      `,
      { printWidth: 80 },
    );
  });

  it("observes nested maxWidth group breaks in outer lookahead for ifBreak groupId", () => {
    const innerId = Symbol("inner");
    expect(
      <group>
        <group id={innerId} maxWidth={5}>
          123456
        </group>
        <ifBreak groupId={innerId} flatContents="ok">
          _long_broken_suffix
        </ifBreak>
        <br />
        tail
      </group>,
    ).toRenderTo(
      `
        123456_long_broken_suffix
        tail
      `,
      { printWidth: 20 },
    );

    const extId = Symbol("ext");
    const capId = Symbol("cap");
    expect(
      <group>
        <group id={extId}>
          123456
          <br />
          789012
        </group>{" "}
        <group id={capId} maxWidth={8}>
          <ifBreak groupId={extId} flatContents="ok">
            long_broken
          </ifBreak>
          <br />
          tail
        </group>
      </group>,
    ).toRenderTo(
      `
        123456
        789012 long_broken
        tail
      `,
      { printWidth: 15 },
    );
  });

  it("respects maxWidth inside fill", () => {
    for (const printWidth of [80, Number.POSITIVE_INFINITY]) {
      expect(
        <fill>
          alpha
          <br />
          <group maxWidth={5}>
            123,
            <br />
            456
          </group>
          <br />
          omega
        </fill>,
      ).toRenderTo(
        `
          alpha
          123,
          456
          omega
        `,
        { printWidth },
      );
    }

    expect(
      <fill>
        alpha
        <br />
        <group maxWidth={10}>
          123,
          <br />
          456
        </group>
        <br />
        omega
      </fill>,
    ).toRenderTo(`alpha 123, 456 omega`, { printWidth: 80 });
  });

  it("resolves flattenable nested groups inside a broken maxWidth group during lookahead", () => {
    expect(
      <group>
        <group maxWidth={0}>
          <group>
            <ifBreak flatContents="a">12345678901</ifBreak>
          </group>
          <br />b
        </group>
        <br />c
      </group>,
    ).toRenderTo(
      `
        a
        b c
      `,
      { printWidth: 10 },
    );
  });

  it("checks flat ancestor continuation after cap-induced newlines", () => {
    expect(
      <group>
        <group maxWidth={1}>
          a<br />b
        </group>
        <br />
        cccccc
        <br />
        dddddd
      </group>,
    ).toRenderTo(
      `
        a
        b
        cccccc
        dddddd
      `,
      { printWidth: 10 },
    );

    // Accounts for indentation on the post-cap line (`  b cccccc` = 10 cols).
    expect(
      <indent>
        <group>
          <group maxWidth={1}>
            a<br />b
          </group>
          <br />
          cccccc
        </group>
      </indent>,
    ).toRenderTo(
      `
        a
          b cccccc
      `,
      { printWidth: 10, tabWidth: 2 },
    );
    expect(
      <indent>
        <group>
          <group maxWidth={1}>
            a<br />b
          </group>
          <br />
          cccccc
        </group>
      </indent>,
    ).toRenderTo(
      `
        a
          b
          cccccc
      `,
      { printWidth: 9, tabWidth: 2 },
    );

    // Overlong interior lines inside a broken capped group do not force the
    // outer group to break when the first line and post-cap tail fit.
    expect(
      <group>
        pat{" => "}
        <ifBreak>{"{"}</ifBreak>
        foo(
        <group maxWidth={10}>
          <indent>
            <sbr />
            "a_very_long_interior_line_exceeding_30_cols"
          </indent>
          <sbr />
        </group>
        )<ifBreak flatContents=",">{"}"}</ifBreak>
      </group>,
    ).toRenderTo(
      `
        pat => foo(
          "a_very_long_interior_line_exceeding_30_cols"
        ),
      `,
      { printWidth: 30 },
    );
  });

  it("does not leak remeasurement when overflowing maxWidth group emits zero newlines", () => {
    const innerId = Symbol("inner");
    expect(
      <group>
        <group id={innerId} maxWidth={3}>
          1234
        </group>{" "}
        <group>
          alpha
          <br />
          beta
        </group>
        <ifBreak groupId={innerId} flatContents="">
          !
        </ifBreak>
      </group>,
    ).toRenderTo(`1234 alpha beta!`, { printWidth: 20 });
  });

  it("remeasures following siblings when overflowing maxWidth group breaks after a nested group", () => {
    expect(
      <group>
        <group maxWidth={5}>
          <group>
            ab
            <br />
            cd
          </group>
          <br />
          123456789012345
        </group>{" "}
        <group>
          123456
          <br />
          789012
        </group>
      </group>,
    ).toRenderTo(
      `
        ab cd
        123456789012345 123456
        789012
      `,
      { printWidth: 20 },
    );

    expect(
      <group>
        <group maxWidth={5}>
          123456
          <br />
          7890
        </group>{" "}
        <group>
          aaaaaaaaaa
          <br />
          bbbbbbbbbbbbbbbb
        </group>{" "}
        <group>
          123456
          <br />
          789012
        </group>
      </group>,
    ).toRenderTo(
      `
        123456
        7890 aaaaaaaaaa
        bbbbbbbbbbbbbbbb 123456
        789012
      `,
      { printWidth: 20 },
    );

    // An intervening sibling group with zero newlines that breaks while
    // remeasuring must still keep remeasuring active for following siblings.
    expect(
      <group>
        <group maxWidth={3}>
          1234
          <br />
          56789012345
        </group>{" "}
        <group>ab</group>{" "}
        <group>
          12345
          <br />
          67890
        </group>
      </group>,
    ).toRenderTo(
      `
        1234
        56789012345 ab 12345
        67890
      `,
      { printWidth: 20 },
    );
  });

  it("handles deeply nested maxWidth groups without exponential slowdown", () => {
    let content = (
      <>
        a<br />b
      </>
    );
    for (let i = 0; i < 35; i++) {
      content = <group maxWidth={100}>{content}</group>;
    }
    expect(content).toRenderTo(`a b`, { printWidth: 100 });

    const externalId = Symbol("external");
    let withExternal = (
      <>
        <ifBreak groupId={externalId} flatContents="a">
          a
        </ifBreak>
        <br />b
      </>
    );
    for (let i = 0; i < 35; i++) {
      withExternal = <group maxWidth={100}>{withExternal}</group>;
    }
    expect(
      <>
        <group id={externalId}>x</group> {withExternal}
      </>,
    ).toRenderTo(`x a b`, { printWidth: 100 });
  });

  it("records resolved mode accurately for empty named groups", () => {
    const flatId = Symbol("flatEmpty");
    const breakId = Symbol("breakEmpty");

    expect(
      <>
        <group id={flatId}>{undefined}</group>
        <ifBreak groupId={flatId} flatContents="flat">
          broken
        </ifBreak>
      </>,
    ).toRenderTo(`flat`);

    expect(
      <>
        <group id={breakId} shouldBreak>
          {undefined}
        </group>
        <ifBreak groupId={breakId} flatContents="flat">
          broken
        </ifBreak>
      </>,
    ).toRenderTo(`broken`);
  });
});
describe("indent", () => {
  it("indents its children", () => {
    expect(
      <>
        a
        <indent>
          <hardline />b
        </indent>
      </>,
    ).toRenderTo(`
      a
        b
    `);
  });
});

describe("dedent and markAsRoot", () => {
  it("dedents its children", () => {
    expect(
      <>
        base
        <indent>
          <hbr />a
          <dedent>
            <hardline />b
          </dedent>
        </indent>
      </>,
    ).toRenderTo(`
    base
      a
    b
    `);
  });
});

describe("dedentToRoot and setRoot", () => {
  it("dedents to the indent level marked by the root when not marked", () => {
    expect(
      <>
        base
        <indent>
          <hbr />a
          <dedentToRoot>
            <hbr />b
          </dedentToRoot>
        </indent>
      </>,
    ).toRenderTo(`
    base
      a
    b
    `);
  });
  it("dedents to the indent level marked by the root when marked", () => {
    expect(
      <>
        base
        <indent>
          <hbr />
          root
          <markAsRoot>
            <indent>
              <hbr />a
              <dedentToRoot>
                <hbr />b
              </dedentToRoot>
            </indent>
          </markAsRoot>
        </indent>
      </>,
    ).toRenderTo(`
    base
      root
        a
      b
    `);
  });
});

describe("softline", () => {
  it("breaks to to a new line when needed", () => {
    expect(
      <group>
        1234567890
        <softline />
        1234567890
      </group>,
    ).toRenderTo(`12345678901234567890`, { printWidth: 25 });
    expect(
      <group>
        1234567890
        <softline />
        1234567890
      </group>,
    ).toRenderTo(
      `
        1234567890
        1234567890
      `,
      { printWidth: 15 },
    );
    expect(
      <group>
        1234567890
        <sbr />
        1234567890
      </group>,
    ).toRenderTo(`12345678901234567890`, { printWidth: 25 });
    expect(
      <group>
        1234567890
        <sbr />
        1234567890
      </group>,
    ).toRenderTo(
      `
        1234567890
        1234567890
      `,
      { printWidth: 15 },
    );
  });
});

describe("hardline", () => {
  it("always breaks to a new line", () => {
    expect(
      <group>
        1234567890
        <hardline />
        1234567890
      </group>,
    ).toRenderTo(
      `
        1234567890
        1234567890
      `,
    );
    expect(
      <group>
        1234567890
        <hbr />
        1234567890
      </group>,
    ).toRenderTo(
      `
        1234567890
        1234567890
      `,
    );
  });
});

describe("line", () => {
  it("creates a new line when needed, is otherwise space", () => {
    expect(
      <group>
        1234567890
        <line />
        1234567890
      </group>,
    ).toRenderTo(`1234567890 1234567890`, { printWidth: 25 });
    expect(
      <group>
        1234567890
        <line />
        1234567890
      </group>,
    ).toRenderTo(
      `
        1234567890
        1234567890
      `,
      { printWidth: 15 },
    );
    expect(
      <group>
        1234567890
        <br />
        1234567890
      </group>,
    ).toRenderTo(`1234567890 1234567890`, { printWidth: 25 });
    expect(
      <group>
        1234567890
        <br />
        1234567890
      </group>,
    ).toRenderTo(
      `
        1234567890
        1234567890
      `,
      { printWidth: 15 },
    );
  });
});

describe("literalline", () => {
  it("always creates a new line", () => {
    expect(
      <>
        base
        <indent>
          <hbr />
          1234567890
          <literalline />
          1234567890
          <hbr />x
        </indent>
      </>,
    ).toRenderTo(
      `
        base
          1234567890
        1234567890
          x
      `,
    );
    expect(
      <>
        base
        <indent>
          <hbr />
          1234567890
          <lbr />
          1234567890
          <hbr />x
        </indent>
      </>,
    ).toRenderTo(
      `
        base
          1234567890
        1234567890
          x
      `,
    );
  });
});

describe("lineSuffix and lineSuffixBoundary", () => {
  it("adds a line suffix", () => {
    expect(
      <>
        hello<lineSuffix>// comment</lineSuffix> there
        <hbr />
        how<lineSuffix>// another comment</lineSuffix> are{" "}
        <lineSuffixBoundary />
        you
      </>,
    ).toRenderTo(
      `
        hello there// comment
        how are // another comment
        you
      `,
    );
  });
});

describe("breakParent", () => {
  it("breaks the parent group", () => {
    expect(
      <group>
        <breakParent />
        one
        <sbr />
        two
      </group>,
    ).toRenderTo(
      `
        one
        two
      `,
    );
  });
});

describe("ifBreak", () => {
  it("renders the children when broken", () => {
    expect(
      <group>
        <ifBreak flatContents="bye">hi</ifBreak>
      </group>,
    ).toRenderTo(`bye`);
  });

  it("renders the children when not broken", () => {
    expect(
      <group>
        <ifBreak flatContents="bye">hi</ifBreak>
        <breakParent />
      </group>,
    ).toRenderTo(`hi`);
  });

  it("renders flatContents that are elements", () => {
    function Foo() {
      return "Foo";
    }
    const contents = (
      <>
        <Foo />
        <Foo />
      </>
    );

    expect(
      <group>
        <ifBreak flatContents={contents}>hi</ifBreak>
      </group>,
    ).toRenderTo(`FooFoo`);
  });

  it("works with a group id", () => {
    const id = Symbol();
    expect(
      <>
        <group id={id}>
          a<hbr />b<hbr />
        </group>
        <ifBreak groupId={id}>c</ifBreak>
      </>,
    ).toRenderTo(`a\nb\nc`);
  });
});

describe("fill", () => {
  it("fills the group with its children", () => {
    const items = ["one", "two", "three", "four", "five", "six"];
    // place a <br /> after every item except the last
    const filledItems = items.map((item, index) => (
      <>
        {item}
        {index < items.length - 1 && <br />}
      </>
    ));

    expect(<fill>{filledItems}</fill>).toRenderTo(
      `one two three four\nfive six`,
      { printWidth: 20 },
    );
  });
});

describe("align", () => {
  it("aligns contents with a number of spaces", () => {
    expect(
      <>
        base
        <align width={4}>
          <hbr />
          hi
        </align>
      </>,
    ).toRenderTo(
      `
        base
            hi
      `,
    );
  });

  it("aligns contents with a string", () => {
    expect(
      <>
        base
        <align string="XXXX">
          <hbr />
          hi
        </align>
      </>,
    ).toRenderTo(
      `
        base
        XXXXhi
      `,
    );
  });
});

it("all works together", () => {
  const argCount = 2;
  const args = Array.from({ length: argCount }, (_, i) => `arg${i + 1}`);
  expect(
    <>
      <group>
        async function foo(
        <indent>
          <sbr />
          <For
            each={args}
            joiner={
              <>
                ,<br />
              </>
            }
          >
            {(arg) => <>{arg}: string</>}
          </For>
        </indent>
        <sbr />)
      </group>
      : void {"{"}
      <indent>
        <hbr />
        // function body
      </indent>
      <hbr />
      {"}"}
    </>,
  ).toRenderTo(
    `
    async function foo(arg1: string, arg2: string): void {
      // function body
    }
  `,
    { printWidth: 80 },
  );
});

it("formats based on the output component props", () => {
  const template = (
    <Output printWidth={5}>
      <SourceFile path="foo.txt" filetype="text/plain">
        <group>
          1<br />2<br />3<br />4<br />5<br />6
        </group>
      </SourceFile>
    </Output>
  );

  expect(template).toRenderTo(
    `
      1
      2
      3
      4
      5
      6
    `,
  );
});

it("formats based on the source file component props", () => {
  const template = (
    <Output>
      <SourceFile path="foo.txt" filetype="text/plain" printWidth={5}>
        <group>
          1<br />2<br />3<br />4<br />5<br />6
        </group>
      </SourceFile>
    </Output>
  );

  expect(template).toRenderTo(
    `
      1
      2
      3
      4
      5
      6
    `,
  );
});

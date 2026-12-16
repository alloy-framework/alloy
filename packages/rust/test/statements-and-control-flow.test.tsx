import {
  code,
  List,
  memberRefkey,
  Output,
  printTree,
  ref,
  refkey,
  render,
  renderTree,
  Show,
} from "@alloy-js/core";
import { d } from "@alloy-js/core/testing";
import { expect, it } from "vitest";

import {
  BlockExpression,
  BlockScope,
  ClosureExpression,
  createRustNamePolicy,
  ElseClause,
  ElseIfClause,
  Field,
  FieldInit,
  ForExpression,
  FunctionCallExpression,
  FunctionDeclaration,
  IfExpression,
  LetStatement,
  LoopExpression,
  MatchArm,
  MatchExpression,
  ReferenceType,
  rustNameConflictResolver,
  SourceFile,
  StructDeclaration,
  StructExpression,
  WhileExpression,
} from "../src/index.js";
import { createRustTestWrapper } from "../testing/index.js";

it("registers symbol-backed LetStatement with refkey, name policy, conflict resolution, and let-else", () => {
  const { Wrapper } = createRustTestWrapper({
    namePolicy: createRustNamePolicy(),
    nameConflictResolver: rustNameConflictResolver,
  });
  const totalRef = refkey();
  const typeRef = refkey();
  const dupFirstRef = refkey();
  const dupSecondRef = refkey();

  expect(
    <Wrapper>
      <FunctionDeclaration name="demo" returnType="usize">
        <List>
          <LetStatement
            name="totalCount"
            mutable
            type="usize"
            refkey={totalRef}
            initializer="0"
          />
          <LetStatement name="type" refkey={typeRef}>
            1
          </LetStatement>
          <LetStatement name="item" refkey={dupFirstRef}>
            2
          </LetStatement>
          <LetStatement name="item" refkey={dupSecondRef}>
            3
          </LetStatement>
          <LetStatement name="deferred" type="i32" />
          <LetStatement pattern="(left, right)" initializer="(4, 5)" />
          <LetStatement
            pattern="Some(extra)"
            initializer="maybe"
            else="return 0;"
          />
          <BlockExpression>
            <List>
              {code`${totalRef} += ${typeRef} + ${dupFirstRef} + ${dupSecondRef};`}
              <LetStatement name="item">99</LetStatement>
            </List>
          </BlockExpression>
          {code`${totalRef} + left + right + extra`}
        </List>
      </FunctionDeclaration>
    </Wrapper>,
  ).toRenderTo(d`
    fn demo() -> usize {
        let mut total_count: usize = 0;
        let r#type = 1;
        let item = 2;
        let item_2 = 3;
        let deferred: i32;
        let (left, right) = (4, 5);
        let Some(extra) = maybe else {
            return 0;
        };
        {
            total_count += r#type + item + item_2;
            let item = 99;
        }
        total_count + left + right + extra
    }
  `);
});

it("wires LetStatement symbol slots for explicit types, ReferenceType, and StructExpression inference", () => {
  const { Wrapper } = createRustTestWrapper({
    namePolicy: createRustNamePolicy(),
  });
  const userRef = refkey();
  const nameFieldRef = refkey();
  const explicitLocalRef = refkey();
  const borrowedLocalRef = refkey();
  const inferredLocalRef = refkey();

  expect(
    <Wrapper>
      <StructDeclaration name="user" pub refkey={userRef}>
        <List comma hardline enderPunctuation>
          <Field name="displayName" type="String" pub refkey={nameFieldRef} />
        </List>
      </StructDeclaration>
      <hbr />
      <FunctionDeclaration name="inspect">
        <List>
          <LetStatement
            name="explicit"
            type={userRef}
            refkey={explicitLocalRef}
            initializer="load_user()"
          />
          <LetStatement
            name="borrowed"
            type={<ReferenceType type={userRef} />}
            refkey={borrowedLocalRef}
            initializer={code`&${explicitLocalRef}`}
          />
          <LetStatement name="inferred" refkey={inferredLocalRef}>
            <StructExpression type={userRef}>
              <List comma hardline enderPunctuation>
                <FieldInit refkey={nameFieldRef}>"Ada".into()</FieldInit>
              </List>
            </StructExpression>
          </LetStatement>
          {code`log(&${memberRefkey(explicitLocalRef, nameFieldRef)});`}
          {code`log(&${memberRefkey(borrowedLocalRef, nameFieldRef)});`}
          {code`log(&${memberRefkey(inferredLocalRef, nameFieldRef)});`}
        </List>
      </FunctionDeclaration>
    </Wrapper>,
  ).toRenderTo(d`
    pub struct User {
        pub display_name: String,
    }
    fn inspect() {
        let explicit: User = load_user();
        let borrowed: &User = &explicit;
        let inferred = User {
            display_name: "Ada".into(),
        };
        log(&explicit.display_name);
        log(&borrowed.display_name);
        log(&inferred.display_name);
    }
  `);
});

it("scopes LetStatement inside BlockExpression and validates name/pattern props", () => {
  const innerRef = refkey();

  expect(() =>
    render(
      <Output>
        <SourceFile path="lib.rs">
          <FunctionDeclaration name="leak">
            <BlockExpression>
              <LetStatement name="secret" refkey={innerRef}>
                42
              </LetStatement>
            </BlockExpression>
            <hbr />
            {code`let _ = ${innerRef};`}
          </FunctionDeclaration>
        </SourceFile>
      </Output>,
    ),
  ).toThrow(
    /Cannot reference local symbol 'secret' outside its enclosing lexical scope/,
  );

  expect(() =>
    render(
      <Output>
        <SourceFile path="lib.rs">
          <FunctionDeclaration name="bad">
            <LetStatement {...({} as any)} />
          </FunctionDeclaration>
        </SourceFile>
      </Output>,
    ),
  ).toThrow(/requires either a `name` or `pattern`/);

  expect(() =>
    render(
      <Output>
        <SourceFile path="lib.rs">
          <FunctionDeclaration name="bad">
            <LetStatement {...({ name: "x", pattern: "(a, b)" } as any)}>
              pair
            </LetStatement>
          </FunctionDeclaration>
        </SourceFile>
      </Output>,
    ),
  ).toThrow(/cannot specify both `name` and `pattern`/);

  expect(() =>
    render(
      <Output>
        <SourceFile path="lib.rs">
          <FunctionDeclaration name="bad">
            <LetStatement
              {...({ pattern: "(a, b)", mutable: true } as any)}
              initializer="pair"
            />
          </FunctionDeclaration>
        </SourceFile>
      </Output>,
    ),
  ).toThrow(/cannot specify `mutable` with `pattern`/);
});

it("parenthesizes brace-ending initializers in let-else statements while keeping simple initializers unparenthesized", () => {
  const { Wrapper } = createRustTestWrapper();

  expect(
    <Wrapper>
      <FunctionDeclaration name="let_else_parens">
        <List>
          <LetStatement
            pattern="Some(a)"
            initializer="get_value()"
            else="return;"
          />
          <LetStatement pattern="Some(b)" else="return;">
            <BlockExpression>maybe</BlockExpression>
          </LetStatement>
          <LetStatement name="c" else="return;">
            <BlockExpression>compute()</BlockExpression>
          </LetStatement>
          <LetStatement pattern="Some(d)" else="return;">
            <IfExpression condition="flag">Some(1)</IfExpression>
            <ElseClause>None</ElseClause>
          </LetStatement>
          <LetStatement
            pattern="Some(e)"
            initializer={code`{ raw_opt }`}
            else="return;"
          />
        </List>
      </FunctionDeclaration>
    </Wrapper>,
  ).toRenderTo(d`
    fn let_else_parens() {
        let Some(a) = get_value() else {
            return;
        };
        let Some(b) = ({
            maybe
        }) else {
            return;
        };
        let c = ({
            compute()
        }) else {
            return;
        };
        let Some(d) = (if flag {
            Some(1)
        } else {
            None
        }) else {
            return;
        };
        let Some(e) = ({ raw_opt }) else {
            return;
        };
    }
  `);
});

it("renders BlockExpression modifiers (unsafe, async, async move, const, label) and empty blocks", () => {
  const { Wrapper } = createRustTestWrapper();

  expect(
    <Wrapper>
      <FunctionDeclaration name="blocks">
        <List>
          <BlockExpression />
          <BlockExpression unsafe>*ptr</BlockExpression>
          <BlockExpression async>fetch().await</BlockExpression>
          <BlockExpression async move>
            owned.process().await
          </BlockExpression>
          <BlockExpression const>1 + 2</BlockExpression>
          <BlockExpression label="blk">break 'blk;</BlockExpression>
        </List>
      </FunctionDeclaration>
    </Wrapper>,
  ).toRenderTo(d`
    fn blocks() {
        {}
        unsafe {
            *ptr
        }
        async {
            fetch().await
        }
        async move {
            owned.process().await
        }
        const {
            1 + 2
        }
        'blk: {
            break 'blk;
        }
    }
  `);
});

it("renders IfExpression, ElseIfClause, and ElseClause with independent branch scopes", () => {
  const { Wrapper } = createRustTestWrapper({
    namePolicy: createRustNamePolicy(),
    nameConflictResolver: rustNameConflictResolver,
  });
  const aRef = refkey();
  const bRef = refkey();
  const cRef = refkey();

  expect(
    <Wrapper>
      <FunctionDeclaration
        name="classify"
        parameters={[{ name: "n", type: "i32" }]}
        returnType="i32"
      >
        <IfExpression condition="n > 0">
          <List>
            <LetStatement name="val" refkey={aRef}>
              n
            </LetStatement>
            {aRef}
          </List>
        </IfExpression>
        <ElseIfClause condition="n < 0">
          <List>
            <LetStatement name="val" refkey={bRef}>
              -n
            </LetStatement>
            {bRef}
          </List>
        </ElseIfClause>
        <ElseClause>
          <List>
            <LetStatement name="val" refkey={cRef}>
              0
            </LetStatement>
            {cRef}
          </List>
        </ElseClause>
      </FunctionDeclaration>
    </Wrapper>,
  ).toRenderTo(d`
    fn classify(n: i32) -> i32 {
        if n > 0 {
            let val = n;
            val
        } else if n < 0 {
            let val = -n;
            val
        } else {
            let val = 0;
            val
        }
    }
  `);
});

it("renders MatchExpression with inline arms, guards, multiline code blocks, and comma-free block arms", () => {
  const { Wrapper } = createRustTestWrapper({
    namePolicy: createRustNamePolicy(),
    nameConflictResolver: rustNameConflictResolver,
  });
  const offsetRef = refkey();
  const scaledRef = refkey();

  expect(
    <Wrapper>
      <FunctionDeclaration name="eval" returnType="i32">
        <List>
          <LetStatement name="offset" refkey={offsetRef}>
            10
          </LetStatement>
          <MatchExpression expression="input">
            <List>
              <MatchArm pattern="Some(n)" guard="n > 0">
                {code`n + ${offsetRef}`}
              </MatchArm>
              <MatchArm pattern="Some(n)">
                <List>
                  <LetStatement name="scaled" refkey={scaledRef}>
                    n * -1
                  </LetStatement>
                  {code`${scaledRef} + ${offsetRef}`}
                </List>
              </MatchArm>
              <MatchArm pattern="Err(e)">
                {code`
                  log_err(e);
                  -1
                `}
              </MatchArm>
              <MatchArm pattern="Pending">
                <BlockScope>0</BlockScope>
              </MatchArm>
              <MatchArm pattern="None" block>
                0
              </MatchArm>
              <MatchArm pattern="_">{true}</MatchArm>
            </List>
          </MatchExpression>
        </List>
      </FunctionDeclaration>
    </Wrapper>,
  ).toRenderTo(d`
    fn eval() -> i32 {
        let offset = 10;
        match input {
            Some(n) if n > 0 => n + offset,
            Some(n) => {
                let scaled = n * -1;
                scaled + offset
            }
            Err(e) => {
                log_err(e);
                -1
            }
            Pending => {
                0
            }
            None => {
                0
            }
            _ => {}
        }
    }
  `);
});

it("renders ForExpression with outer-scoped iterator, inner symbol-backed binding, WhileExpression, and LoopExpression", () => {
  const { Wrapper } = createRustTestWrapper({
    namePolicy: createRustNamePolicy(),
    nameConflictResolver: rustNameConflictResolver,
  });
  const outerItemRef = refkey();
  const loopItemRef = refkey();

  expect(
    <Wrapper>
      <FunctionDeclaration name="loops">
        <List>
          <LetStatement name="item" refkey={outerItemRef}>
            vec![1, 2, 3]
          </LetStatement>
          <ForExpression
            name="item"
            mutable
            refkey={loopItemRef}
            iterator={outerItemRef}
            label="outer"
          >
            {code`${loopItemRef} += 1;`}
          </ForExpression>
          <ForExpression pattern="(k, v)" iterator="map.iter()">
            process(k, v);
          </ForExpression>
          <WhileExpression condition="let Some(v) = iter.next()" label="drain">
            handle(v);
          </WhileExpression>
          <LoopExpression label="'retry">break 'retry;</LoopExpression>
        </List>
      </FunctionDeclaration>
    </Wrapper>,
  ).toRenderTo(d`
    fn loops() {
        let item = vec![1, 2, 3];
        'outer: for mut item in item {
            item += 1;
        }
        for (k, v) in map.iter() {
            process(k, v);
        }
        'drain: while let Some(v) = iter.next() {
            handle(v);
        }
        'retry: loop {
            break 'retry;
        }
    }
  `);

  const leakedLoopVar = refkey();
  expect(() =>
    render(
      <Output>
        <SourceFile path="lib.rs">
          <FunctionDeclaration name="leak_loop">
            <ForExpression name="elem" refkey={leakedLoopVar} iterator="0..3">
              {code`use_elem(${leakedLoopVar});`}
            </ForExpression>
            <hbr />
            {code`let _ = ${leakedLoopVar};`}
          </FunctionDeclaration>
        </SourceFile>
      </Output>,
    ),
  ).toThrow(
    /Cannot reference local symbol 'elem' outside its enclosing lexical scope/,
  );
});

it("reactively updates BlockExpression modifiers and LetStatement mutable/initializer via renderTree()", () => {
  const isUnsafe = ref(false);
  const isAsync = ref(true);
  const isMutable = ref(false);
  const initExpr = ref("1");

  const tree = renderTree(
    <Output>
      <SourceFile path="lib.rs">
        <FunctionDeclaration name="reactive">
          <BlockExpression unsafe={isUnsafe.value} async={isAsync.value}>
            <LetStatement
              name="count"
              mutable={isMutable.value}
              initializer={initExpr.value}
            />
          </BlockExpression>
        </FunctionDeclaration>
      </SourceFile>
    </Output>,
  );

  expect(printTree(tree, { tabWidth: 4 })).toBe(d`
    fn reactive() {
        async {
            let count = 1;
        }
    }
  `);

  isUnsafe.value = true;
  isAsync.value = false;
  isMutable.value = true;
  initExpr.value = "42";

  expect(printTree(tree, { tabWidth: 4 })).toBe(d`
    fn reactive() {
        unsafe {
            let mut count = 42;
        }
    }
  `);
});

it("overflows single-expression MatchArm to a comma-free block while preserving block-like bodies and block={false}", () => {
  const args61 = [
    "aaaaaaaaaa",
    "bbbbbbbbbb",
    "cccccccccc",
    "dddddddddd",
    "eeeeeeeeeeeee",
  ];

  function WrappedStructBody() {
    return (
      <StructExpression type="MyStruct">
        <List comma hardline enderPunctuation>
          <FieldInit name="a">1</FieldInit>
          <FieldInit name="b">2</FieldInit>
        </List>
      </StructExpression>
    );
  }

  expect(
    <Output>
      <SourceFile path="lib.rs" printWidth={100}>
        <FunctionDeclaration name="dispatch">
          <MatchExpression expression="input">
            <List>
              <MatchArm pattern="Short">value + 1</MatchArm>
              <MatchArm pattern="VeryLongPatternNameThatPushesThisMatchArmPastOneHundredColumnsInTotal">
                some_long_expression_call(arg1, arg2)
              </MatchArm>
              <MatchArm
                pattern="GuardedLongPatternNameThatPushesThisMatchArmPastOneHundredColumns"
                guard="is_ready(ctx)"
              >
                compute_result(arg1)
              </MatchArm>
              <MatchArm
                pattern="VeryLongPatternNameThatExplicitlyDisablesBlockWrappingViaFalseProp"
                block={false}
              >
                keep_inline_expression(arg1, arg2)
              </MatchArm>
              <MatchArm pattern="CappedCall">
                <FunctionCallExpression target="foo" args={args61} />
              </MatchArm>
              <MatchArm pattern="LongPatternNameThatIsStillUnderPrintWidthWhenCombinedWithFooCall">
                <FunctionCallExpression target="foo" args={args61} />
              </MatchArm>
              <MatchArm pattern="NestedMatch">
                <MatchExpression expression="y">
                  <List>
                    <MatchArm pattern="1">2</MatchArm>
                    <MatchArm pattern="_">3</MatchArm>
                  </List>
                </MatchExpression>
              </MatchArm>
              <MatchArm pattern="IfBody">
                <IfExpression condition="cond">1</IfExpression>
                <ElseClause>2</ElseClause>
              </MatchArm>
              <MatchArm pattern="StructBody">
                <StructExpression type="MyStruct">
                  <List comma hardline enderPunctuation>
                    <FieldInit name="a">1</FieldInit>
                    <FieldInit name="b">2</FieldInit>
                  </List>
                </StructExpression>
              </MatchArm>
              <MatchArm pattern="WrappedStructBody">
                <WrappedStructBody />
              </MatchArm>
              <MatchArm pattern="ClosureWithWrappedStruct">
                <ClosureExpression parameters={["x"]}>
                  <WrappedStructBody />
                </ClosureExpression>
              </MatchArm>
              <MatchArm pattern="VeryLongPatternNameThatPushesThisMatchArmPastOneHundredColumnsInTotal">
                <ClosureExpression parameters={["x"]}>
                  some_long_expr(x)
                </ClosureExpression>
              </MatchArm>
              <MatchArm pattern="WrappedNestedCallStruct">
                <FunctionCallExpression
                  target="NonTransformVerdict::Deny"
                  args={[
                    <FunctionCallExpression
                      target="Box::new"
                      args={[<WrappedStructBody />]}
                    />,
                  ]}
                />
              </MatchArm>
              <MatchArm pattern="ClosureCall">
                <FunctionCallExpression
                  target="apply"
                  args={[
                    <ClosureExpression parameters={["x"]}>
                      <List>
                        <LetStatement name="y">x + 1</LetStatement>y
                      </List>
                    </ClosureExpression>,
                  ]}
                />
              </MatchArm>
            </List>
          </MatchExpression>
        </FunctionDeclaration>
      </SourceFile>
    </Output>,
  ).toRenderTo(d`
    fn dispatch() {
        match input {
            Short => value + 1,
            VeryLongPatternNameThatPushesThisMatchArmPastOneHundredColumnsInTotal => {
                some_long_expression_call(arg1, arg2)
            }
            GuardedLongPatternNameThatPushesThisMatchArmPastOneHundredColumns if is_ready(ctx) => {
                compute_result(arg1)
            }
            VeryLongPatternNameThatExplicitlyDisablesBlockWrappingViaFalseProp => keep_inline_expression(arg1, arg2),
            CappedCall => foo(
                aaaaaaaaaa,
                bbbbbbbbbb,
                cccccccccc,
                dddddddddd,
                eeeeeeeeeeeee,
            ),
            LongPatternNameThatIsStillUnderPrintWidthWhenCombinedWithFooCall => foo(
                aaaaaaaaaa,
                bbbbbbbbbb,
                cccccccccc,
                dddddddddd,
                eeeeeeeeeeeee,
            ),
            NestedMatch => match y {
                1 => 2,
                _ => 3,
            },
            IfBody => if cond {
                1
            } else {
                2
            },
            StructBody => MyStruct {
                a: 1,
                b: 2,
            },
            WrappedStructBody => MyStruct {
                a: 1,
                b: 2,
            },
            ClosureWithWrappedStruct => |x| MyStruct {
                a: 1,
                b: 2,
            },
            VeryLongPatternNameThatPushesThisMatchArmPastOneHundredColumnsInTotal => {
                |x| some_long_expr(x)
            }
            WrappedNestedCallStruct => NonTransformVerdict::Deny(Box::new(MyStruct {
                a: 1,
                b: 2,
            })),
            ClosureCall => apply(|x| {
                let y = x + 1;
                y
            }),
        }
    }
  `);

  // Verify MatchArm ConditionalIndentIfBreak toggles reactively without remounting children.
  const useBlockBody = ref(false);
  let armMountCount = 0;
  function ToggleableArmBody() {
    armMountCount++;
    return (
      <>
        <Show when={useBlockBody.value}>
          <WrappedStructBody />
        </Show>
        <Show when={!useBlockBody.value}>
          some_long_expression_call(arg1, arg2)
        </Show>
      </>
    );
  }

  const reactiveTree = renderTree(
    <Output>
      <SourceFile path="lib.rs" printWidth={100}>
        <MatchExpression expression="input">
          <MatchArm pattern="VeryLongPatternNameThatPushesThisMatchArmPastOneHundredColumnsInTotal">
            <ToggleableArmBody />
          </MatchArm>
        </MatchExpression>
      </SourceFile>
    </Output>,
  );

  expect(armMountCount).toBe(1);
  expect(printTree(reactiveTree, { tabWidth: 4, printWidth: 100 })).toBe(d`
    match input {
        VeryLongPatternNameThatPushesThisMatchArmPastOneHundredColumnsInTotal => {
            some_long_expression_call(arg1, arg2)
        }
    }
  `);

  useBlockBody.value = true;
  expect(armMountCount).toBe(1);
  expect(printTree(reactiveTree, { tabWidth: 4, printWidth: 100 })).toBe(d`
    match input {
        VeryLongPatternNameThatPushesThisMatchArmPastOneHundredColumnsInTotal => MyStruct {
            a: 1,
            b: 2,
        },
    }
  `);

  useBlockBody.value = false;
  expect(armMountCount).toBe(1);
  expect(printTree(reactiveTree, { tabWidth: 4, printWidth: 100 })).toBe(d`
    match input {
        VeryLongPatternNameThatPushesThisMatchArmPastOneHundredColumnsInTotal => {
            some_long_expression_call(arg1, arg2)
        }
    }
  `);
});

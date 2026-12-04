import { code, List, Output, refkey, render } from "@alloy-js/core";
import { d } from "@alloy-js/core/testing";
import { expect, it } from "vitest";

import {
  BlockExpression,
  BreakExpression,
  ContinueExpression,
  createRustNamePolicy,
  ElseClause,
  ElseIfClause,
  ForExpression,
  FunctionDeclaration,
  IfExpression,
  LetBinding,
  LoopExpression,
  MatchArm,
  MatchExpression,
  ReturnExpression,
  rustNameConflictResolver,
  SourceFile,
  UnsafeBlock,
  WhileExpression,
} from "../src/index.js";
import { createRustTestWrapper } from "../testing/index.js";

it("registers symbol-backed LetBinding in lexical scope with refkey, name policy, and conflict resolution", () => {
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
          <LetBinding name="totalCount" mutable type="usize" refkey={totalRef}>
            0
          </LetBinding>
          <LetBinding name="type" refkey={typeRef}>
            1
          </LetBinding>
          <LetBinding name="item" refkey={dupFirstRef}>
            2
          </LetBinding>
          <LetBinding name="item" refkey={dupSecondRef}>
            3
          </LetBinding>
          <LetBinding name="deferred" type="i32" />
          <LetBinding pattern="(left, right)">(4, 5)</LetBinding>
          <BlockExpression>
            <List>
              {code`${totalRef} += ${typeRef} + ${dupFirstRef} + ${dupSecondRef};`}
              <LetBinding name="item">99</LetBinding>
            </List>
          </BlockExpression>
          {code`${totalRef} + left + right`}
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
        {
            total_count += r#type + item + item_2;
            let item = 99;
        }
        total_count + left + right
    }
  `);
});

it("scopes LetBinding inside BlockExpression and rejects out-of-scope references", () => {
  const innerRef = refkey();

  expect(() =>
    render(
      <Output>
        <SourceFile path="lib.rs">
          <FunctionDeclaration name="leak">
            <BlockExpression>
              <LetBinding name="secret" refkey={innerRef}>
                42
              </LetBinding>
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
});

it("validates LetBinding name and pattern props", () => {
  expect(() =>
    render(
      <Output>
        <SourceFile path="lib.rs">
          <FunctionDeclaration name="bad">
            <LetBinding />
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
            <LetBinding name="x" pattern="(a, b)">
              pair
            </LetBinding>
          </FunctionDeclaration>
        </SourceFile>
      </Output>,
    ),
  ).toThrow(/cannot specify both `name` and `pattern`/);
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
            <LetBinding name="val" refkey={aRef}>
              n
            </LetBinding>
            {aRef}
          </List>
        </IfExpression>
        <ElseIfClause condition="n < 0">
          <List>
            <LetBinding name="val" refkey={bRef}>
              -n
            </LetBinding>
            {bRef}
          </List>
        </ElseIfClause>
        <ElseClause>
          <List>
            <LetBinding name="val" refkey={cRef}>
              0
            </LetBinding>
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

it("supports nested ElseIfClause and ElseClause inside IfExpression and if-let", () => {
  const { Wrapper } = createRustTestWrapper();

  expect(
    <Wrapper>
      <FunctionDeclaration name="unwrap_or_zero" returnType="i32">
        <IfExpression condition="let Some(v) = maybe">
          v<ElseClause>0</ElseClause>
        </IfExpression>
      </FunctionDeclaration>
    </Wrapper>,
  ).toRenderTo(d`
    fn unwrap_or_zero() -> i32 {
        if let Some(v) = maybe {
            v
        } else {
            0
        }
    }
  `);
});

it("renders MatchExpression with inline arms, guards, and block-scoped multi-statement arms", () => {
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
          <LetBinding name="offset" refkey={offsetRef}>
            10
          </LetBinding>
          <MatchExpression expression="input">
            <MatchArm pattern="Some(n)" guard="n > 0">
              {code`n + ${offsetRef}`}
            </MatchArm>
            <MatchArm pattern="Some(n)">
              <List>
                <LetBinding name="scaled" refkey={scaledRef}>
                  n * -1
                </LetBinding>
                {code`${scaledRef} + ${offsetRef}`}
              </List>
            </MatchArm>
            <MatchArm pattern="None" block>
              0
            </MatchArm>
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
            },
            None => {
                0
            },
        }
    }
  `);
});

it("renders ForExpression, WhileExpression, LoopExpression, UnsafeBlock, and jump expressions", () => {
  const { Wrapper } = createRustTestWrapper({
    namePolicy: createRustNamePolicy(),
  });
  const valRef = refkey();

  expect(
    <Wrapper>
      <FunctionDeclaration name="control_flow" returnType="i32">
        <List>
          <ForExpression pattern="i" iterator="0..10" label="outer">
            <IfExpression condition="i == 2">
              <ContinueExpression label="'outer" />;
            </IfExpression>
          </ForExpression>
          <WhileExpression condition="let Some(v) = iter.next()">
            <UnsafeBlock>
              <List>
                <LetBinding name="rawVal" refkey={valRef}>
                  *v
                </LetBinding>
                {code`use_val(${valRef});`}
              </List>
            </UnsafeBlock>
          </WhileExpression>
          <LetBinding name="found">
            <LoopExpression label="'search">
              <BreakExpression label="search">42</BreakExpression>;
            </LoopExpression>
          </LetBinding>
          <BlockExpression label="blk">
            <BreakExpression label="blk" />;
          </BlockExpression>
          <ReturnExpression>found</ReturnExpression>
        </List>
      </FunctionDeclaration>
    </Wrapper>,
  ).toRenderTo(d`
    fn control_flow() -> i32 {
        'outer: for i in 0..10 {
            if i == 2 {
                continue 'outer;
            }
        }
        while let Some(v) = iter.next() {
            unsafe {
                let raw_val = *v;
                use_val(raw_val);
            }
        }
        let found = 'search: loop {
            break 'search 42;
        };
        'blk: {
            break 'blk;
        }
        return found
    }
  `);
});

it("renders empty blocks and bare return/break/continue cleanly", () => {
  const { Wrapper } = createRustTestWrapper();

  expect(
    <Wrapper>
      <FunctionDeclaration name="empty_blocks">
        <List>
          <BlockExpression />
          <UnsafeBlock />
          <LoopExpression>
            <List>
              <ContinueExpression />
              <BreakExpression />
            </List>
          </LoopExpression>
          <MatchExpression expression="x" />
          <ReturnExpression />
        </List>
      </FunctionDeclaration>
    </Wrapper>,
  ).toRenderTo(d`
    fn empty_blocks() {
        {}
        unsafe {}
        loop {
            continue
            break
        }
        match x {}
        return
    }
  `);
});

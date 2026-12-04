import { code, List, Output, Prose, refkey } from "@alloy-js/core";
import { expect, it } from "vitest";

import {
  Attribute,
  AttributeList,
  BlockComment,
  CrateDirectory,
  createRustNamePolicy,
  DeriveAttribute,
  DocComment,
  Field,
  FunctionDeclaration,
  InnerAttribute,
  InnerBlockDocComment,
  InnerDocComment,
  LineComment,
  MemberName,
  Name,
  OuterBlockDocComment,
  Reference,
  SourceFile,
  StructDeclaration,
} from "../src/index.js";
import { createRustTestWrapper } from "../testing/index.js";

it("renders line, inner, outer, and block doc comments without trailing whitespace", () => {
  const { Wrapper } = createRustTestWrapper();

  expect(
    <Wrapper>
      <LineComment>Line note</LineComment>
      <hbr />
      <DocComment>{"First line\n\nSecond paragraph"}</DocComment>
      <hbr />
      <InnerDocComment>{"Crate overview\nMore details"}</InnerDocComment>
      <hbr />
      <BlockComment>{"Block line 1\nBlock line 2"}</BlockComment>
      <hbr />
      <OuterBlockDocComment>Outer block doc</OuterBlockDocComment>
      <hbr />
      <InnerBlockDocComment>Inner block doc</InnerBlockDocComment>
    </Wrapper>,
  ).toRenderTo(`
    // Line note
    /// First line
    ///
    /// Second paragraph
    //! Crate overview
    //! More details
    /*
     * Block line 1
     * Block line 2
     */
    /**
     * Outer block doc
     */
    /*!
     * Inner block doc
     */
  `);

  // Standalone DocComment ending with "\n" must not leave trailing whitespace on the last line
  expect(
    <Wrapper>
      <DocComment>{"Trailing newline\n"}</DocComment>
    </Wrapper>,
  ).toRenderTo("/// Trailing newline\n///");
});

it("preserves JSX children, references, Prose wrapping, and Name/MemberName/refkeys inside declaration docs", () => {
  const userRef = refkey();
  const tRef = refkey();
  const argRef = refkey();

  expect(
    <Output namePolicy={createRustNamePolicy()}>
      <SourceFile path="lib.rs" printWidth={45}>
        <StructDeclaration
          name="user"
          pub
          refkey={userRef}
          typeParameters={[{ name: "T", refkey: tRef }]}
          doc={
            <>
              Docs for <Name /> holding {tRef}.
            </>
          }
        >
          <List comma hardline enderPunctuation>
            <Field
              name="value"
              type={tRef}
              pub
              doc={
                <>
                  Field <MemberName /> of type {tRef}.
                </>
              }
            />
          </List>
        </StructDeclaration>
        <hbr />
        <FunctionDeclaration
          name="inspect"
          parameters={[{ name: "input", type: userRef, refkey: argRef }]}
          doc={
            <>
              Inspects {argRef} on <Name />.
            </>
          }
        >
          {code`let _ = ${argRef};`}
        </FunctionDeclaration>
        <hbr />
        <DocComment>
          {code`See [`}
          <Reference refkey={userRef} />
          {code`]`}{" "}
          <Prose>
            for the primary user record returned by this service endpoint.
          </Prose>
        </DocComment>
        <DocComment>{""}</DocComment>
        <LineComment />
      </SourceFile>
    </Output>,
  ).toRenderTo(`
    /// Docs for User holding T.
    pub struct User<T> {
        /// Field value of type T.
        pub value: T,
    }
    /// Inspects input on inspect.
    fn inspect(input: User) {
        let _ = input;
    }
    /// See [User] for the primary user record
    /// returned by this service endpoint.
  `);
});

it("renders outer, inner, shorthand, key-value, refkey, and wrappable attributes with trailing commas", () => {
  const macroRef = refkey();
  const traitRef = refkey();

  expect(
    <Output>
      <CrateDirectory name="demo">
        <SourceFile path="macros.rs" pub>
          <StructDeclaration name="Serialize" pub refkey={traitRef} />
          <hbr />
          <StructDeclaration name="MyMacro" pub refkey={macroRef} />
        </SourceFile>
        <SourceFile path="lib.rs" printWidth={30}>
          <InnerAttribute name="allow" args="missing_docs" />
          <hbr />
          <InnerAttribute name="allow" args={[]} value={`"ignored"`} />
          <hbr />
          <AttributeList
            attributes={[
              "test",
              { name: "cfg", args: "test" },
              { name: "allow", args: [], value: `"ignored"` },
              { name: "path", value: `"custom.rs"` },
              <Attribute name="cfg" args={[code`feature = "serde"`]} />,
              <Attribute
                name={macroRef}
                args={["alpha_arg", "beta_arg", "gamma_arg"]}
              />,
            ]}
            endline
          />
          <DeriveAttribute
            traits={["Debug", "Clone", "PartialEq", "Eq", traitRef]}
          />
        </SourceFile>
      </CrateDirectory>
    </Output>,
  ).toRenderTo({
    "Cargo.toml": `
      [package]
      name = "demo"
      version = "0.1.0"
      edition = "2021"
    `,
    "src/macros.rs": `
      pub struct Serialize;
      pub struct MyMacro;
    `,
    "src/lib.rs": `
      pub mod macros;

      use crate::macros::{
          MyMacro,
          Serialize,
      };

      #![allow(missing_docs)]
      #![allow()]
      #[test]
      #[cfg(test)]
      #[allow()]
      #[path = "custom.rs"]
      #[cfg(feature = "serde")]
      #[MyMacro(
          alpha_arg,
          beta_arg,
          gamma_arg,
      )]
      #[derive(
          Debug,
          Clone,
          PartialEq,
          Eq,
          Serialize,
      )]
    `,
  });
});

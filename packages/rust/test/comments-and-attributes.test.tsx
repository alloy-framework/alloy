import { code, Output, Prose, refkey } from "@alloy-js/core";
import { expect, it } from "vitest";

import {
  Attribute,
  AttributeList,
  BlockComment,
  CrateDirectory,
  DeriveAttribute,
  DocComment,
  InnerAttribute,
  InnerBlockDocComment,
  InnerDocComment,
  LineComment,
  OuterBlockDocComment,
  Reference,
  SourceFile,
  StructDeclaration,
} from "../src/index.js";
import { createRustTestWrapper } from "../testing/index.js";

it("renders line, inner, outer, and block doc comments cleanly", () => {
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
});

it("preserves JSX children, references, and Prose wrapping in doc comments", () => {
  const userRef = refkey();

  expect(
    <Output>
      <SourceFile path="lib.rs" printWidth={45}>
        <StructDeclaration name="User" pub refkey={userRef} unit />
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
    pub struct User;
    /// See [User] for the primary user record
    /// returned by this service endpoint.
  `);
});

it("renders outer, inner, key-value, refkey, and wrappable derive attributes", () => {
  const macroRef = refkey();
  const traitRef = refkey();

  expect(
    <Output>
      <CrateDirectory name="demo">
        <SourceFile path="macros.rs" pub>
          <StructDeclaration name="Serialize" pub refkey={traitRef} unit />
          <hbr />
          <StructDeclaration name="MyMacro" pub refkey={macroRef} unit />
        </SourceFile>
        <SourceFile path="lib.rs" printWidth={36}>
          <InnerAttribute name="allow" args="missing_docs" />
          <hbr />
          <AttributeList
            attributes={[
              <Attribute name="cfg" args="test" />,
              <Attribute name="path" value={`"custom.rs"`} />,
              <Attribute name={macroRef} args={["alpha", "beta", "gamma"]} />,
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
    "macros.rs": `
      pub struct Serialize;
      pub struct MyMacro;
    `,
    "lib.rs": `
      pub mod macros;

      use crate::macros::{
          MyMacro,
          Serialize,
      };

      #![allow(missing_docs)]
      #[cfg(test)]
      #[path = "custom.rs"]
      #[MyMacro(alpha, beta, gamma)]
      #[derive(
          Debug,
          Clone,
          PartialEq,
          Eq,
          Serialize
      )]
    `,
  });
});

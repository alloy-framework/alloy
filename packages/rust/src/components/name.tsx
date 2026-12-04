import {
  createNamedContext,
  DeclarationContext,
  MemberDeclarationContext,
  useContext,
  type Children,
  type ComponentContext,
  type OutputSymbol,
} from "@alloy-js/core";

/**
 * Tracks the innermost active Rust declaration or member declaration symbol so
 * `<Name />` always resolves to the closest enclosing declaration even when
 * `<Declaration>` and `<MemberDeclaration>` are arbitrarily nested.
 *
 * @internal
 */
export const RustActiveDeclarationContext: ComponentContext<OutputSymbol> =
  createNamedContext("RustActiveDeclaration");

/**
 * Renders the name of the enclosing Rust declaration or member declaration.
 *
 * Reads the innermost active Rust declaration context, falling back to
 * {@link MemberDeclarationContext} and {@link DeclarationContext}.
 *
 * @example
 * ```tsx
 * <SourceFile path="lib.rs">
 *   <Declaration name="User" nameKind="struct" pub>
 *     struct <Name />;
 *   </Declaration>
 * </SourceFile>
 * ```
 */
export function Name(): Children {
  const symbol =
    useContext(RustActiveDeclarationContext) ??
    useContext(MemberDeclarationContext) ??
    useContext(DeclarationContext);

  if (!symbol) {
    throw new Error(
      "Name component must be rendered inside a Declaration or MemberDeclaration.",
    );
  }

  return <>{symbol.name}</>;
}

import {
  Declaration as CoreDeclaration,
  createContentSlot,
  createSymbol,
  For,
  onCleanup,
  Show,
  useBinder,
  type Children,
  type Namekey,
  type Refkey,
} from "@alloy-js/core";

import { useRustNamePolicy, type RustElements } from "../name-policy.js";
import { useRustScope } from "../scopes/contexts.js";
import { RustLexicalScope } from "../scopes/rust-lexical-scope.js";
import { RustModuleScope } from "../scopes/rust-module-scope.js";
import {
  createConstSymbol,
  createEnumSymbol,
  createFunctionSymbol,
  createParameterSymbol,
  createStructSymbol,
  createTraitSymbol,
  createTypeAliasSymbol,
  createTypeParameterSymbol,
  createVariableSymbol,
} from "../symbols/factories.js";
import {
  RustOutputSymbol,
  type RustSymbolKind,
} from "../symbols/rust-output-symbol.js";
import {
  applyVisibility,
  VisibilityPrefix,
  type RustVisibilityProps,
} from "./visibility.jsx";

/**
 * Shared base props for {@link Declaration}.
 */
export interface DeclarationPropsBase {
  /**
   * Optional documentation comment rendered above attributes and visibility.
   * Rendered inside the declaration context so `<Name />` resolves inside docs.
   */
  doc?: Children;

  /**
   * Optional outer attributes (e.g., `#[derive(Debug)]`) rendered below `doc`
   * and above the visibility modifier.
   */
  attributes?: Children[];

  /**
   * The declaration body rendered inside the declaration context.
   */
  children?: Children;
}

/**
 * Props for {@link Declaration} when providing a pre-created symbol.
 */
export interface DeclarationPropsWithSymbol extends DeclarationPropsBase {
  /**
   * The pre-created Rust symbol for this declaration.
   */
  symbol: RustOutputSymbol;
}

/**
 * Props for {@link Declaration} when creating a symbol inline.
 */
export interface DeclarationPropsWithInfo
  extends DeclarationPropsBase, RustVisibilityProps {
  /**
   * The base name (or namekey) of this declaration.
   */
  name: string | Namekey;

  /**
   * Refkey or array of refkeys used to reference this declaration.
   */
  refkey?: Refkey | Refkey[];

  /**
   * Rust element kind used for naming policy and namespace routing.
   */
  nameKind?: RustElements;

  /**
   * Arbitrary metadata attached to the created symbol.
   */
  metadata?: Record<string, unknown>;

  /**
   * For `nameKind="struct"`, whether the struct is a unit or tuple struct that
   * also introduces a value constructor in the `values` namespace.
   */
  hasValueConstructor?: boolean;
}

/**
 * Props for {@link Declaration}.
 */
export type DeclarationProps =
  | DeclarationPropsWithSymbol
  | DeclarationPropsWithInfo;

const TYPE_NAME_KINDS = new Set<RustElements>([
  "struct",
  "enum",
  "trait",
  "type-alias",
  "type-parameter",
  "module",
]);

function toRustSymbolKind(nameKind: RustElements): RustSymbolKind {
  switch (nameKind) {
    case "constant":
      return "const";
    case "enum-variant":
      return "variant";
    default:
      return nameKind;
  }
}

/**
 * Wraps a Rust declaration in Alloy's {@link @alloy-js/core#Declaration}
 * context, emits `doc`, `attributes`, and reactive visibility in canonical
 * Rust order (`doc` -> `attributes` -> `pub` -> body), and enables `<Name />`
 * inside its children (including inside `doc`).
 *
 * Accepts either a pre-created `symbol` or declaration metadata (`name`,
 * `nameKind`, `pub`, `refkey`).
 *
 * @example
 * ```tsx
 * <SourceFile path="lib.rs">
 *   <Declaration
 *     name="Config"
 *     nameKind="struct"
 *     pub
 *     attributes={[code`#[derive(Debug)]`]}
 *   >
 *     struct <Name />;
 *   </Declaration>
 * </SourceFile>
 * ```
 */
export function Declaration(props: DeclarationProps): Children {
  let sym: RustOutputSymbol;

  if ("symbol" in props) {
    sym = props.symbol;
  } else {
    const scope = useRustScope();
    const rustNameKind: RustElements = props.nameKind ?? "variable";
    const factoryOpts = {
      refkeys: props.refkey,
      metadata: props.metadata,
    };

    switch (rustNameKind) {
      case "struct":
        sym = createStructSymbol(props.name, {
          ...factoryOpts,
          hasValueConstructor: props.hasValueConstructor,
        });
        break;
      case "enum":
        sym = createEnumSymbol(props.name, factoryOpts);
        break;
      case "trait":
        sym = createTraitSymbol(props.name, factoryOpts);
        break;
      case "type-alias":
        sym = createTypeAliasSymbol(props.name, factoryOpts);
        break;
      case "function":
        sym = createFunctionSymbol(props.name, factoryOpts);
        break;
      case "constant":
        sym = createConstSymbol(props.name, factoryOpts);
        break;
      case "parameter":
        sym = createParameterSymbol(props.name, factoryOpts);
        break;
      case "type-parameter":
        sym = createTypeParameterSymbol(props.name, factoryOpts);
        break;
      default: {
        if (rustNameKind === "variable" && scope instanceof RustLexicalScope) {
          sym = createVariableSymbol(props.name, factoryOpts);
        } else {
          let targetSpace;
          if (
            scope instanceof RustModuleScope ||
            scope instanceof RustLexicalScope
          ) {
            targetSpace = TYPE_NAME_KINDS.has(rustNameKind)
              ? scope.types
              : scope.values;
          } else {
            throw new Error(
              "Rust Declaration can only create symbols in crate, module, or lexical scopes. Use MemberDeclaration for member scopes.",
            );
          }

          const binder = scope.binder ?? useBinder();
          sym = createSymbol(RustOutputSymbol, props.name, targetSpace, {
            binder,
            refkeys: props.refkey,
            namePolicy: useRustNamePolicy().for(rustNameKind),
            symbolKind: toRustSymbolKind(rustNameKind),
            metadata: props.metadata,
          });
        }
        break;
      }
    }

    applyVisibility(sym, () => props.pub);
    onCleanup(() => sym.delete());
  }

  const DocSlot = createContentSlot();

  return (
    <CoreDeclaration symbol={sym}>
      <DocSlot>{props.doc}</DocSlot>
      <DocSlot.WhenHasContent>
        <hbr />
      </DocSlot.WhenHasContent>
      <Show when={Boolean(props.attributes && props.attributes.length > 0)}>
        <For each={props.attributes!} hardline>
          {(attr) => attr}
        </For>
        <hbr />
      </Show>
      <VisibilityPrefix symbol={sym} />
      {props.children}
    </CoreDeclaration>
  );
}

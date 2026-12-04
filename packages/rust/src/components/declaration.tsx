import {
  Declaration as CoreDeclaration,
  createSymbol,
  onCleanup,
  useBinder,
  type Children,
  type Namekey,
  type Refkey,
} from "@alloy-js/core";

import { useRustNamePolicy, type RustElements } from "../name-policy.js";
import { useRustScope } from "../scopes/contexts.js";
import { RustCrateScope } from "../scopes/rust-crate-scope.js";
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
import { RustActiveDeclarationContext } from "./name.jsx";
import {
  applyVisibility,
  VisibilityPrefix,
  type RustVisibilityProps,
} from "./visibility.jsx";

/**
 * Props for {@link Declaration} when providing a pre-created symbol.
 */
export interface DeclarationPropsWithSymbol {
  /**
   * The pre-created Rust symbol for this declaration.
   */
  symbol: RustOutputSymbol;

  /**
   * The declaration body rendered inside the declaration context.
   */
  children?: Children;
}

/**
 * Props for {@link Declaration} when creating a symbol inline.
 */
export interface DeclarationPropsWithInfo extends RustVisibilityProps {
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
   * The declaration body rendered inside the declaration context.
   */
  children?: Children;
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
 * context, emits its reactive visibility prefix from the symbol, and enables
 * `<Name />` inside its children.
 *
 * Accepts either a pre-created `symbol` or declaration metadata (`name`,
 * `nameKind`, `pub`, `refkey`).
 *
 * @example
 * ```tsx
 * <SourceFile path="lib.rs">
 *   <Declaration name="Config" nameKind="struct" pub>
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
      pub: props.pub,
    };

    switch (rustNameKind) {
      case "struct":
        sym = createStructSymbol(props.name, factoryOpts);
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
        sym = createParameterSymbol(props.name, {
          refkeys: props.refkey,
          metadata: props.metadata,
        });
        break;
      case "type-parameter":
        sym = createTypeParameterSymbol(props.name, {
          refkeys: props.refkey,
          metadata: props.metadata,
        });
        break;
      default: {
        if (rustNameKind === "variable" && scope instanceof RustLexicalScope) {
          sym = createVariableSymbol(props.name, {
            refkeys: props.refkey,
            metadata: props.metadata,
          });
        } else {
          let targetSpace;
          if (
            scope instanceof RustCrateScope ||
            scope instanceof RustModuleScope
          ) {
            targetSpace = TYPE_NAME_KINDS.has(rustNameKind)
              ? scope.types
              : scope.values;
          } else if (scope instanceof RustLexicalScope) {
            targetSpace = scope.localVariables;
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
          applyVisibility(sym, props.pub);
        }
        break;
      }
    }

    onCleanup(() => sym.delete());
  }

  return (
    <CoreDeclaration symbol={sym}>
      <RustActiveDeclarationContext.Provider value={sym}>
        <VisibilityPrefix symbol={sym} />
        {props.children}
      </RustActiveDeclarationContext.Provider>
    </CoreDeclaration>
  );
}

import {
  MemberDeclaration as CoreMemberDeclaration,
  createSymbol,
  onCleanup,
  useBinder,
  useMemberContext,
  type Children,
  type Namekey,
  type Refkey,
} from "@alloy-js/core";

import { useRustNamePolicy, type RustElements } from "../name-policy.js";
import { useRustScopeIfPresent } from "../scopes/contexts.js";
import { FunctionSymbol } from "../symbols/function-symbol.js";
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
 * Props for {@link MemberDeclaration} when providing a pre-created member symbol.
 */
export interface MemberDeclarationPropsWithSymbol {
  /**
   * The pre-created Rust member symbol.
   */
  symbol: RustOutputSymbol;

  /**
   * The member body rendered inside the member declaration context.
   */
  children?: Children;
}

/**
 * Props for {@link MemberDeclaration} when creating a member symbol inline.
 */
export interface MemberDeclarationPropsWithInfo extends RustVisibilityProps {
  /**
   * The base name (or namekey) of this member.
   */
  name: string | Namekey;

  /**
   * Refkey or array of refkeys used to reference this member.
   */
  refkey?: Refkey | Refkey[];

  /**
   * Rust element kind used for naming policy and symbol kind classification.
   * Defaults to `"field"`.
   */
  nameKind?: RustElements;

  /**
   * Arbitrary metadata attached to the created member symbol.
   */
  metadata?: Record<string, unknown>;

  /**
   * The member body rendered inside the member declaration context.
   */
  children?: Children;
}

/**
 * Props for {@link MemberDeclaration}.
 */
export type MemberDeclarationProps =
  | MemberDeclarationPropsWithSymbol
  | MemberDeclarationPropsWithInfo;

function toMemberSymbolKind(nameKind: RustElements): RustSymbolKind {
  switch (nameKind) {
    case "constant":
      return "const";
    case "enum-variant":
      return "variant";
    case "type-alias":
      return "associated-type";
    default:
      return nameKind;
  }
}

/**
 * Declares a Rust member symbol (field, variant, method, or associated item)
 * inside a {@link MemberScope}, emits its reactive visibility prefix from the
 * symbol, and enables `<Name />` inside its children.
 *
 * @example
 * ```tsx
 * <MemberScope ownerSymbol={structSym}>
 *   <MemberDeclaration name="id" nameKind="field" pub>
 *     <Name />: u64,
 *   </MemberDeclaration>
 * </MemberScope>
 * ```
 */
export function MemberDeclaration(props: MemberDeclarationProps): Children {
  let sym: RustOutputSymbol;

  if ("symbol" in props) {
    sym = props.symbol;
  } else {
    const memberCtx = useMemberContext();
    const scope = useRustScopeIfPresent();
    const owner = memberCtx?.ownerSymbol ?? scope?.ownerSymbol;
    if (!(owner instanceof RustOutputSymbol)) {
      throw new Error(
        "Rust MemberDeclaration must be rendered inside a MemberScope with a RustOutputSymbol owner.",
      );
    }

    const rustNameKind: RustElements = props.nameKind ?? "field";
    const binder = owner.binder ?? scope?.binder ?? useBinder();
    const commonOpts = {
      binder,
      refkeys: props.refkey,
      namePolicy: useRustNamePolicy().for(rustNameKind),
      symbolKind: toMemberSymbolKind(rustNameKind),
      metadata: props.metadata,
    };

    if (rustNameKind === "method") {
      sym = createSymbol(FunctionSymbol, props.name, owner.members, commonOpts);
    } else if (rustNameKind === "field") {
      sym = createSymbol(
        RustOutputSymbol,
        props.name,
        owner.fields,
        commonOpts,
      );
    } else if (rustNameKind === "type-alias") {
      sym = createSymbol(
        RustOutputSymbol,
        props.name,
        owner.associatedTypes,
        commonOpts,
      );
    } else {
      sym = createSymbol(RustOutputSymbol, props.name, owner.members, {
        ...commonOpts,
        isConst: rustNameKind === "constant",
      });
    }
    applyVisibility(sym, props.pub);
    onCleanup(() => sym.delete());
  }

  return (
    <CoreMemberDeclaration symbol={sym}>
      <RustActiveDeclarationContext.Provider value={sym}>
        <VisibilityPrefix symbol={sym} />
        {props.children}
      </RustActiveDeclarationContext.Provider>
    </CoreMemberDeclaration>
  );
}

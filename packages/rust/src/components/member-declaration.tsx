import {
  MemberDeclaration as CoreMemberDeclaration,
  createContentSlot,
  createSymbol,
  For,
  onCleanup,
  Show,
  useBinder,
  useMemberContext,
  type Children,
  type Namekey,
  type Refkey,
} from "@alloy-js/core";

import { useRustNamePolicy, type RustElements } from "../name-policy.js";
import { useRustScopeIfPresent } from "../scopes/contexts.js";
import { RustTraitImplScope } from "../scopes/rust-trait-impl-scope.js";
import { FunctionSymbol } from "../symbols/function-symbol.js";
import { NamedTypeSymbol } from "../symbols/named-type-symbol.js";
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
 * Shared base props for {@link MemberDeclaration}.
 */
export interface MemberDeclarationPropsBase {
  /**
   * Optional documentation comment rendered above attributes and visibility.
   * Rendered inside the member declaration context so `<MemberName />` resolves
   * inside docs.
   */
  doc?: Children;

  /**
   * Optional outer attributes (e.g., `#[serde(rename = "id")]`) rendered below
   * `doc` and above the visibility modifier.
   */
  attributes?: Children[];

  /**
   * The member body rendered inside the member declaration context.
   */
  children?: Children;
}

/**
 * Props for {@link MemberDeclaration} when providing a pre-created member symbol.
 */
export interface MemberDeclarationPropsWithSymbol extends MemberDeclarationPropsBase {
  /**
   * The pre-created Rust member symbol.
   */
  symbol: RustOutputSymbol;
}

/**
 * Props for {@link MemberDeclaration} when creating a member symbol inline.
 */
export interface MemberDeclarationPropsWithInfo
  extends MemberDeclarationPropsBase, RustVisibilityProps {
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
 * inside a {@link MemberScope} (or {@link RustTraitImplScope}), emits `doc`,
 * `attributes`, and reactive visibility in canonical Rust order, and enables
 * `<MemberName />` inside its children (including inside `doc`).
 *
 * @example
 * ```tsx
 * <MemberScope ownerSymbol={structSym}>
 *   <MemberDeclaration name="id" nameKind="field" pub>
 *     <MemberName />: u64,
 *   </MemberDeclaration>
 * </MemberScope>
 * ```
 */
export function MemberDeclaration(props: MemberDeclarationProps): Children {
  let sym: RustOutputSymbol;

  if ("symbol" in props) {
    sym = props.symbol;
  } else {
    const scope = useRustScopeIfPresent();
    const rustNameKind: RustElements = props.nameKind ?? "field";

    if (scope instanceof RustTraitImplScope) {
      const binder = scope.binder ?? useBinder();
      const commonOpts = {
        binder,
        refkeys: props.refkey,
        namePolicy: useRustNamePolicy().for(rustNameKind),
        symbolKind: toMemberSymbolKind(rustNameKind),
        metadata: props.metadata,
      };
      if (rustNameKind === "method") {
        sym = createSymbol(
          FunctionSymbol,
          props.name,
          scope.values,
          commonOpts,
        );
      } else if (rustNameKind === "type-alias") {
        sym = createSymbol(
          RustOutputSymbol,
          props.name,
          scope.types,
          commonOpts,
        );
      } else {
        sym = createSymbol(RustOutputSymbol, props.name, scope.values, {
          ...commonOpts,
          isConst: rustNameKind === "constant",
        });
      }
    } else {
      const memberCtx = useMemberContext();
      const owner = memberCtx?.ownerSymbol ?? scope?.ownerSymbol;
      if (!(owner instanceof NamedTypeSymbol)) {
        throw new Error(
          "Rust MemberDeclaration must be rendered inside a MemberScope with a NamedTypeSymbol owner.",
        );
      }

      const binder = owner.binder ?? scope?.binder ?? useBinder();
      const commonOpts = {
        binder,
        refkeys: props.refkey,
        namePolicy: useRustNamePolicy().for(rustNameKind),
        symbolKind: toMemberSymbolKind(rustNameKind),
        metadata: props.metadata,
      };

      if (rustNameKind === "method") {
        sym = createSymbol(
          FunctionSymbol,
          props.name,
          owner.members,
          commonOpts,
        );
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
    }

    applyVisibility(sym, () => props.pub);
    onCleanup(() => sym.delete());
  }

  const DocSlot = createContentSlot();

  return (
    <CoreMemberDeclaration symbol={sym}>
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
    </CoreMemberDeclaration>
  );
}

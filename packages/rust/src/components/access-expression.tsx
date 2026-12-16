import {
  computed,
  createAccessExpression,
  effect,
  emitSymbol,
  For,
  Indent,
  Show,
  type BasePartProps,
  type Children,
  type OutputSymbol,
  type Refkeyable,
} from "@alloy-js/core";

import { useRustFormatOptions } from "../context/format-options.js";
import { useRustScope } from "../scopes/contexts.js";
import { RustTraitImplScope } from "../scopes/rust-trait-impl-scope.js";
import { NamedTypeSymbol } from "../symbols/named-type-symbol.js";
import {
  refSymbol,
  useImportRustSymbol,
  useRegisterExternalMemberDependency,
  validateMemberVisibility,
} from "../symbols/reference.jsx";
import { RustOutputSymbol } from "../symbols/rust-output-symbol.js";

/**
 * Props for {@link AccessExpression}.
 */
export interface AccessExpressionProps {
  /**
   * Access chain steps rendered via {@link AccessExpression.Part} (or nested
   * {@link AccessExpression} components, which are flattened automatically).
   */
  children?: Children;
}

/**
 * Props for {@link AccessExpression.Part}.
 */
export interface AccessExpressionPartProps extends BasePartProps {
  /**
   * Identifier or tuple index for this part (e.g., `"client"` as the base,
   * `"name"` for `.name`, or `0` for `.0`).
   */
  id?: string | number;

  /**
   * Refkey referencing a symbol. For the first part, resolves the full Rust
   * reference (including `use` imports). For subsequent parts, renders the
   * bare member identifier and — when referencing a trait method — imports the
   * owning trait via `use`.
   */
  refkey?: Refkeyable;

  /**
   * Symbol whose name becomes this part's identifier. For trait methods on
   * non-first parts, imports the owning trait via `use`.
   */
  symbol?: OutputSymbol;

  /**
   * Indexing expression rendered as `[index]`.
   */
  index?: Children;

  /**
   * Call arguments rendered as `(...)`. Pass `true` for a zero-argument call
   * `()`, or an array of argument expressions. May be used standalone or
   * combined with `id` / `refkey` / `symbol`.
   */
  args?: boolean | readonly Children[];

  /**
   * Optional turbofish generic arguments (`::<T, U>`).
   */
  typeArgs?: readonly Children[];

  /**
   * When `true`, appends `.await` (breaking onto its own indented line when a
   * call chain wraps).
   */
  await?: boolean;

  /**
   * When `true`, appends `?` (after `.await` when both `await` and `try` are
   * set).
   */
  try?: boolean;

  /**
   * Arbitrary expression content for this part.
   */
  children?: Children;
}

interface RustAccessPartDescriptor {
  isFirst: boolean;
  id: Children | undefined;
  hasId: boolean;
  baseSymbol: RustOutputSymbol | undefined;
  memberSymbol: RustOutputSymbol | undefined;
  index: Children | undefined;
  hasIndex: boolean;
  args: readonly Children[] | undefined;
  hasArgs: boolean;
  typeArgs: readonly Children[];
  await: boolean;
  try: boolean;
  isStandaloneTry: boolean;
  isCallPart: boolean;
  importSymbol: RustOutputSymbol | undefined;
  [key: string]: unknown;
}

const EXCLUSIVE_TARGET_PROPS: readonly (keyof AccessExpressionPartProps)[] = [
  "children",
  "id",
  "refkey",
  "symbol",
  "index",
];

function getOwningTraitSymbol(
  symbol: OutputSymbol | undefined,
): NamedTypeSymbol | undefined {
  if (!(symbol instanceof RustOutputSymbol)) {
    return undefined;
  }

  if (
    symbol.ownerSymbol instanceof NamedTypeSymbol &&
    symbol.ownerSymbol.typeKind === "trait"
  ) {
    return symbol.ownerSymbol;
  }

  if (
    symbol.scope instanceof RustTraitImplScope &&
    symbol.scope.traitSymbol instanceof NamedTypeSymbol
  ) {
    return symbol.scope.traitSymbol;
  }

  return undefined;
}

interface MemberPartEffectProps {
  importSymbol: RustOutputSymbol | undefined;
  memberSymbol: RustOutputSymbol | undefined;
}

function MemberPartEffect(props: MemberPartEffectProps): Children {
  const currentScope = useRustScope();
  useImportRustSymbol(() => props.importSymbol);
  useRegisterExternalMemberDependency(() => props.memberSymbol);

  if (props.memberSymbol) {
    validateMemberVisibility(
      props.memberSymbol,
      props.memberSymbol.ownerSymbol,
      currentScope,
    );
  }

  effect(() => {
    const member = props.memberSymbol;
    if (member) {
      validateMemberVisibility(member, member.ownerSymbol, currentScope);
    }
  });

  return <></>;
}

interface ResolvedBaseSymbolProps {
  symbol: RustOutputSymbol;
}

function ResolvedBaseSymbol(props: ResolvedBaseSymbolProps): Children {
  const result = refSymbol(() => props.symbol);
  const symbolRef = computed(() => result()[1]);
  emitSymbol(symbolRef);
  return <>{result()[0]}</>;
}

interface TurbofishArgsProps {
  typeArgs: readonly Children[];
}

function TurbofishArgs(props: TurbofishArgsProps): Children {
  return (
    <Show when={props.typeArgs.length > 0}>
      <group>
        ::{"<"}
        <Indent softline trailingBreak>
          <For each={props.typeArgs} comma line ender={<ifBreak>,</ifBreak>}>
            {(typeArg) => typeArg}
          </For>
        </Indent>
        {">"}
      </group>
    </Show>
  );
}

interface CallArgsProps {
  args: readonly Children[];
}

function CallArgs(props: CallArgsProps): Children {
  const formatOptions = useRustFormatOptions();
  const args = computed(() => props.args);
  return (
    <>
      (<Show when={args.value.length === 1}>{args.value[0]}</Show>
      <Show when={args.value.length > 1}>
        <group maxWidth={formatOptions.fnCallWidth}>
          <Indent softline trailingBreak>
            <For each={args.value} comma line ender={<ifBreak>,</ifBreak>}>
              {(arg) => arg}
            </For>
          </Indent>
        </group>
      </Show>
      )
    </>
  );
}

const { Expression, Part, registerOuterComponent } = createAccessExpression<
  AccessExpressionPartProps,
  RustAccessPartDescriptor
>({
  createDescriptor(partProps, sym, first) {
    const foundTargets = EXCLUSIVE_TARGET_PROPS.filter(
      (key) => partProps[key] !== undefined,
    );
    if (foundTargets.length > 1) {
      throw new Error(
        `Only one of ${foundTargets.join(", ")} can be used for an AccessExpression.Part at a time.`,
      );
    }

    const hasIndex = partProps.index !== undefined;
    const hasArgs = partProps.args !== undefined && partProps.args !== false;
    const normalizedArgs: readonly Children[] | undefined = hasArgs
      ? partProps.args === true
        ? []
        : (partProps.args as readonly Children[])
      : undefined;
    const typeArgs = partProps.typeArgs ?? [];
    const isAwait = Boolean(partProps.await);
    const isTry = Boolean(partProps.try);

    let id: Children | undefined;
    let hasId = false;

    if (partProps.children !== undefined) {
      id = partProps.children;
      hasId = true;
    } else if (first && partProps.refkey !== undefined) {
      id = partProps.refkey;
      hasId = true;
    } else if (partProps.id !== undefined) {
      id = partProps.id;
      hasId = true;
    } else if (
      partProps.refkey !== undefined ||
      partProps.symbol !== undefined
    ) {
      id = sym ? sym.name : "<unresolved symbol>";
      hasId = true;
    }

    const isStandaloneTry =
      !hasId && !hasIndex && !hasArgs && !isAwait && isTry;
    const isCallPart = !first && (hasArgs || isStandaloneTry);

    // For a first part supplied via a RustOutputSymbol, resolve it through
    // `refSymbol()` so cross-module `use` imports, local conflict aliases
    // (e.g., `load_2`), and prelude shadowing are applied to the rendered name.
    const baseSymbol =
      first &&
      partProps.symbol instanceof RustOutputSymbol &&
      partProps.children === undefined &&
      partProps.refkey === undefined &&
      partProps.id === undefined
        ? partProps.symbol
        : undefined;

    // For non-first parts referencing a trait method, import the owning trait
    // (never the method itself). For non-first member symbols (e.g., struct
    // fields, inherent methods, or trait methods), track the symbol for
    // visibility validation and external Cargo feature registration.
    const importSymbol = first ? undefined : getOwningTraitSymbol(sym);
    const memberSymbol =
      !first && sym instanceof RustOutputSymbol && sym.isMemberSymbol
        ? sym
        : undefined;

    return {
      isFirst: first,
      id,
      hasId,
      baseSymbol,
      memberSymbol,
      index: partProps.index,
      hasIndex,
      args: normalizedArgs,
      hasArgs,
      typeArgs,
      await: isAwait,
      try: isTry,
      isStandaloneTry,
      isCallPart,
      importSymbol,
    };
  },

  getBase(part) {
    return (
      <>
        <Show when={part.hasId}>
          <Show when={part.baseSymbol !== undefined}>
            <ResolvedBaseSymbol symbol={part.baseSymbol!} />
          </Show>
          <Show when={part.baseSymbol === undefined}>{part.id}</Show>
          <TurbofishArgs typeArgs={part.typeArgs} />
        </Show>
        <Show when={part.hasIndex}>[{part.index}]</Show>
        <Show when={part.hasArgs}>
          <CallArgs args={part.args!} />
        </Show>
        <Show when={part.await}>
          <group>
            <indent>
              <sbr />
              .await{part.try && "?"}
            </indent>
          </group>
        </Show>
        {!part.await && part.try && "?"}
      </>
    );
  },

  formatPart(part, prevPart, inCallChain) {
    // Standalone `?` always stays attached to the preceding expression.
    if (part.isStandaloneTry) {
      return "?";
    }

    // Standalone `.await` or `.await?`
    if (!part.hasId && !part.hasIndex && !part.hasArgs && part.await) {
      if (inCallChain) {
        return (
          <>
            {!prevPart.isCallPart && <sbr />}
            .await{part.try && "?"}
          </>
        );
      }

      return (
        <group>
          <indent>
            <sbr />
            .await{part.try && "?"}
          </indent>
        </group>
      );
    }

    // Standalone call arguments `(...)` (with optional `.await` / `?`)
    if (!part.hasId && !part.hasIndex && part.hasArgs) {
      return (
        <>
          <TurbofishArgs typeArgs={part.typeArgs} />
          <CallArgs args={part.args!} />
          <Show when={part.await}>
            <Show when={inCallChain}>
              <sbr />
              .await{part.try && "?"}
            </Show>
            <Show when={!inCallChain}>
              <group>
                <indent>
                  <sbr />
                  .await{part.try && "?"}
                </indent>
              </group>
            </Show>
          </Show>
          {!part.await && part.try && "?"}
        </>
      );
    }

    // Indexing `[index]` (with optional call / `.await` / `?`)
    if (part.hasIndex) {
      return (
        <>
          <group>
            [
            <Indent softline trailingBreak>
              {part.index}
            </Indent>
            ]
          </group>
          <Show when={part.hasArgs}>
            <CallArgs args={part.args!} />
          </Show>
          <Show when={part.await}>
            <Show when={inCallChain}>
              <sbr />
              .await{part.try && "?"}
            </Show>
            <Show when={!inCallChain}>
              <group>
                <indent>
                  <sbr />
                  .await{part.try && "?"}
                </indent>
              </group>
            </Show>
          </Show>
          {!part.await && part.try && "?"}
        </>
      );
    }

    // Member / field / tuple index / method call part (`.name::<T>(args)`)
    const memberCore = (
      <>
        <MemberPartEffect
          importSymbol={part.importSymbol}
          memberSymbol={part.memberSymbol}
        />
        .{part.id}
        <TurbofishArgs typeArgs={part.typeArgs} />
        <Show when={part.hasArgs}>
          <CallArgs args={part.args!} />
        </Show>
      </>
    );

    if (inCallChain) {
      const needsLeadingBreak =
        (prevPart.isCallPart && part.isCallPart) ||
        (prevPart.await && !prevPart.isCallPart);
      return (
        <>
          {needsLeadingBreak && <sbr />}
          {memberCore}
          <Show when={part.await}>
            <sbr />
            .await
          </Show>
          {part.try && "?"}
        </>
      );
    }

    return (
      <group>
        <indent>
          <sbr />
          {memberCore}
          <Show when={part.await}>
            <sbr />
            .await
          </Show>
          {part.try && "?"}
        </indent>
      </group>
    );
  },

  isCallPart(part) {
    return part.isCallPart;
  },

  canUseCallChains(parts) {
    let realCallCount = 0;
    for (const part of parts) {
      if (part.hasArgs && !part.isFirst) {
        realCallCount++;
      }
    }
    return realCallCount > 1;
  },
});

/**
 * Renders a Rust member, field, tuple-index, slice-index, method-call,
 * `.await`, and `?` access chain built on Alloy's
 * {@link createAccessExpression}.
 *
 * Automatically flattens nested `AccessExpression` instances, wraps call
 * chains onto indented lines matching `rustfmt` (including breaking `.await` /
 * `.await?` onto its own indented line), and imports the owning trait via
 * `use` whenever a chain part references a trait method by `refkey` or
 * `symbol`.
 *
 * @example
 * ```tsx
 * <AccessExpression>
 *   <AccessExpression.Part id="client" />
 *   <AccessExpression.Part id="get" args={['"/users"']} />
 *   <AccessExpression.Part id="send" args await try />
 *   <AccessExpression.Part id="json" typeArgs={["Vec<User>"]} args await try />
 * </AccessExpression>
 * ```
 */
export function AccessExpression(props: AccessExpressionProps): Children {
  return Expression(props as { children: Children });
}

AccessExpression.Part = Part;
registerOuterComponent(AccessExpression);

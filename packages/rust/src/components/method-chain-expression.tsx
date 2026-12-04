import {
  createAccessExpression,
  For,
  Indent,
  Show,
  type BasePartProps,
  type Children,
  type OutputSymbol,
  type Refkey,
} from "@alloy-js/core";

/**
 * Props for {@link MethodChainExpression}.
 */
export interface MethodChainExpressionProps {
  /**
   * Base receiver expression at the start of the method chain.
   */
  receiver: Children;

  /**
   * Chain steps rendered via {@link MethodChainCall}
   * (`MethodChainExpression.Call`).
   */
  children?: Children;
}

/**
 * Props for {@link MethodChainCall} (`MethodChainExpression.Call`).
 */
export interface MethodChainCallProps {
  /**
   * Method name for this chain step (required unless `refkey` or `symbol` is
   * provided).
   */
  name?: string;

  /**
   * Optional refkey referencing a method symbol whose name is used for this
   * chain step.
   */
  refkey?: Refkey;

  /**
   * Optional method symbol whose name is used for this chain step.
   */
  symbol?: OutputSymbol;

  /**
   * Positional arguments passed to the method call.
   */
  args?: readonly Children[];

  /**
   * Optional turbofish generic arguments (`::<T, U>`).
   */
  typeArgs?: readonly Children[];

  /**
   * When `true`, appends `.await` after the method call.
   */
  await?: boolean;

  /**
   * When `true`, appends `?` after the method call (or after `.await` when
   * both `await` and `try` are `true`).
   */
  try?: boolean;
}

interface MethodChainPartProps extends BasePartProps {
  receiver?: Children;
  name?: string;
  args?: readonly Children[];
  typeArgs?: readonly Children[];
  await?: boolean;
  try?: boolean;
}

interface MethodChainPartDescriptor {
  receiver?: Children;
  name?: string;
  args: readonly Children[];
  typeArgs: readonly Children[];
  await: boolean;
  try: boolean;
  call: boolean;
  [key: string]: unknown;
}

const { Expression, Part, registerOuterComponent } = createAccessExpression<
  MethodChainPartProps,
  MethodChainPartDescriptor
>({
  createDescriptor(partProps, symbol, first) {
    if (first) {
      if (partProps.receiver === undefined) {
        throw new Error(
          "MethodChainExpression requires a receiver before method calls.",
        );
      }

      return {
        receiver: partProps.receiver,
        args: [],
        typeArgs: [],
        await: false,
        try: false,
        call: false,
      };
    }

    if (
      partProps.name === undefined &&
      partProps.refkey === undefined &&
      partProps.symbol === undefined
    ) {
      throw new Error(
        "MethodChainExpression.Call requires a `name`, `refkey`, or `symbol` prop.",
      );
    }

    const resolvedName =
      partProps.name ?? symbol?.name ?? "<unresolved symbol>";

    return {
      name: resolvedName,
      args: partProps.args ?? [],
      typeArgs: partProps.typeArgs ?? [],
      await: Boolean(partProps.await),
      try: Boolean(partProps.try),
      call: true,
    };
  },

  getBase(part) {
    return part.receiver ?? "";
  },

  formatPart(part, prevPart, inCallChain) {
    const content = (
      <>
        .{part.name}
        <Show when={part.typeArgs.length > 0}>
          <group>
            ::{"<"}
            <Indent softline trailingBreak>
              <For each={part.typeArgs} comma line ender={<ifBreak>,</ifBreak>}>
                {(typeArg) => typeArg}
              </For>
            </Indent>
            {">"}
          </group>
        </Show>
        <group>
          (
          <Show when={part.args.length > 0}>
            <Indent softline trailingBreak>
              <For each={part.args} comma line ender={<ifBreak>,</ifBreak>}>
                {(arg) => arg}
              </For>
            </Indent>
          </Show>
          )
        </group>
        {part.await && ".await"}
        {part.try && "?"}
      </>
    );

    if (inCallChain) {
      return (
        <>
          {prevPart.call && <sbr />}
          {content}
        </>
      );
    }

    return (
      <group>
        <indent>
          <sbr />
          {content}
        </indent>
      </group>
    );
  },

  isCallPart(part) {
    return part.call;
  },
});

/**
 * Renders a Rust method call chain (e.g., `client.get(url).send().await?`)
 * built on Alloy's {@link createAccessExpression}, automatically wrapping
 * chained calls onto indented lines when `printWidth` is narrow.
 *
 * @example
 * ```tsx
 * <MethodChainExpression receiver="client">
 *   <MethodChainExpression.Call name="get" args={['"/users"']} />
 *   <MethodChainExpression.Call name="send" await try />
 *   <MethodChainExpression.Call name="json" typeArgs={["Vec<User>"]} await try />
 * </MethodChainExpression>
 * ```
 */
export function MethodChainExpression(
  props: MethodChainExpressionProps,
): Children {
  return (
    <Expression>
      <Part receiver={props.receiver} />
      {props.children}
    </Expression>
  );
}

/**
 * A single method call step inside a {@link MethodChainExpression}. Also
 * accessible as `MethodChainExpression.Call`.
 *
 * @example
 * ```tsx
 * <MethodChainCall name="header" args={['"Accept"', '"application/json"']} />
 * ```
 */
export const MethodChainCall = Part as (
  props: MethodChainCallProps,
) => Children;

MethodChainExpression.Call = MethodChainCall;
registerOuterComponent(MethodChainExpression);

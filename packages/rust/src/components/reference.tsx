import {
  computed,
  createNamedContext,
  emitSymbol,
  isRefkey,
  memo,
  REFKEYABLE,
  useContext,
  type Children,
  type ComponentContext,
  type Ref,
  type Refkey,
  type RefkeyableObject,
} from "@alloy-js/core";

import { ref } from "../symbols/reference.jsx";
import type { RustOutputSymbol } from "../symbols/rust-output-symbol.js";

/**
 * Internal context used by inferred {@link ImplBlock} headers and bodies to
 * transparently remap refkeys of the target type's generic parameters to the
 * `impl` block's own scoped generic parameter symbols.
 *
 * @internal
 */
export const InferredGenericRefkeyContext: ComponentContext<
  Ref<ReadonlyMap<Refkey, RustOutputSymbol>>
> = createNamedContext("RustInferredGenericRefkey");

/**
 * Props for {@link Reference}.
 */
export interface ReferenceProps {
  /**
   * The refkey or refkeyable object identifying the target Rust symbol.
   */
  refkey: Refkey | RefkeyableObject;
}

/**
 * Resolves a Rust refkey and renders the appropriate identifier or member
 * path, automatically registering any required `use` statement on the
 * enclosing module scope.
 *
 * Passed as the `reference` handler to `<SourceFile>` so embedded refkeys
 * resolve automatically.
 *
 * @example
 * ```tsx
 * <SourceFile path="main.rs">
 *   let item: <Reference refkey={userRef} />;
 * </SourceFile>
 * ```
 */
export function Reference(props: ReferenceProps): Children {
  const resolvedRefkey = isRefkey(props.refkey)
    ? props.refkey
    : props.refkey[REFKEYABLE]();
  const substitutions = useContext(InferredGenericRefkeyContext);

  if (!substitutions) {
    const result = ref(resolvedRefkey);
    const symbolRef = computed(() => result()[1]);

    emitSymbol(symbolRef);

    return <>{result()[0]}</>;
  }

  const substituted = computed(() => substitutions.value.get(resolvedRefkey));
  const fallbackRef = memo(() =>
    substituted.value ? undefined : ref(resolvedRefkey),
  );
  const symbolRef = computed(() => substituted.value ?? fallbackRef()?.()[1]);

  emitSymbol(symbolRef);

  return memo(() => {
    if (substituted.value) {
      return <>{substituted.value.name}</>;
    }
    return <>{fallbackRef()?.()[0]}</>;
  });
}

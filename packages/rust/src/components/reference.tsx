import {
  computed,
  emitSymbol,
  isRefkey,
  REFKEYABLE,
  type Children,
  type Refkey,
  type RefkeyableObject,
} from "@alloy-js/core";

import { ref } from "../symbols/reference.jsx";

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
  const result = ref(resolvedRefkey);
  const symbolRef = computed(() => result()[1]);

  emitSymbol(symbolRef);

  return <>{result()[0]}</>;
}

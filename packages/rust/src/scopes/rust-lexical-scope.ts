import { shallowReactive, type OutputSpace } from "@alloy-js/core";

import { RustScopeBase } from "./rust-scope.js";

/**
 * Lexical block scope for Rust expressions and statements.
 *
 * Mirrors Rust's two namespaces: `types` (local `struct`, `enum`, `trait`,
 * `type` aliases, and type parameters) and `values` (`let` bindings,
 * parameters, local `fn`, `const`, and `static` items).
 */
export class RustLexicalScope extends RustScopeBase {
  public static readonly declarationSpaces: readonly string[] = [
    "types",
    "values",
  ];

  #explicitUseCounts = shallowReactive<Map<string, number>>(new Map());

  /**
   * Type namespace for local type declarations within this block.
   */
  get types(): OutputSpace {
    return this.spaceFor("types")!;
  }

  /**
   * Value namespace for local variable bindings, parameters, and local items.
   */
  get values(): OutputSpace {
    return this.spaceFor("values")!;
  }

  /**
   * Track an identifier introduced by an explicit string `<UseStatement>`
   * nested inside this lexical block (for prelude shadowing detection).
   *
   * @internal
   */
  addExplicitUseName(name: string): void {
    const count = this.#explicitUseCounts.get(name) ?? 0;
    this.#explicitUseCounts.set(name, count + 1);
  }

  /**
   * Remove one reference to an explicit string `<UseStatement>` identifier
   * inside this lexical block.
   *
   * @internal
   */
  removeExplicitUseName(name: string): void {
    const count = this.#explicitUseCounts.get(name) ?? 0;
    if (count <= 1) {
      this.#explicitUseCounts.delete(name);
    } else {
      this.#explicitUseCounts.set(name, count - 1);
    }
  }

  /**
   * Check whether an explicit string `<UseStatement>` in this block introduces
   * `name`.
   *
   * @internal
   */
  hasExplicitUseName(name: string): boolean {
    return (this.#explicitUseCounts.get(name) ?? 0) > 0;
  }
}

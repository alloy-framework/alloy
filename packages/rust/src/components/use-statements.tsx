import { code, For, memo, type Children } from "@alloy-js/core";

import { useRustModuleScope } from "../scopes/contexts.js";
import { UseStatement } from "./use-statement.jsx";
import { VisibilityPrefix, type RustVisibilityProps } from "./visibility.jsx";

interface UseSymbolItem {
  name: string;
  alias?: string;
}

interface UseStatementEntry extends RustVisibilityProps {
  path: string;
  items: UseSymbolItem[];
}

interface UseStatementPathProps extends UseStatementEntry {}

interface UseStatementGroupProps {
  entries: UseStatementEntry[];
}

function formatUseItem(item: UseSymbolItem): string {
  if (item.alias && item.alias !== item.name) {
    return `${item.name} as ${item.alias}`;
  }
  return item.name;
}

function UseStatementPath(props: UseStatementPathProps): Children {
  return memo(() => {
    const sortedItems = [...props.items].sort((left, right) => {
      const byName = left.name.localeCompare(right.name);
      if (byName !== 0) {
        return byName;
      }
      return (left.alias ?? "").localeCompare(right.alias ?? "");
    });

    if (sortedItems.length === 1) {
      const item = sortedItems[0];
      return (
        <UseStatement
          pub={props.pub}
          path={props.path}
          symbol={item.name}
          alias={item.alias}
        />
      );
    }

    return (
      <group>
        <VisibilityPrefix pub={props.pub} />
        {code`use ${props.path}::{`}
        <indent>
          <sbr />
          <For each={sortedItems} comma line ender={<ifBreak>,</ifBreak>}>
            {(item) => formatUseItem(item)}
          </For>
        </indent>
        <sbr />
        {code`};`}
      </group>
    );
  });
}

function UseStatementGroup(props: UseStatementGroupProps): Children {
  return (
    <For each={props.entries} hardline>
      {(entry) => (
        <UseStatementPath
          pub={entry.pub}
          path={entry.path}
          items={entry.items}
        />
      )}
    </For>
  );
}

function isStdPath(path: string): boolean {
  return (
    path === "std" ||
    path.startsWith("std::") ||
    path === "core" ||
    path.startsWith("core::") ||
    path === "alloc" ||
    path.startsWith("alloc::")
  );
}

function isCratePath(path: string): boolean {
  return (
    path === "crate" ||
    path.startsWith("crate::") ||
    path === "super" ||
    path.startsWith("super::") ||
    path === "self" ||
    path.startsWith("self::")
  );
}

/**
 * Renders all `use` statements collected by the enclosing
 * {@link RustModuleScope}, grouped into standard library (`std`/`core`/`alloc`),
 * external crates, and crate-local (`crate`/`super`/`self`) sections separated
 * by blank lines, with automatic `as Alias` rendering for conflict-renamed
 * imports and `rustfmt`-compatible multi-line wrapping for grouped imports.
 *
 * @example
 * ```tsx
 * <SourceFile path="lib.rs">
 *   <UseStatements />
 * </SourceFile>
 * ```
 */
export function UseStatements(): Children {
  const moduleScope = useRustModuleScope();

  return memo(() => {
    const stdEntries: UseStatementEntry[] = [];
    const externalEntries: UseStatementEntry[] = [];
    const crateEntries: UseStatementEntry[] = [];

    for (const [path, symbols] of moduleScope.imports) {
      const items: UseSymbolItem[] = [];
      for (const record of symbols) {
        items.push({
          name: record.target.name,
          alias:
            record.local.name !== record.target.name
              ? record.local.name
              : undefined,
        });
      }

      if (items.length === 0) {
        continue;
      }

      const entry: UseStatementEntry = { path, items };

      if (isStdPath(path)) {
        stdEntries.push(entry);
      } else if (isCratePath(path)) {
        crateEntries.push(entry);
      } else {
        externalEntries.push(entry);
      }
    }

    const sortEntries = (left: UseStatementEntry, right: UseStatementEntry) =>
      left.path.localeCompare(right.path);

    stdEntries.sort(sortEntries);
    externalEntries.sort(sortEntries);
    crateEntries.sort(sortEntries);

    const groups = [stdEntries, externalEntries, crateEntries].filter(
      (group) => group.length > 0,
    );

    if (groups.length === 0) {
      return <></>;
    }

    return (
      <For each={groups} doubleHardline>
        {(group) => <UseStatementGroup entries={group} />}
      </For>
    );
  });
}

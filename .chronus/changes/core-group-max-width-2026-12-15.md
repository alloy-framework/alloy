---
changeKind: feature
packages:
  - "@alloy-js/core"
---

Add optional `maxWidth` prop to `<group>` so a group breaks when its own flat content exceeds `maxWidth` (even when the enclosing line fits within `printWidth` or the group is nested inside a flat parent), and fix empty `<group id>` elements to record their resolved flat/break mode accurately for subsequent `<ifBreak groupId>` checks.

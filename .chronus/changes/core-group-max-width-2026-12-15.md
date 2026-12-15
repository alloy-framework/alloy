---
changeKind: feature
packages:
  - "@alloy-js/core"
---

Add optional `maxWidth` prop to `<group>` so a group breaks when its own flat content exceeds `maxWidth`, even if the outer line fits within `printWidth` or the group is nested inside a flat parent.

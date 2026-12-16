---
changeKind: fix
packages:
  - "@alloy-js/rust"
---

Deduplicate same-module references against `pub use` re-exports in `UseStatement` instead of emitting a duplicate aliased `use` import.

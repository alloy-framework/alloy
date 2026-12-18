---
changeKind: breaking
packages:
  - "@alloy-js/cli"
  - "@alloy-js/typescript"
---

The Alloy CLI now requires TypeScript 7.1.1 RC or a later stable 7.x release. Generated TypeScript packages use the same compiler range by default and preserve their package export paths when TypeScript emits files.
# Agent guide

`link-foundation/ui` is an associative UI framework: documents, configuration,
styles and animations are written in Links Notation (LiNo). Read
[`docs/agents/README.md`](docs/agents/README.md) (workflow) and
[`docs/agents/conventions.md`](docs/agents/conventions.md) (rules for every
change) before you start.

## Repository map

- `packages/*`: source folders exported from the single `@link-foundation/ui` package.
  Keep manifests out of these folders
  (see [`docs/monorepo.md`](docs/monorepo.md)).
- `docs/spec/`: the UI dialect specification and its conformance fixtures.
- `docs/ARCHITECTURE.md`: the target design.
- `assets/`: our own assets and third-party asset records (`assets.lino`).
- `examples/`: runnable usage examples; `experiments/`: research scripts.
- `scripts/`: release, CI and quality-gate tooling; `tests/`: repository tests.

## Commands that must pass

```bash
npm test
npm run check:package
npm run lint
npm run format:check
npm run check:duplication
```

## Rules

- Read the issue's **Dependencies** section first. If a blocker is still open,
  stub the blocked API as the issue says; never fake it in tests.
- Parse LiNo with the official `links-notation` package, never with regular
  expressions.
- Write LiNo in the nested (indented) form with as few parentheses as
  possible, in code (`formatLinks` of ui-core) and in docs; see
  [`docs/agents/conventions.md`](docs/agents/conventions.md#links-notation-in-the-nested-form).
- Do only what the issue asks; open a
  [new issue](https://github.com/link-foundation/ui/issues/new) (type Bug or
  Feature, see `docs/agents/writing-issues.md`) for anything else.
- Work in bulk. Workers may edit and test; exactly one coordinator owns
  `git push`. Never let two workers push the same branch.
- Run the required checks on the exact revision you push and review the whole
  diff first. Collect every CI failure of a revision before the next push.
- Merge, release and deployment need their own explicit authorisation.
- Use bounded builds. Do not delete user-owned dependencies, build directories
  or caches without explicit authorisation.

# External package consumer

Issue [#209](https://github.com/link-foundation/ui/issues/209) requires real
versioned runtime archives that work outside this monorepo.

Run the production browser regression:

```bash
npm ci
npx playwright test tests/e2e/published-consumer.spec.js --project chromium --workers 1
```

The shared UI workflow also runs this test in WebKit. The test stages the
root package in a temporary directory, applies pending changesets and packs
the release with its normal lifecycle hooks. It checks all concrete
exports, declaration and CLI targets, README and LICENSE files, generated icon
sets and their attribution and license files, and the bundled network worker
with its dependency licenses.

It installs the archive in a standalone application with
`npm install --omit=dev --legacy-peer-deps --strict-allow-scripts`. The app
approves reviewed build tools, denies the packed framework's prepare
hook and rejects new, unreviewed install scripts. React, React DOM, Vue, esbuild and Vite use versions from the
repository lockfile; optional peer integrations are not installed automatically.
The app has no monorepo aliases, source patches or links to development
dependencies. The staged release directory is removed before building. Vite is
the consumer's own installed build tool, not a framework runtime dependency.
The browser checks React rendering, settings defaults, packaged icons, both
asynchronous worker entry paths, the foreign inspector, accessibility, build
warnings, browser exceptions and failed HTTP responses.

For an interactive reproduction, run:

```bash
node experiments/published-consumer/build.mjs
```

Open the printed `/consumer/` preview URL. The command retains its temporary
archives, their integrity manifest and the installed consumer for inspection.
Stop the preview with Ctrl-C. To rebuild an existing generated consumer, pass its
printed temporary root as the first argument. The automated test cleans up its
own temporary directory.

## Verify published packages

Issue [#221](https://github.com/link-foundation/ui/issues/221) tracks the first
publication and verification of a consumer installed from npm. Run the same
build and browser checks against the published root version:

```bash
UI_RELEASE_REGISTRY=1 npx playwright test tests/e2e/published-consumer.spec.js --project chromium --workers 1
```

Use a checkout whose root version has been published. This mode
installs that version of `@link-foundation/ui` from the public npm
registry into a fresh temporary application. It checks the consumer lockfile
for registry tarball URLs and integrity hashes for every dependency, including
transitive dependencies. It builds with the consumer's installed Vite and
uses the same browser assertions as the local archive test.

Run `UI_RELEASE_REGISTRY=1 node experiments/published-consumer/build.mjs` to
preview the registry consumer and inspect its generated `app/package-lock.json`.

## Install in your project

Install the framework and the host libraries your integration uses.

```bash
npm install @link-foundation/ui react react-dom
```

Changesets versions the root. Prepack generates icons and the worker before
publication. Consumers install the archive without building the framework.

## Verify imports

Run `node --test tests/lightweight-install.test.js` to check a locally packed
archive offline. After publication, run
`node --test experiments/published-consumer/lightweight.mjs` to install the
latest root release and exercise controls, settings, links-view, the inspector,
editor and charts in a fresh project.

## Earlier releases

The [follow-up release on main](https://github.com/link-foundation/ui/actions/runs/44676305074)
verified trusted publishing for all 19 runtime workspaces and published
`@link-foundation/ui-react-native@0.1.1` with npm provenance.

### Verify trusted publishing

The [first preflight](https://github.com/link-foundation/ui/actions/runs/50535634874/job/155931809302)
failed because npm had no releases of ui-controls, ui-import-dom, ui-editor or
ui-charts. After their initial publication, the
[rerun](https://github.com/link-foundation/ui/actions/runs/50535634874/attempts/2)
published all four at 0.1.1 along with ui-devmode 0.1.3 and ui-components 0.10.3.
The [next release](https://github.com/link-foundation/ui/actions/runs/50580353147)
published ui-controls 0.2.0, ui-editor 0.1.2 and ui-components 0.10.4.

To check a subsequent release, open **Release Preflight** in the main branch
run. Both runs above reported `23 verified, 0 failed, 0 unknown` with
`NPM_TOKEN` unset. Check that the **Release** job published the expected
versions, then compare the workflow and run URL in npm's provenance with the
GitHub run. For example, to inspect the controls release with `jq`:

```bash
url=$(npm view @link-foundation/ui-controls@0.2.0 dist.attestations.url --registry=https://registry.npmjs.org/)
curl -fsSL "$url" | jq '
  .attestations[] | select(.predicateType | startswith("https://slsa.dev/provenance/"))
  | .bundle.dsseEnvelope.payload | @base64d | fromjson
  | .predicate.buildDefinition.externalParameters.workflow, .predicate.runDetails.metadata.invocationId'
```

For 0.2.0 the workflow is `.github/workflows/release.yml` in
`link-foundation/ui` on `refs/heads/main`, and the invocation points to
[run 50580353147, attempt 1](https://github.com/link-foundation/ui/actions/runs/50580353147/attempts/1).

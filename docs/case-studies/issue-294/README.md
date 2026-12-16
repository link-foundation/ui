# Cross-platform design defaults for Links UI

[Issue #294](https://github.com/link-foundation/ui/issues/294) asks for the
shared practices of Modern Web Guidance, Apple, Google, Microsoft and related
design systems at the element, block, page and application levels. It also
asks for configurable defaults, repository and online research, comparable
libraries, and solution plans, all in one pull request. The issue has no
linked dependencies or sub-issues.

We treat a default as a behavior the framework supplies when the author leaves
an option unspecified. We use WCAG 2.2 AA as the web acceptance floor,
platform guidance for more comfortable defaults, and the WAI-ARIA Authoring
Practices for custom web patterns. Content hierarchy, copy, navigation
destinations, media alternatives and domain workflows depend on what the
application is for. The framework can provide semantics, adaptable primitives
and checks, while the composition author supplies that context.

Read the [source and repository audit](audit.md) for the guideline intersection,
the full upstream topic index, and the comparisons with existing libraries.

## Requirements and decisions

| Issue requirement                                                                  | Approach in this pull request                                                                                                                                                                                                                                                         | Evidence                                                                                                                                                                                                                                                                   |
| ---------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Apply the common guidelines by default to individual elements                      | Keep native names and behavior where available. Let shared controls take locally resolved size tokens, reflow at narrow widths and render indeterminate feedback without repeated motion when the user requests it. Set minimum button targets in the React Native and iOS renderers. | The basic-controls browser suite exercises keyboard focus, local target size, long labels in a 9rem column, motion preference changes and axe. React Native mapping cases verify the default and custom sizes.                                                             |
| Compose elements into adaptable blocks                                             | Let available space constrain field and button width. Keep visible labels and focus indicators during reflow. Use intrinsic sizing and wrapping in the shared styles.                                                                                                                 | The narrow-column case uses production controls with a translated-length label and checks both dimensions and a keyboard-visible outline.                                                                                                                                  |
| Make pages work across input modes and layout sizes                                | Use a localized native skip link and a focusable main landmark in the shared site layout. Wrap headings and long public-facing strings. Let gallery columns shrink within their available space.                                                                                      | The components page and variant matrix are tested at 320 CSS pixels with 200% root text size. The localized skip-link tests verify the hash and focus with both static HTML and the live page. Existing site tests check four language/color-scheme combinations with axe. |
| Make applications adapt to their composition                                       | Select the app-shell navigation mode from its own rendered width. Keep the viewport as the fallback for environments without a measurable shell and reserve safe-area space for the bottom bar. Reuse one navigation subtree when its destinations are the same in all modes.         | The layout gallery resizes an embedded shell independently of the viewport and checks the mode, focus and navigation landmark in all three layouts. Existing cases cover full-width shells.                                                                                |
| Keep the defaults configurable                                                     | Keep LiNo as the authority for theme, scheme, navigation slots and the shell's two breakpoints. Resolve theme tokens at the component, and honor the existing CSS control-height override.                                                                                            | The nested size test and the app-shell custom-breakpoint unit test exercise both extension points. Existing site tests exercise persisted theme and light/dark/system selection.                                                                                           |
| Compile the repository and online research                                         | Record the pinned upstream index, source comparisons, measurable interpretations and repository entry points.                                                                                                                                                                         | [Audit and sources](audit.md)                                                                                                                                                                                                                                              |
| Compare existing components/libraries and propose alternatives and execution plans | Compare the existing standards and native browser approach with React Aria, Radix, Material Web, Fluent UI, Web Awesome and the repository's own components and themes. Use a checklist organized by decision and render layer.                                                       | [Existing implementations and adoption worksheet](audit.md#existing-implementations)                                                                                                                                                                                       |

## Use the defaults in a composition

1. Pick the surface, main task and navigation landmarks before selecting a
   theme or decorative variant. Render controls with their visible or accessible
   names. Use headings in document order, links for navigation and buttons for
   actions.
2. Author the structure and tokens in LiNo. Keep reading order in the source
   order. Use the shared control and layout styles, allow groups to wrap, and
   use existing theme colour pairs. Leave application overrides at their
   nearest intended boundary and test the effective colours, target size and
   motion after applying them.
3. Provide a bypass for repeated navigation. The documentation site uses an
   ordinary fragment link to a focusable main landmark. The app shell can
   show a single navigation subtree as a bottom bar, rail and drawer. With
   different subtrees, choose equivalent destinations and test focus when a
   breakpoint hides the active subtree.
4. Check the composition at 320 CSS pixels, with text enlarged to 200%, in light,
   dark and high-contrast environments, with reduced motion, and with the
   longest translation and RTL where supported. Walk Tab, Shift+Tab, Enter,
   Space and the pattern-specific keys. Check focus after navigation or
   dismissal and test with platform assistive technology.
5. Measure performance on a representative application with a realistic
   amount of content. Preserve static content and native navigation during
   hydration. Use lab traces for diagnosis and production Core Web Vitals
   when the application has a consented measurement channel.

For role and keyboard contracts, use the
[existing component catalogue](../../guidelines/component-catalogue.md).
For composition examples, use the
[app-shell gallery source](../../../packages/ui-components/examples/layout.lino)
and the [site's shared page layout](../../../packages/site/layout.lino).

## Verification

On the original components page, the document required 424 CSS pixels at a
320-pixel viewport with 200% root text size. The new page fits in 320 pixels.
The first Tab now shows the bypass link. Enter moves focus to the main landmark.
[Before](../../../assets/screenshots/issue-294/components-before.png) and
[after](../../../assets/screenshots/issue-294/components-after.png).

```sh
npm run build --workspace @link-foundation/ui-site
npm run test:ui -- --workers 1 packages/ui-components/e2e/controls.e2e.mjs packages/ui-components/tests/e2e/layout.spec.js tests/ui/site.e2e.mjs
npm test
npm run lint
npm run format:check
npm run check:duplication
```

The controls and site cases cover a representative web composition. React
Native has automated mapping checks. Native app shells, on-device hit testing,
VoiceOver, TalkBack and application-specific content require verification at
the host. An axe pass is one input to that verification. The test with enlarged
root text exercises reflow independently of OS text scaling, whose behavior
varies with the browser.

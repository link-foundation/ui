# SVG screenshots at multiple scales

[Issue 343](https://github.com/link-foundation/ui/issues/343) · [PR 344](https://github.com/link-foundation/ui/pull/344)

The question is whether a single exported SVG can reproduce a real screenshot
after the application changes scale. This directory contains the original PNGs
and the 2× renders. At intake there were no dependencies, child issues, comments
or reviews. The following inventory covers the prose request.

## Requirements, approach and evidence

| Requirement | Implementation and verification plan | Result |
| --- | --- | --- |
| Convert arbitrary HTML pages | Capture the full composited page with Playwright, wait for fonts, disable animations and convert the resulting bytes. Test text, a gradient, curved borders and resolution-dependent styles. | Tested on [this page](../../../../../../experiments/issue-343/card.html). Also accepts external screenshots for pages requiring login or custom readiness. |
| Convert native application screenshots | Take OS screenshots independently of web capture. Feed their PNGs through the same converter. | [Tk button at 1×](native-1.png) and [2×](native-2.png) captured from X11. |
| Produce a complete SVG | Encode maximal same-color row runs, extend matching runs vertically and batch rectangles by RGBA as closed path subpaths. Inspect path structure and render as an external image. | Self-contained paths, no links, raster payloads, scripts, fonts or foreignObject. This preserves sampled appearance. It does not recover the original objects. |
| Match every pixel at original dimensions | Render in a fresh page at device scale 1. Compare decoded sRGB RGBA tuples, including alpha, with no tolerance. Reject changed dimensions. | Both 1× cases match. A unit test changes alpha by one and counts one error. |
| Match real captures at any scale | Use a single SVG with a CSS viewport query for each extra sample. Compare against new source captures. Separately withhold larger captures to measure prediction. | All recorded sizes match. Aligned geometry passes at an unseen 1.5×. Universal unseen-scale prediction is impossible from pixels alone, as demonstrated below. |
| Evaluate quality against existing solutions | Review tracing, DOM serialization and independent rendering. Measure both error and output size. | Trade-offs below. No general industry ranking established. |
| Collect data, research and execute in one PR | Keep inputs, outputs, commands and analysis here, with reusable code under examples and experiments. | The linked PR carries the package, tests, changeset and study together. |

## Results

Chromium 147.0.7727.0 on Linux, Playwright 1.59.1. Each count is the number
of coordinates with any changed channel after browser PNG decode. The first
experiment uses only the first frame. The second uses one document for all
sizes of each subject. Web scale changes device pixels per CSS pixel at a
fixed 200 × 84 viewport. Native scale changes the window, font and bevel sizes.

| Reference | Dimensions | 1× paths alone | All sizes recorded |
| --- | --- | ---: | ---: |
| [Web 1×](web-1.png) | 200 × 84 | 0 | 0 |
| [Web 1.25×](web-1.25.png) | 250 × 105 | 15,426 | 0 |
| [Web 2×](web-2.png) | 400 × 168 | 41,186 | [0](web-render.png) |
| [Native 1×](native-1.png) | 160 × 64 | 0 | 0 |
| [Native 2×](native-2.png) | 320 × 128 | 4,065 | [0](native-render.png) |

The web SVG grew from 202,908 to 1,348,622 bytes. The native SVG grew from
20,431 to 69,216 bytes. Gradients fragment rows while large uniform areas
collapse into single rectangles. Work is linear in input pixels plus output
length. Two scanlines and a batch of 4,096 runs bound active geometry, but
the returned string, browser DOM and input buffers can still be large. A noisy
photograph can produce nearly one rectangle per pixel. Use a resource budget
appropriate to the input. The example operates on trusted inputs.

## Why the unrestricted guarantee fails

We removed the resolution rule in the live HTML fixture and captured the
same page again. At both 1× and 1.25× the PNG bytes were identical with
and without the rule. At 2× one ring stayed mint and the other became orange,
changing 3,848 pixels. Run `node experiments/issue-343/verify.mjs` to repeat
this paired comparison. Any algorithm
given just that identical PNG receives the same information for both pages,
so at least one prediction must be wrong. A native application can switch
assets at the same threshold. For any finite sample set a program can branch
at an unobserved scale. Even without a branch, font hinting, antialiasing and
gradient sampling can change coverage. The flat rectangle control in the
browser test isolates a case where scaling does preserve the result.

For an exact result at a new size, obtain the source application in the same
state, render at the requested scale, add that frame and rerun the comparison.
For live arbitrary scales a renderer would need continued access to that source
and its environment. A standalone screenshot cannot supply the missing
behavior. Different states with identical output dimensions need separate
documents. The CLI starts a new context per scale, so freeze data and time
externally for changing pages. Protected surfaces, unavailable resources,
renderer limits and browser color conversion constrain what can be captured.
Transparent pixels can lose hidden RGB during premultiplication. The evidence
covers opaque sRGB, without claiming raw PNG file equality or HDR fidelity.

## Online research and design decisions

- [html-to-image](https://github.com/bubkoo/html-to-image/blob/8d40ad2f9a996cbf9f1c817cb053ae774c62335b/README.md)
  clones DOM, copies styles and embeds resources in SVG foreignObject. This can
  retain live text layout for accessible HTML. A native PNG has no DOM, and
  reconstructed styles need separate verification. Capturing the compositor
  gives both sources the same input contract.
- [VTracer](https://github.com/visioncortex/vtracer/blob/f93d0b16bafd05e0e763e909b5b6c579cbd3cb10/README.md)
  offers pixel, polygon and spline modes. Curve fitting can reduce output size
  and smooth enlargement. A tolerance in geometry gives no zero-error pixel
  guarantee. An optimization could fit candidates and accept each only after
  rerendering at every target size. Here integer paths avoid fitting error.
- [Media Queries Level 4](https://www.w3.org/TR/mediaqueries-4/#width)
  defines viewport width tests. Render the SVG in an image viewport matching
  the requested pixel dimensions. Scaling a canvas after image decode or
  zooming the host page can leave the CSS viewport unchanged.
- [resvg-js](https://github.com/yisibl/resvg-js/blob/9de8ddd9dd62293006d849dd846a3b91ba992f23/README.md)
  offers Node and WASM rasterization. For an independent renderer first export
  one size at a time to avoid assuming media-query behavior, then compare its
  decoded output against the same reference. The measured contract here uses
  Chromium for both capture and playback.

## Reproduction from the repository root

Install workspace dependencies and Playwright Chromium. The native inputs
are checked in. To regenerate them optionally use Python with Tk, Pillow and
Xvfb on Linux. Font substitutions may change the new references.

```sh
(cd dev/log/issues/343/pulls/344 && xvfb-run -a python3 ../../../../../../experiments/issue-343/native.py)
node experiments/issue-343/measure.mjs
node --test packages/ui-convert/tests/screenshot.test.js
npm run test:ui -- screenshot.e2e.mjs --project chromium --workers 1
```

The measurement script rewrites web references and both render PNGs. Its
columns are width, height, single-frame errors and multi-frame errors.
The automated tests use fresh web captures and the stored native inputs.
See [usage](../../../../../../packages/ui-convert/README.md#svg-screenshots)
for creating SVG files.

## Larger viewport probe

At the default 1280 × 720 viewport the same gradient produced an 86,033,910
byte SVG across three scales. Passing the entire document to the browser as a
JavaScript string exhausted the development container's memory. The CLI now
loads the generated file as an image, reuses it across sizes and flattens
path batches during conversion. With a 384 MiB Node heap the revised run
measured zero differences at 1280 × 720 and 1600 × 900. A guard stopped the
run when total container anonymous and shared memory crossed 1.58 GB while
resizing for 2560 × 1440. We then loaded the same saved SVG in a fresh process
per scale, capturing the source page again for each comparison. All three
renders matched the corresponding new PNG byte for byte, including
2560 × 1440. The comparison also checked every decoded channel. Peak sampled
container anonymous and shared memory was 1.31 GB or less in these runs.

To repeat on a machine with sufficient memory, generate the large SVG once.
The CLI writes the file before starting its in-process verification. Each
following command checks that file independently.

```sh
node examples/svg-screenshot/index.mjs large.svg "file://$PWD/experiments/issue-343/card.html" 1 1.25 2
node --max-old-space-size=192 experiments/issue-343/verify.mjs large.svg 1
node --max-old-space-size=192 experiments/issue-343/verify.mjs large.svg 1.25
node --max-old-space-size=192 experiments/issue-343/verify.mjs large.svg 2
```

The measured SVG had SHA-256
`e0e87b2b6f03e4d0239e64af1945b579d5bd601c3de3488d0c8be7cfc871c757`.
Both 2560 × 1440 PNGs had SHA-256
`310c9df1d80290a958fbabc27a4686327171eddfdeca09a57624da5022a04b8b`.
Fonts, platforms and browser versions can affect these digests. Input
complexity and renderer memory still limit practical sizes.

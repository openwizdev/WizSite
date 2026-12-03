# Driver release and receipt links

**Synthetic visual target** for the Drivers page and Market card. Both examples
use fictional drivers, versions, and receipt data. [OpenWiz #4201](https://github.com/openwizdev/OpenWiz/issues/4201)

![Drivers tiles and Market cards showing a verified driver with three links and a listed driver with two links](driver-card-reference.png)

## Visible details

| State on both surfaces | Repository | Release | Receipt |
| --- | --- | --- | --- |
| Fern Driver · Verified | Repository | Release v1.2.0 | Receipt · 2030-04-12 |
| Slate Driver · Listed | Repository | Release v0.4.0 | Omitted |

**Repository** opens the driver’s source repository.
**Release** opens the GitHub page for the exact tagged version, for example
`https://github.com/example-openwiz-fixtures/driver-fern/releases/tag/v1.2.0`.
The package’s `asset_url` points to the direct archive download at
`https://github.com/example-openwiz-fixtures/driver-fern/releases/download/v1.2.0/driver.tar.gz`.

**Receipt** opens the reviewed WizMarket receipt at the index snapshot’s commit.
Keep the receipt date next to the receipt label on both surfaces. A listed driver
has no verified receipt date. [Driver package contract, pinned revision](https://github.com/openwizdev/OpenWiz/blob/73527a78/contracts/driver-package.v1.md)

## Phone target at 390 CSS px

![Stacked Drivers tiles and Market cards with repository and release links, plus the verified receipt date](driver-card-reference-phone.png)

## Desktop target at 1440 CSS px

![Side-by-side Drivers tiles and Market cards with repository and release links, plus the verified receipt date](driver-card-reference-desktop.png)

## Design brief and generation

A visitor should be able to tell what is verified and choose the source, tagged
release, or receipt at a glance. The warm dark palette and Geist type come
from [site.css](../site.css) and [tokens.css](../tokens.css). The source
components are the compact [Drivers tiles](../scripts/drivers.mjs) and bordered
[Market cards](../market/market.css), with text status on Drivers and outlined
pills on Market. Keep hierarchy, link labels, and date placement consistent
while stacking the state examples on phone and pairing them on desktop.

The table supplies the shared synthetic content. Wrap long names and links.
Sparse or missing package details supply no invented links. The design uses no
counters or supplemental login text. The phone PNG repeats the monitor glyph
on the Market cards as a generation artifact. The existing Market component
uses the title and pill.

Each target was generated independently with OpenAI’s built-in image tool in
Codex. The CSS widths describe the intended compositions. The PNGs are raster
design references at the generator’s native sizes.

### Shared prompt

Create a high-fidelity flat UI design reference image for an existing open-source website, using entirely fictional drivers. Use Geist sans-serif interface typography, warm dark canvas #1b1916, panels #221f1b, fine warm borders #3a342e, 16px card rounding, ink #f3eee8 and subdued #c8c0b8. Underline links with subtle warm coral #ff8f80; mint #83d7bd for verified and muted taupe #aaa197 for listed. This is a crop of two separate existing components, with small headings "Drivers" and "Market". Each component shows exactly the same two states so a designer can compare conventions. Drivers uses simple compact tiles with small neutral monitor glyph and plain status; Market uses classic bordered cards and thin outlined status pills. Exact verified content in both surfaces: "Fern Driver", "Verified", "Repository", "Release v1.2.0", "Receipt · 2030-04-12". Exact listed content in both: "Slate Driver", "Listed", "Repository", "Release v0.4.0". No receipt or date for Slate. No extra body text, taglines, logos, nav, watermarks or badges. Keep names dark-mode high contrast, date attached to the receipt link, links clearly distinct and readable. Avoid gradients, glass, shadows, device frames, decorations. Create a clean raster canvas, rectangular frontal view. Render every character correctly.

### Composition instructions

- Overview. Compose a compact near-square design evidence sheet for the ticket's main image. Two separate component rows with labeled sections, each showing verified and listed states side by side. Use the original surface and typography treatment. Leave ample padding around all edges.
- Phone. Independently compose a tall portrait 390 × 844 CSS-pixel viewport, minimum readable 13px links, around 20px horizontal page inset. Show Drivers heading and its two tiles stacked, then Market heading and its two cards stacked. Fit all four with ample room.
- Desktop. Independently compose a 1440 × 900 CSS-pixel wide landscape viewport. Use a centered content area around 1040px. Two sections stacked with ample spacing, each with two cards side by side, verified on left. Make headings 32px and body links 16px. Both card groups must be legible in the full image.

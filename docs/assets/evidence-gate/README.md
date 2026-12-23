# Evidence Gate — proposed visual identity

**Status:** candidate for maintainer review, not the current official identity. Related: [#186](https://github.com/okproof/okproof/issues/186).

![Evidence Gate logo concept on light and dark surfaces, with color, monochrome, 32 px and 16 px marks](preview.png)

Two offset, aligned gates create an open passage: the opening represents an evidence gate rather than a generic approval check. The lowercase **okproof** wordmark accompanies the symbol.

## Files

| Asset | Intended use |
| --- | --- |
| [logo-light.svg](logo-light.svg) · [PNG](logo-light.png) | Horizontal lockup for light surfaces |
| [logo-dark.svg](logo-dark.svg) · [PNG](logo-dark.png) | Horizontal lockup for dark surfaces |
| [logo-mark.svg](logo-mark.svg) · [PNG](logo-mark.png) | Standalone mark on light surfaces |
| [logo-mark-mono.svg](logo-mark-mono.svg) · [PNG](logo-mark-mono.png) | One-color mark on light surfaces |
| [favicon.svg](favicon.svg) | 16 × 16 SVG, theme-aware; identical path geometry in a square viewBox |

SVGs are editable vectors. PNG exports are transparent (horizontal: 1800 × 497 px; marks: 512 × 520 px). The horizontal SVGs contain outlined glyphs rather than live text or embedded font files; they render without a font dependency.

## Usage

- Light: deep green `#102B24` and green `#0A6B3A`. Dark: near-white `#F4FFF7` and mint `#D9F8DC`.
- Typography: lowercase Manrope Bold (700), outlined. Keep spacing, proportions and negative space intact.
- Prefer the horizontal lockup at widths of at least 180 CSS px; use the standalone mark on smaller surfaces. The mark was visually inspected at 32 px and 16 px. Avoid added strokes, gradients, rotation or distortion.
- Keep a minimum clear space around the visible artwork of roughly one gate-rail width (~one-sixth of the mark's height); retain the transparent padding in the supplied SVG.
- The monochrome mark can be used where only one ink/color is possible; on dark backgrounds use a light single-color treatment of the same geometry.
- Use the assets to identify the project accurately. See [Trademark policy](../../../TRADEMARK.md); this design is proposed and no trademark clearance or registration is claimed.

## Typeface and license

The wordmark uses outlines from **Manrope Bold**, copyright 2018 The Manrope Project Authors, licensed under the SIL Open Font License 1.1. The font software is not included; the upstream copyright and full license are preserved in [OFL-Manrope.txt](OFL-Manrope.txt). Source: [Manrope on Google Fonts](https://github.com/google/fonts/tree/main/ofl/manrope).

The proposed mark and wordmark remain subject to the project's [trademark policy](../../../TRADEMARK.md); inclusion here is for review and not a general permission to imply official affiliation.

## Adoption (after review)

The existing README and site continue to use the original canonical files. The current generator, [scripts/make-logo.mjs](../../../scripts/make-logo.mjs), still produces those assets. Once maintainers approve the candidate, update that generator and the canonical light/dark/mark and site favicon together, then verify README and site rendering and update the social preview as appropriate. This proposal intentionally does not change existing branding or runtime behavior.

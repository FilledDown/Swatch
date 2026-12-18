# swatch

Drop in an image and get its color palette: named colors, how much of the picture each one covers, contrast checks, and a full tints-and-shades ramp for any color. Point at a pixel to see which color it belongs to.

**[Open it](https://filleddown.github.io/swatch/)**. Runs entirely in the browser, no build step, no libraries, nothing gets uploaded.

![swatch](docs/screenshot.png)

## Using it

- Drop, paste or open an image
- `[` and `]` (or `-` and `+`) change the number of colors, 2 to 12
- Hover a chip or any part of the image to highlight that color in the picture
- Click a chip for its HEX / RGB / OKLCH values, WCAG contrast on white and black, and a 100-900 ramp. Click any value or step to copy it
- Export as CSS variables, a Tailwind `colors` block, JSON, or a PNG of the palette

## How it works

**Clustering happens in OKLab, not RGB.** In RGB, two colors can be close as numbers and look nothing alike. OKLab is built so distance matches how different two colors look, so k-means groups colors a person would actually call the same.

**A million pixels become a few thousand points.** A module worker reads the image into an `OffscreenCanvas` and buckets every pixel into a 15-bit histogram. Each bucket keeps the mean of its pixels, not the bucket's center. Weighted k-means then runs on the 2-6k used buckets instead of every pixel, in about 5-20 ms.

**k-means++ seeding** with a fixed seed, so the same image always gives the same palette.

**Chips morph instead of popping.** A fixed pool of 12 chips gets matched to the new colors by nearest OKLab distance, so each one slides to its new color. Re-sorting animates with FLIP.

**Ramps stay in gamut.** Tints and shades keep the hue and step the lightness. Chroma gets pulled in until each step fits inside sRGB, so nothing clips to a different hue.

**Names** come from the nearest of about 70 named colors, also measured in OKLab.

## Files

| | |
|---|---|
| `src/color.js` | sRGB ↔ OKLab, contrast, gamut check, ramps |
| `src/kmeans.js` | weighted k-means++ with a seeded PRNG |
| `src/worker.js` | decoding, the histogram, labelling every pixel |
| `src/names.js` | color names |
| `src/main.js` | the UI |

## Tests

```
node --test tests/
```

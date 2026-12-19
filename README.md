# Swatch

Drop in an image and get its color palette: named colors, how much of the picture each one covers, contrast checks, and a full tints-and-shades ramp for any color. Point at a pixel to see which color it belongs to.

[Open it](https://swatch-palette.vercel.app/). It all runs in the browser, with no build step and no libraries, and nothing gets uploaded.

![swatch](docs/screenshot.png)

## Using it

- Drop, paste or open an image
- `[` and `]` (or `-` and `+`) change the number of colors, 2 to 12
- Hover a chip or any part of the image to highlight that color in the picture
- Click a chip for its HEX, RGB and OKLCH values, WCAG contrast on white and black, and a 100-900 ramp. Click any value or step to copy it
- Export as CSS variables, a Tailwind `colors` block, JSON, or a PNG of the palette

## How it works

The clustering happens in OKLab instead of RGB. In RGB two colors can be close as numbers and look nothing alike, while OKLab is built so distance matches how different two colors look to a person. That way k-means groups colors you'd actually call the same.

A module worker reads the image into an `OffscreenCanvas` and buckets every pixel into a 15-bit histogram, where each bucket keeps the average of its pixels instead of its center. Weighted k-means then runs on the 2,000 to 6,000 buckets that are actually used instead of every pixel, which takes about 5 to 20 ms. The k-means++ seeding uses a fixed seed, so the same image always gives the same palette.

When the palette changes, the chips slide to their new colors instead of popping. There's a fixed pool of 12 chips, each matched to the nearest new color in OKLab, and re-sorting animates with FLIP.

Ramps keep the hue and step the lightness, pulling the chroma in until each step fits inside sRGB so nothing clips to a different hue. Names come from the nearest of about 70 named colors, also measured in OKLab.

## Files

| | |
|---|---|
| `src/color.js` | sRGB to OKLab, contrast, gamut check, ramps |
| `src/kmeans.js` | weighted k-means++ with a seeded random generator |
| `src/worker.js` | decoding, the histogram, labelling every pixel |
| `src/names.js` | color names |
| `src/main.js` | the UI |

Tests:

```
node --test "tests/*.test.mjs"
```

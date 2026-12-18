# swatch

Drop in an image and get its colour palette. Point at any pixel to see which swatch it belongs to.

**[Open it](https://filleddown.github.io/swatch/)**. It runs entirely in the browser: no build step, no libraries, and nothing gets uploaded.

![swatch](docs/screenshot.png)

## How it works

**The clustering runs in OKLab, not RGB.** In RGB, two colours can be close as numbers and look nothing alike, or the other way round. OKLab is built so that distance matches how different two colours look. So k-means there groups colours a person would actually call the same.

**A million pixels become a few thousand points.** The worker reads the image into an `OffscreenCanvas` and buckets every pixel into a 15-bit histogram (5 bits per channel). Each bucket keeps the *mean* of the pixels that landed in it, not the bucket's centre, so almost no precision is lost. k-means then runs on the 2-6k used buckets, each weighted by its pixel count. That gives the same answer as clustering every pixel, in about 5-20 ms.

**k-means++ seeding.** Each new starting centre is picked with probability proportional to *weight × distance²* from the nearest centre already chosen. That keeps two centres from starting in the same blob. The random seed is fixed, so the same image always gives the same palette.

**Pointing at the picture.** Every pixel keeps the cluster label of its bucket. Hovering a swatch, or any pixel of the image, crossfades in a mask that keeps that cluster's pixels and darkens everything else. The canvas uses `object-fit: contain`, so the pointer position is mapped back through the scaling first.

**Palettes morph instead of popping.** There's a fixed pool of 12 swatch rows. When the image or the colour count changes, the new colours are matched to the existing rows by nearest OKLab distance (greedy, closest pairs first). Each row then animates its own height and colour to the new value. Re-sorting uses FLIP: measure the rows, reorder them, measure again, then animate from the old position to the new one.

**The page takes on the image's colours.** The background is the dominant colour at low lightness. The accent is the most saturated colour that covers more than 3% of the image, lifted until it's readable on the dark background.

## Using it

- Drop, paste or open an image
- `[` and `]` (or `-` and `+`) change the number of colours, from 2 to 12
- Click a swatch to copy its hex
- **Copy CSS** gives `:root { --swatch-1: ... }` and **Copy JSON** gives hex, share and OKLab values

## Files

| | |
|---|---|
| `src/color.js` | sRGB ↔ OKLab, WCAG contrast, hue and chroma |
| `src/kmeans.js` | weighted k-means with k-means++ seeding and a seeded PRNG |
| `src/worker.js` | image decode, the histogram, labelling every pixel |
| `src/main.js` | rendering, palette matching, FLIP, masks, input |

## Tests

```
node --test tests/
```

The tests cover:
- the sRGB → OKLab → sRGB round trip is exact for 20,000 random colours
- OKLab reference values
- WCAG contrast
- k-means recovers three weighted blobs with the right sizes

MIT licensed.

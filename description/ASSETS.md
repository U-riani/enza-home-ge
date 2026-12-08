> Original asset provenance and approval record; verify current asset usage and licensing before deployment.

# Asset map — ENZA HOME GEORGIA prototype

Every image on this prototype is served **live from Enza Home's own CDN**
(`akn-enza.a-cdn.akinoncloud.com` and `be3232fe.cdn.akinoncloud.com`). Nothing is
re-hosted, re-encoded or redistributed by this project; the pages simply
reference the brand's published URLs, the same way the reference storefront
does.

The Enza Home wordmark is redrawn as an inline SVG in
[`src/components/ui/Logo.tsx`](../src/components/ui/Logo.tsx) from the brand mark
published at `static_omnishop/enza619/img/enza-logo.svg`, so it stays crisp and
can take the light/dark variant without a second file.

## Status per slot

| Slot | Source | Status |
|---|---|---|
| Logo (dark / light) | Enza Home brand SVG, redrawn inline | **brand asset — needs written sign-off before production** |
| Product photography (600 products, ~3 400 images) | Enza Home product CDN; one base path per asset, cropped at render (`productImage()`) | **brand asset — needs sign-off** |
| Product video (133 products) | Enza Home's Vimeo channel, embedded on click | **brand asset — needs sign-off** |
| Dimensions & specifications (561 / 563 products) | Enza Home product pages, translated to Georgian | factual data — attribute to the brand |
| Hero slides (7) | Enza Home product room scenes | **re-composed** — see below |
| Editorial split banners (7) | Enza Home CMS + product CDN | 3 replaced, see below |
| Mega-menu category banners (6) | Enza Home CMS | clean, reusable as-is |
| Dual-slider category cards (5+1) | Enza Home CMS | clean, reusable as-is |
| "Enza in the world" store photos (5) | Enza Home CMS | clean, reusable as-is |
| Blog article images (6) | Enza Home CMS | clean, reusable as-is |
| Furniture pictograms (mega menu) | drawn for this project | **original — no restriction** |
| UI icons | drawn for this project | **original — no restriction** |

## Campaign artwork — how the Turkish copy is handled

The reference bakes its entire campaign lockup into the artwork: every hero
slide's `hero-slider__textarea` is empty, and the Turkish headline, lira price,
instalment chip and CTA are pixels in the JPEG/GIF.

**The published files are used unchanged** — same file, same crop, same
container, same slide order. A Georgian panel is drawn over exactly the region
the Turkish lockup occupies, tinted to the artwork's own backdrop (sampled from
the image) so it reads as part of the composition:

| Slides | Lockup position | Covered |
|---|---|---|
| 10 of 12 | right ~30% | ✅ |
| Kalinsta | two lockups, left + right | ✅ both |
| Fit & Flex | left ~33% | ✅ |

Per-slide positions and the sampled colours live in `src/data/hero.ts`.

### Three photographs still contain Turkish wording

These are editorial banners where the Turkish text is inside the photograph
itself, not in a separable panel. Covering it would destroy the composition, so
the reference image is kept and the difference is recorded here rather than
silently substituted:

| Banner | File | Turkish visible in the image |
|---|---|---|
| Design philosophy | `cms/2023/11/02/96bfed15…` | studio captions — "İTALYA", "PORTEKİZ" |
| Architects | `cms/2023/07/14/0299d533…` | badge — "enza MİMARLARIYLA TASARLA" |
| Awards | `cms/2026/03/09/a7f33faf…` | the whole frame is a Turkish award grid |

**This is a deliberate trade-off**, chosen because image fidelity was ranked
above copy purity for these slots. Two ways out, both one change each:
re-shoot/re-typeset the three frames in Georgian, or point those three
`SPLIT_BANNERS` entries at clean Enza photography (as an earlier revision did)
and accept that the composition differs from the reference.

## Before production

1. **Get written authorisation** from Enza Home / Yataş Group for the wordmark
   and the photography, or replace both with locally shot assets.
2. **Commission Georgian campaign artwork** — the hero currently pairs clean
   product photography with live text; a designed Georgian lockup will look
   closer to the Turkish original.
3. **Swap the CDN references for local assets** once rights are settled, so the
   storefront does not depend on another market's infrastructure. Every URL
   lives in `src/data/home.ts`, `src/data/site.ts`, `src/data/navigation.ts`
   and `src/data/products.ts` — no image URL is hard-coded in a component.
4. **Confirm the pricing rate.** Prices are converted from the reference's
   Turkish lira at an indicative 1 TRY ≈ 0.0665 GEL. The client's real Georgian
   price list should replace this before anything is quoted to a customer.
5. **Replace the placeholder store rows.** `src/data/site.ts` marks the Batumi
   and Kutaisi entries with `placeholder: true`; only the Tbilisi branch carries
   a real address and phone number, taken from Enza Home's own store locator.

## The three baked-in Turkish banners

Three homepage banners still carry Turkish wording that is part of the photograph,
not text drawn by the page:

| Banner | Artwork | Turkish wording baked into the image |
|---|---|---|
| Comfort Plus | `e534ab59-cb9b-4059-a734-8387c2deda53.jpg` | product lockup on the pillow wall |
| Yatas sleep | `4808171f-b726-48b8-b8ed-a0590dc4eba8.jpg` | "Yatas" wordmark and trial-offer strip |
| Awards | `a7f33faf-470b-49...jpg` | award-year captions under the trophies |

### Why the text is baked in

The reference does not put campaign copy in the DOM. On all 12 hero slides the
`hero-slider__textarea` element is empty, and the same pattern holds for these
banners: the studio delivers a finished composite where typography, product and
lighting were art-directed together. The wording sits on specific pixels — inside a
shadow, along a pillow edge, over a trophy plinth — so it cannot be separated from
the photograph by cropping or overlaying without destroying the composition.

### Can it be localised properly?

Yes, but only by re-rendering the artwork, not by editing the page. Two routes:

1. **Source files from Enza.** If the Turkish agency still holds the layered
   originals (PSD/AI/INDD), swapping the Turkish type for Georgian is a typesetting
   job of a few hours per banner. This is the correct route and needs a request to
   the brand owner.
2. **Re-shoot or re-composite locally.** Without the layered files, each banner
   needs the Turkish type painted out and Georgian type set to match the original
   kerning, drop shadow and perspective. Feasible for a retoucher, but the result is
   a derivative of Enza's artwork and needs brand sign-off before it goes live.

### What new artwork would be needed

Per banner: one 624x500 desktop composite plus one mobile crop, in the same colour
space and with the Georgian text set in the brand display face. Nine files in total
for the three banners across both breakpoints, including a spare for the emoticon
banner's non-standard 1600x1084 ratio if that one is ever re-cut.

Until then the artwork is left exactly as the reference ships it, per instruction —
no substituted photography, and no composition changed to hide Turkish wording.

## Mobile hero artwork

The reference serves two files per hero slide through a `<picture>`: the 1278x600
landscape from `<source media="(min-width: 768px)">` and a separate 662x662 square
from `<source media="(max-width: 576px)">`. Both are used here, in the reference's
own frames — 1278x600 on desktop, 334x334 on mobile.

| Slide | Desktop file | Mobile file | Lockup on the square |
|---|---|---|---|
| main | 90fced82 | 13062309 | top band + centre offer card |
| student | 8b79d6a5 | d65ea9c6 | top band |
| fitflex-modules | f38cdbf1 | 91197bf1 | top band |
| wedding-set | 21ca0e8d | 48da3977 | top band |
| perge | 4ecc8ed9 | 828822b8 | top band |
| novas | a68d8612 | ad642a84 | top band |
| autumn | 418968a2 | 5c6c8a71 | top band |
| bedroom | 5f2dbe17 | aba9d7b8 | top band |
| corner | 3a65946b | 7868494f | top band |
| balcony | 80b3e487 | 6dc72ada | top band |
| kalinsta | 3577c82d | 4c2c53c3 | top-right block + lower-left block |
| fitflex | 733a7666 | 6bd123c3 | left half |

Each region above was measured off the published square and its backdrop colour
sampled from the same area, so the Georgian panel sits on the artwork rather than
over it. The headline lockup is fully covered on all 12.

### What was localized without touching the photograph

The reference draws its call to action as a **filled pill** near the foot of ten
of the twelve squares. Because it is a solid shape rather than type sitting on
photography, an identically placed Georgian pill replaces it outright — same box,
same fill, nothing retouched and no pixel of the photograph altered:

| Slide | Pill | Fill |
|---|---|---|
| student, perge, novas, autumn, corner, balcony, kalinsta | red | #ff3003 |
| bedroom | amber | #f1aa42 |
| wedding-set | beige | #cdb7a9 |
| fitflex | outline on the reference, rendered solid | #402040 |

`main` and `fitflex-modules` have no bottom pill on the reference and none here;
their call to action stays inside the campaign panel, as the reference does.

### Retouching was tested and rejected

Removing the remaining Turkish badges needs the white type lifted off the
photograph. That was attempted properly — OpenCV 5 Telea inpainting over
stroke-level masks — and the result was not usable: it smudged the sofa backs,
floors and the model's clothing, and still left letter fragments inside the
pills. Shipping it would have damaged the reference photography to hide words,
which is the opposite of the instruction. The masks and comparison renders are in
the scratch directory; the artwork ships unmodified.

### Slides needing new localized artwork

Confirmed by re-inspecting every published asset with the panels and pills
applied. Three mobile slides (`main`, `novas`, `fitflex`) are already fully
clean and are NOT in this list. Desktop `main` was fixed in code by widening its
panel and is no longer an artwork item.

Deliver **clean plates**: photography only, all baked type removed, nothing
added. The site renders every Georgian string in HTML over the image, so text
must not be baked in. Photography, crop, focal point and composition must stay
identical.

| # | Slide | File | Size | Format | Frames | Turkish to remove | Location |
|---|---|---|---|---|---|---|---|
| 2 | student | d65ea9c6-a023-4418-a942-0bc7a5c253d1.jpg | 662x662 | JPG static | 1 | "*Mistral Başlıklı Karyola (100x200 cm), 2 Kapaklı Dolap ve Çalışma Masası fiyatıdır." | full-width strip along the foot, y 0.958-0.993 |
| 3 | fitflex-modules | 91197bf1-e0aa-4ba7-9fda-01c72007c6ec.gif | 662x662 | GIF animated | 3 | "7 Günde / Hızlı Teslimat" + truck icon | lower centre, x 0.35-0.61, y 0.892-0.967 |
| 4 | wedding-set | 48da3977-b429-4c10-b2a5-9f05c98fd65f.gif | 662x662 | GIF animated | 3 | "Garanti BBVA bonus" logo + "Peşin Fiyatına / 9 TAKSİT" | lower left, x 0-0.30, y 0.892-0.967 |
| 5 | perge | 828822b8-92f1-4e9d-93b8-c8aa20ac4233.gif | 662x662 | GIF animated | 3 | "7 Günde / Hızlı Teslimat" | lower left, x 0-0.23, y 0.877-0.952 |
| 7 | autumn | 5c6c8a71-71e6-45ce-a58a-41c1efe422b7.gif | 662x662 | GIF animated | 3 | "7 Günde / Hızlı Teslimat" and "Garanti BBVA bonus / Peşin Fiyatına / 9 TAKSİT" | lower left, y 0.842-0.907 and y 0.917-0.977 |
| 8 | bedroom | aba9d7b8-95e3-40e7-878b-3f5ec8734bcf.jpg | 662x662 | JPG static | 1 | "7 Günde / Hızlı Teslimat" and "*Kampanya Loreto, Berta, Parma, Pavia, Terra, Legato başlıklı baza ve karyolalarında geçerlidir." | x 0.73-0.96 y 0.842-0.917, and x 0-0.45 y 0.932-0.992 |
| 9 | corner | 7868494f-50c1-4c8f-8abd-36aafe2c1870.jpg | 662x662 | JPG static | 1 | "7 Günde / Hızlı Teslimat" | lower left, x 0-0.23, y 0.912-0.982 |
| 10 | balcony | 6dc72ada-ac8b-4e1a-9c46-27749161fa5b.jpg | 662x662 | JPG static | 1 | "7 Günde / Hızlı Teslimat" and "Garanti BBVA bonus / Peşin Fiyatına / 9 TAKSİT" | lower left, y 0.842-0.907 and y 0.912-0.972 |
| 11 | kalinsta | 4c2c53c3-acbc-45c0-9d00-d43f959bb1e8.jpg | 662x662 | JPG static | 1 | "Garanti BBVA bonus / Peşin Fiyatına / 9 TAKSİT" | lower right, x 0.65-0.95, y 0.852-0.907 |
| 8d | bedroom desktop | 5f2dbe17-3b4f-42ca-888f-cd61dcc1eb63.jpg | 1600x751 | JPG static | 1 | "*Kampanya Loreto, Berta, Parma, Pavia, Terra, Legato başlıklı baza ve karyolalarında geçerlidir." | lower left, x 0.015-0.33, y 0.905-0.965 |

**Total: 10 files.** Nine 662x662 mobile squares and one 1600x751 desktop
landscape, across nine distinct slides.

Animated files must come back as GIF with the same three frames and the same
frame timing as the originals.

`kalinsta` also carries an "AI GENERATED IMAGE" caption. That is English and a
factual disclosure, so it stays.

### Two claims that must not be translated

- **"7 Günde / Hızlı Teslimat"** promises delivery in seven days. It appears on
  six slides. No Georgian equivalent exists in the build, and it contradicts the
  published lead times of 1-2 months made-to-stock and 2-3 months made-to-order.
  Omit it; do not translate it.
- **"Garanti BBVA bonus"** is a Turkish bank's instalment brand on four slides.
  The Georgian site lists Bank of Georgia and TBC. Omit it; a Georgian
  instalment partner is a commercial decision, not a translation. The Georgian
  instalment wording already used in the build is "9 თვემდე განვადება".

### Why no retouching

Removing this type needs the white lettering lifted off the photograph. Two
approaches were built and tested, and both were rejected on inspection:
OpenCV 5 Telea inpainting over stroke-level masks smudged the sofa backs, floors
and the model's clothing while still leaving letter fragments; local-gradient
patches sampled from above and below each badge left visible rectangles on every
textured surface (rugs, wood, patterned floors). The published artwork ships
unmodified.

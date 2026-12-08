> Historical record from the original implementation; not a current deployment or readiness statement.

# Homepage visual parity — enzahome.com.tr vs enza-home-ge.vercel.app

Method: both sites opened live and measured with the same `getBoundingClientRect` /
`getComputedStyle` harness, at the same emulated viewports, on the same day.
Every number below was read off the running pages, not calculated from source.

## Block inventory at 1440x900

Reference: 16 blocks. Georgian: 16 blocks. Same order, no missing, no extra.

| # | Block | Reference | Georgian | Δ | Status |
|---|---|---|---|---|---|
| 1 | Hero slider | 629 | 632 | +3 | MATCHED |
| 2 | Banner — emoticon | 583 | 583 | 0 | MATCHED |
| 3 | Banner — philosophy | 660 | 660 | 0 | MATCHED |
| 4 | Banner — comfort | 660 | 660 | 0 | MATCHED |
| 5 | Banner — architects | 660 | 660 | 0 | MATCHED |
| 6 | Dual slider | 600 | 600 | 0 | MATCHED |
| 7 | Recommendation rail 1 | 522 | 519 | −3 | MATCHED |
| 8 | Banner — sleep | 660 | 660 | 0 | MATCHED |
| 9 | Guarantee bar | 216 | 216 | 0 | MATCHED |
| 10 | Banner — new member | 660 | 660 | 0 | MATCHED |
| 11 | Featured product slider | 547 | 547 | 0 | MATCHED |
| 12 | Banner — awards | 660 | 660 | 0 | MATCHED |
| 13 | Recommendation rail 2 | 522 | 519 | −3 | MATCHED |
| 14 | Decoration suggestions | 608 | 608 | 0 | MATCHED |
| 15 | Enza in the world | 680 | 680 | 0 | MATCHED |
| 16 | Footer | 887 | 886 | −1 | MATCHED |

Stack total: reference 9755, Georgian 9753. Identical at 1920 and 2048 — both
pages are fixed-width above 1440.

## Component geometry verified against the reference

**Banners.** Container padding 80px 0; content padding 0 80px; image box 624 wide,
`object-fit: fill`. Every banner renders its artwork at 624x500 except the emoticon
one, whose `<img>` keeps its own 1600x1084 ratio and so renders 624x423 — which is
why that block is 583 and the others 660. Text column 486 wide, title 36px/100 at
40px leading, body 16px/300 at 24px leading, button 46 tall.

**Recommendation rails.** These are `personaclick-recommend` blocks on the
reference. Title 21px/100 display serif, centred, margin-bottom 32; no subtitle
element. The block breaks out of the 1278px site container and runs 1376 wide
starting at x=32. Card: photo 446x302 (margin-bottom 24), title 24px/700 (mb 5),
description 12px/400 (mt 5, mb 20), second description line 12px/300 (mb 20),
price row 24. Card total 464 reference / 461 here.

The card block heading is server-personalised on the reference and differs between
sessions — "Çok Satanlar" and "Online Özel Ürünleri Keşfet!" were both observed on
the same URL. The Georgian heading is therefore a fixed editorial choice.

**Guarantee bar.** Full-width flex row, `space-around`, padding 75px 0. Each item is
a centred column: 36px icon, 10px gap, 14px/400 title. The supporting sentence is in
the reference markup but `display: none`; it is carried the same way here.

**Decoration suggestions.** Section padding 44px 0 30px over a 1440x304 tinted band.
Wrapper padding 0 80px, 534 tall, two 640 halves. Left: a 174px rail (21px/100 title
above 60x60 blog thumbnails) beside a 450x521 image starting at x=254. Right: a
staggered column — image 450x365 at x=815, caption 18px/300 at x=908, button 45x188
at x=946. Every one of those x-positions is reproduced exactly.

**Footer.** Padding 48px 0 0 on #1f1f1f; container padding 0 81px 64px; middle block
1278x694 holding a 695px menu beside a 482px column; six 229px link columns in a 3x2
grid at x = 81 / 314 / 547 with column heights 260 / 260 / 260 / 372 / 372 / 372;
full-bleed 80px copyright bar on #121212. Column x-positions and heights match the
reference exactly. The newsletter block is `footer-mobile` on the reference — not
part of the desktop footer — and is shown below the lg breakpoint here to match.

**Hero.** 12 slides, same 12 artwork files, same order. `hero-slider__textarea` is
empty on all 12 reference slides: every campaign message is baked into the image.
Georgian lockups are placed over the Turkish ones — 10 right-side, `kalinsta`
dual (left and right), `fitflex` left — matching where the Turkish lockup sits.

## Behaviour across viewports

| Viewport | Reference page width | Georgian page width | Notes |
|---|---|---|---|
| 1440x900 | 1440 | 1440 | block-for-block match, table above |
| 1920x1080 | 2237 (overflows) | 1920 | reference is fixed-width and its rail blocks spill past the viewport; heights unchanged from 1440. Georgian caps the rail at 1440 and does not overflow |
| 2048x1152 | fixed-width, unchanged | 2048 | identical to 1920 on both sides |
| 1024x768 | fixed | fixed 1024 | no horizontal scroll after the decoration fix |
| 768x1024 | fixed | fixed 768 | stacked, no horizontal scroll |
| 390x844 | fixed 390 | fixed 390 | banners within −11 to +32px; see below |

## Enza in the world — the reference's broken map, recovered

`enza-dunya.svg` is served intact (HTTP 200, 202KB, `viewBox="0 0 600 193.5"`) but
carries no width or height attributes, so it has no intrinsic size. The reference's
own stylesheet sizes it `width: 37.0875rem; max-height: 11.95rem` from lg, but an
earlier base rule `.home-in-world__bottom .world-img { width: 100% }` wins, leaving
the element 405px wide with nothing to compute a height from. It renders 405x0 and
the country labels float over empty space.

The intended composition is written out in that same stylesheet and is reproduced
here exactly:

| Element | Reference rule | Built |
|---|---|---|
| wrapper | flex, padding 40px 22px, row + space-evenly from lg | same, 680 tall |
| main column | 405 wide, max-height 37.5rem | 405 x 600 at x=217 |
| map panel | position relative, height 23.0938rem | 405 x 370 |
| map | width 37.0875rem, max-height 11.95rem, left 50%, bottom 0 | 593 x 191, centred, bottom 0 |
| store photo | max-width 25.375rem, max-height 37.5rem | 406 x 600 at x=817 |
| labels | 18 buttons, absolute, per-country rem coordinates, 8/10/12px bold #aaa | same coordinates, Georgian names |

The 18 country names, their coordinates at both breakpoints, and the store
photograph each one swaps in are the reference's own, read out of its stylesheet
and markup. Only the names are localised. The reference opens on its 13th entry and
that behaviour is preserved, so the emphasised country is Türkiye — a one-line
change if the client would rather emphasise Georgia.

## Known differences

**0. Fixed in this pass.** The desktop hero's first slide was leaking its whole
Turkish lockup: the airship wording plus the offer card ran from x=0.60 while the
Georgian panel only covered from x=0.73. The panel width went from 30 to 48, so
the solid edge now lands exactly on 0.60. The woman, the Galata tower and the
airship nose all stay in frame, and no Turkish shows on any desktop slide.

Also fixed: 156 untranslated Turkish strings in the product catalogue (29 feature
values, one subtitle and four colour or spec words inside model names), and a
336px horizontal scroll at 1024 caused by the decoration block's fixed 640px
halves, now expressed as shares of the half so the 1440 geometry is unchanged.

**1. Mobile hero — Turkish small print baked into the artwork.**
Mobile uses the reference's own 662x662 square file per slide, in the reference's
own 334x334 frame. The headline lockup on all 12 is covered by a Georgian panel
placed on the exact area it occupies, and the reference's filled call-to-action
pill on ten of them is replaced by an identically placed Georgian pill — a solid
shape, so nothing is retouched.

What remains is white type sitting directly on the photograph: a
"7 Günde / Hızlı Teslimat" lockup on six slides, a "bonus / Peşin Fiyatına
9 TAKSİT" chip on four, and a line of small print on two. Lifting it needs
inpainting, which was tested with OpenCV Telea and rejected — it smudged the
photography and left letter fragments. These need new artwork; see ASSETS.md for
the per-slide list.

**2. Mobile at 390x844 — copy length.**
The mobile banners now use the reference's real mobile type — 16px/100 titles,
12px/300 body at 16px leading, a 350x280 image frame, 48px section padding — and
sit between -11 and +32px of the reference, down from 109–184. Seven body
paragraphs were also tightened where the Georgian read better short. What is left
is copy that is genuinely longer in Georgian; closing it further would cut meaning.

**3. Rail block width above 1440.**
The reference lets its third-party rail blocks overflow the viewport at 1920 and
above (page scrollWidth 2237 at a 1920 viewport). That is reproduced only up to the
1376px block width; the overflow itself is not reproduced.

## Business logic — verified after the visual work

- 600 products, 601 dimension records, 601 specification records, video on the
  products that have one.
- All four availability states render on `/products`: in stock, made-to-stock
  1–2 months, made-to-order 2–3 months, unavailable.
- `/admin`, `/admin/import` and `/api/admin/import` all return 401 on the live
  deployment.
- 14 key routes return 200; every footer link resolves.
- Production build completes with 600 prerendered product pages and 67 listing pages.

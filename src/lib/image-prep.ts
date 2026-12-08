/**
 * Shrinking a photograph in the browser, before it is uploaded (owner's
 * item 3).
 *
 * MEASURED, and it is the whole reason this file exists: the editorial
 * photographs on the site today weigh **70–95 KB**. A photograph straight off
 * a phone is 3–8 MB — forty to eighty times heavier. Uploading one is slow
 * once, for the owner; serving one is slow for ever, for every visitor on the
 * home page. So the picture is resized here, in the browser, and what travels
 * is already the size the site wants.
 *
 * The decision is a pure function so it can be tested; only the drawing needs
 * a browser.
 */

/** Wider than any slot is drawn, including a 2× retina banner. */
export const MEDIA_TARGET_WIDTH = 1800;

/**
 * What a banner may weigh when it reaches the site.
 *
 * MEASURED on the owner's first real upload: the picture arrived at **1.46 MB
 * for 818×1198**, because the old rule only resized images wider than 2000px
 * and otherwise re-encoded once at a fixed quality — a heavy source with
 * modest dimensions sailed through. The pictures it sits beside weigh 70–95
 * KB, and the slot draws it at about 465×373.
 *
 * So the budget is a SIZE, not a quality setting: keep trying until the file
 * is under it (or until quality would start to show), rather than hoping one
 * pass is enough.
 */
export const MEDIA_BUDGET_BYTES = 300 * 1024;

/**
 * The largest file the store accepts.
 *
 * Declared here as well as in `store/media-store.ts` because that module is
 * `server-only` and this number has to be known in the browser, where the
 * owner can be told WHY a file was refused instead of watching an upload fail.
 * `tests/media.test.ts` asserts the two stay equal.
 */
export const MEDIA_MAX_BYTES = 4 * 1024 * 1024;

/** Below this, resizing costs quality and saves nothing worth having. */
export const MEDIA_SKIP_BYTES = MEDIA_BUDGET_BYTES;

export type ResizePlan =
  | { resize: false; why: string }
  | { resize: true; width: number; height: number; why: string };

/**
 * Whether a chosen file is worth re-encoding, and to what size.
 *
 * A picture is left alone when it is already small, because re-encoding an
 * optimised file makes it worse and the owner would have no way to tell.
 */
export function planResize(input: {
  width: number;
  height: number;
  bytes: number;
  type: string;
}): ResizePlan {
  const { width, height, bytes, type } = input;
  if (width <= 0 || height <= 0) {
    return { resize: false, why: "ზომა უცნობია" };
  }
  // an animated or vector source would lose what makes it itself
  if (!/^image\/(jpeg|png|webp|avif)$/.test(type)) {
    return { resize: false, why: "ეს ფორმატი არ გარდაიქმნება" };
  }
  if (bytes <= MEDIA_SKIP_BYTES && width <= MEDIA_TARGET_WIDTH) {
    return { resize: false, why: "უკვე საკმარისად მსუბუქია" };
  }
  if (width <= MEDIA_TARGET_WIDTH) {
    // same pixels, fewer bytes — a 6 MB 1600px photo is still 6 MB
    return { resize: true, width, height, why: "ხელახალი შეკუმშვა" };
  }
  const scaled = Math.round((height * MEDIA_TARGET_WIDTH) / width);
  return {
    resize: true,
    width: MEDIA_TARGET_WIDTH,
    height: Math.max(1, scaled),
    why: `${width}px → ${MEDIA_TARGET_WIDTH}px`,
  };
}

/**
 * The encodings to try, in order, until one fits the budget.
 *
 * Quality first, because a slightly softer JPEG artefact is invisible on a
 * banner while half the pixels are not. Width comes down only once quality
 * has gone as far as it should — and never below a size the slot still fills
 * on a retina screen.
 */
export type Attempt = { width: number; height: number; quality: number };

export function attempts(width: number, height: number): Attempt[] {
  const fit = (w: number): { width: number; height: number } => {
    const capped = Math.min(width, w);
    return {
      width: capped,
      height: Math.max(1, Math.round((height * capped) / width)),
    };
  };
  const wide = fit(MEDIA_TARGET_WIDTH);
  const mid = fit(1400);
  const small = fit(1100);
  return [
    { ...wide, quality: 0.85 },
    { ...wide, quality: 0.72 },
    { ...wide, quality: 0.62 },
    { ...mid, quality: 0.7 },
    { ...small, quality: 0.68 },
  ].filter((a, i, all) => {
    // A source narrower than a step collapses that step onto the one before
    // it — and then its quality is HIGHER, so it would produce a bigger file
    // from the same pixels. Every attempt has to be a step down from the last
    // one at that width, or it is not worth the owner's time.
    const earlier = all.slice(0, i).filter((b) => b.width === a.width);
    return earlier.every((b) => a.quality < b.quality);
  });
}

export type Prepared = {
  file: File;
  before: number;
  after: number;
  note: string;
};

/**
 * Returns the file to upload: the original, or a smaller WebP of it.
 *
 * Every failure path returns the ORIGINAL file rather than throwing. A
 * browser that cannot decode the image, or refuses the canvas, must still be
 * able to upload — a slow upload is a far better outcome than an owner who
 * cannot replace a picture at all.
 */
/**
 * Encodes one attempt, in a format the browser can actually produce.
 *
 * 🔴 FOUND IN THE OWNER'S OWN UPLOAD, not in a test: the file stored for the
 * banner began with the bytes `\x89PNG` while being named `.webp` and served
 * as `image/webp`. `canvas.toBlob(…, "image/webp", q)` falls back to PNG when
 * the browser cannot encode WebP — and PNG is LOSSLESS, so the quality
 * argument does nothing and the whole ladder below was walking down steps
 * that changed nothing. That is why the picture stayed heavy.
 *
 * JPEG is honoured by every browser, so it is the fallback. The caller must
 * use `blob.type` for the name and the upload's content type — the format is
 * whatever came back, not whatever was asked for.
 */
async function encodeAttempt(canvas: HTMLCanvasElement, quality: number): Promise<Blob | null> {
  const toBlob = (type: string) =>
    new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, type, quality));

  const webp = await toBlob("image/webp");
  if (webp && webp.type === "image/webp") return webp;

  const jpeg = await toBlob("image/jpeg");
  if (jpeg && jpeg.type === "image/jpeg") return jpeg;

  // neither was honoured: keep whatever the canvas gave rather than nothing
  return webp ?? jpeg;
}

/** The file extension for what the canvas actually produced. */
export function extensionFor(type: string): string {
  const sub = type.split("/")[1] ?? "";
  if (sub === "jpeg") return "jpg";
  return /^[a-z0-9]{2,5}$/.test(sub) ? sub : "jpg";
}

export async function prepareImage(file: File): Promise<Prepared> {
  const unchanged = (note: string): Prepared => ({
    file, before: file.size, after: file.size, note,
  });
  if (typeof document === "undefined" || typeof createImageBitmap !== "function") {
    return unchanged("ბრაუზერი ვერ ამცირებს");
  }

  let bitmap: ImageBitmap;
  try {
    bitmap = await createImageBitmap(file);
  } catch {
    return unchanged("ვერ წაიკითხა — იტვირთება როგორც არის");
  }

  try {
    const plan = planResize({
      width: bitmap.width, height: bitmap.height, bytes: file.size, type: file.type,
    });
    if (!plan.resize) return unchanged(plan.why);

    const canvas = document.createElement("canvas");
    const ctx = canvas.getContext("2d");
    if (!ctx) return unchanged("canvas მიუწვდომელია");

    /**
     * Try harder until it fits the budget.
     *
     * One pass at a fixed quality is what let a 1.46 MB banner through. Each
     * attempt that comes back smaller is kept, so even a picture that never
     * reaches the budget leaves as the lightest version we managed.
     */
    let best: { blob: Blob; attempt: Attempt } | null = null;
    for (const attempt of attempts(bitmap.width, bitmap.height)) {
      canvas.width = attempt.width;
      canvas.height = attempt.height;
      ctx.drawImage(bitmap, 0, 0, attempt.width, attempt.height);
      const blob = await encodeAttempt(canvas, attempt.quality);
      if (!blob || blob.size === 0) continue;
      if (!best || blob.size < best.blob.size) best = { blob, attempt };
      if (blob.size <= MEDIA_BUDGET_BYTES) break;
    }

    if (!best) return unchanged("შეკუმშვა ვერ მოხერხდა");
    // a conversion that made the file bigger is a conversion worth discarding
    if (best.blob.size >= file.size) return unchanged("ორიგინალი უფრო მსუბუქია");

    const name = `${file.name.replace(/\.[^.]+$/, "")}.${extensionFor(best.blob.type)}`;
    const sized = best.attempt.width < bitmap.width
      ? `${bitmap.width}px → ${best.attempt.width}px`
      : "ხელახალი შეკუმშვა";
    return {
      file: new File([best.blob], name, { type: best.blob.type || "image/jpeg" }),
      before: file.size,
      after: best.blob.size,
      note: best.blob.size <= MEDIA_BUDGET_BYTES ? sized : `${sized} (ზღვარს ვერ ჩაეტია)`,
    };
  } catch {
    return unchanged("შეკუმშვა ვერ მოხერხდა");
  } finally {
    bitmap.close?.();
  }
}

/** „2,4 MB → 180 KB" — what the admin sees while it happens. */
export function describeSaving(before: number, after: number): string {
  const kb = (n: number) =>
    n >= 1024 * 1024 ? `${(n / 1024 / 1024).toFixed(1)} MB` : `${Math.round(n / 1024)} KB`;
  if (after >= before) return kb(before);
  return `${kb(before)} → ${kb(after)}`;
}

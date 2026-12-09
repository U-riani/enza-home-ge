"use client";
import { useState } from "react";
import { AdminIcon } from "./primitives";

/** No image optimization proxy: the catalogue already permits remote image URLs. */
export function ProductThumbnail({ src, large = false }: { src?: string | null; large?: boolean }) {
  const [failed, setFailed] = useState<string | null>(null);
  const allowed = src && (/^https?:\/\//i.test(src) || (/^\/(?!\/)/.test(src)));
  return <span className={`ad-product-thumb${large ? " ad-product-thumb-large" : ""}`}>
    {allowed && failed !== src ? (
      // eslint-disable-next-line @next/next/no-img-element -- admin preview
      <img src={src!} alt="" loading="lazy" decoding="async" onError={() => setFailed(src!)} />
    ) : <AdminIcon name="package" width={large ? 34 : 22} height={large ? 34 : 22}/>}
  </span>;
}

import loader from "@/lib/image-loader";

let pass = 0, fail = 0;
function eq(label: string, got: string, want: string) {
  if (got === want) { pass++; }
  else { fail++; console.log(`  FAIL ${label}\n       got  ${got}\n       want ${want}`); }
}

const mn = "https://p1-img-yatas.mncdn.com/mnresize/2000/3000/309662_d_image_400.jpg?v=1779257408596";
eq("mncdn 414", loader({ src: mn, width: 414 }),
   "https://p1-img-yatas.mncdn.com/mnresize/414/621/309662_d_image_400.jpg?v=1779257408596");
eq("mncdn 1080", loader({ src: mn, width: 1080 }),
   "https://p1-img-yatas.mncdn.com/mnresize/1080/1620/309662_d_image_400.jpg?v=1779257408596");
eq("mncdn never upscales", loader({ src: mn, width: 3840 }),
   "https://p1-img-yatas.mncdn.com/mnresize/2000/3000/309662_d_image_400.jpg?v=1779257408596");
eq("mncdn tiny clamps to 120", loader({ src: mn, width: 64 }),
   "https://p1-img-yatas.mncdn.com/mnresize/120/180/309662_d_image_400.jpg?v=1779257408596");

const akRaw = "https://akn-enza.a-cdn.akinoncloud.com/products/2026/03/12/6895/f9ec3172.jpg";
eq("akinon small → card", loader({ src: akRaw, width: 414 }),
   "https://akn-enza.a-cdn.akinoncloud.com/products/2026/03/12/6895/f9ec3172_size738x500.jpg");
eq("akinon large → full", loader({ src: akRaw, width: 1200 }),
   "https://akn-enza.a-cdn.akinoncloud.com/products/2026/03/12/6895/f9ec3172_size1684x950.jpg");
eq("akinon downgrades an existing full rendition on a phone",
   loader({ src: "https://akn-enza.a-cdn.akinoncloud.com/products/a/b_size1684x950.jpg", width: 360 }),
   "https://akn-enza.a-cdn.akinoncloud.com/products/a/b_size738x500.jpg");
eq("akinon upgrades a card rendition on a wide screen",
   loader({ src: "https://akn-enza.a-cdn.akinoncloud.com/products/a/b_size738x500.jpg", width: 1920 }),
   "https://akn-enza.a-cdn.akinoncloud.com/products/a/b_size1684x950.jpg");
eq("second akinon host is handled too",
   loader({ src: "https://4c469f.cdn.akinoncloud.com/products/a/b.jpg", width: 400 }),
   "https://4c469f.cdn.akinoncloud.com/products/a/b_size738x500.jpg");

const cms = "https://akn-enza.a-cdn.akinoncloud.com/cms/2024/07/09/3baf0ab8.jpg";
eq("cms images are left alone (no renditions exist)", loader({ src: cms, width: 360 }), cms);
eq("cms stays untouched at any width", loader({ src: cms, width: 1920 }), cms);

eq("local files pass through", loader({ src: "/hero/banner.png", width: 640 }), "/hero/banner.png");
eq("unknown host passes through", loader({ src: "https://example.com/a.jpg", width: 640 }),
   "https://example.com/a.jpg");

console.log(`\n  ${pass} passed, ${fail} failed`);
if (fail) process.exit(1);

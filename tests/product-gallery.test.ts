import assert from "node:assert/strict";
import {galleryDraft,moveGalleryPath,removeGalleryPath,restoreGalleryPath,applyGalleryPreference,type GallerySnapshot} from "../src/lib/product-gallery";
const a="00123/00123_01.webp",b="00123/00123_02.webp",c="00123/00123_03.webp";
const snapshot:GallerySnapshot={product_id:"p",sku:"00123",revision:null,admin_urls:[],source_gallery:[],items:[
  {path:a,kind:"migrated",hidden:false,object_id:"a",object_version:null},
  {path:b,kind:"native",hidden:false,object_id:"b",object_version:null},
  {path:c,kind:"migrated",hidden:true,object_id:"c",object_version:null}
]};
const draft=galleryDraft(snapshot);
assert.deepEqual(draft,{ordered:[a,b],hidden:[c],detach:[]});
assert.deepEqual(moveGalleryPath(draft.ordered,1,0),[b,a]);
assert.deepEqual(moveGalleryPath(draft.ordered,0,-1),[a,b]);
const hidden=removeGalleryPath(draft,snapshot.items[0]);
assert.deepEqual(hidden,{ordered:[b],hidden:[c,a],detach:[]});
const detached=removeGalleryPath(hidden,snapshot.items[1]);
assert.deepEqual(detached,{ordered:[],hidden:[c,a],detach:[b]});
assert.deepEqual(restoreGalleryPath(detached,b),{ordered:[b],hidden:[c,a],detach:[]});
assert.deepEqual(restoreGalleryPath(detached,c),{ordered:[c],hidden:[a],detach:[b]});
const origin="http://127.0.0.1:54321";
const url=(path:string)=>origin+"/storage/v1/object/public/product-images/"+path;
const external="https://example.invalid/external.webp";
const pref={product_id:"p",ordered_paths:[b,a,"00123/00123_99.webp"],hidden_paths:[c]};
assert.deepEqual(applyGalleryPreference([external,url(a),url(b),url(c),url(a)],pref,origin),[url(b),url(a),external]);
assert.deepEqual(applyGalleryPreference([external,url(c)],pref,origin),[external]);
assert.deepEqual(applyGalleryPreference([external,url(a)],undefined,origin),[external,url(a)]);
console.log("Storage gallery draft, ordering, hide/restore, detach and fallback checks passed");

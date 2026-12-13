import assert from "node:assert/strict";
import {resolveProductImages,storageImageIndex,storageImageUrl,imagePreview} from "../src/lib/product-image-storage";
const local="http://127.0.0.1:54321",cloud="https://example.supabase.co";
const path="00123/00123_01.webp",src="https://example.com/old.jpg";
assert.equal(storageImageUrl(local,path),local+"/storage/v1/object/public/product-images/"+path);
assert.equal(storageImageUrl(cloud,path),cloud+"/storage/v1/object/public/product-images/"+path);
assert.equal(storageImageUrl("http://example.com",path),null);
assert.equal(storageImageUrl(local,"../bad.webp"),null);
assert.equal(storageImageUrl(local,"00123/other_01.webp"),null);
const links=storageImageIndex([{product_id:"p",source_url:src,storage_path:path}]);
assert.deepEqual(resolveProductImages([src,"https://example.com/new.jpg",src],links.get("p"),local),[storageImageUrl(local,path),"https://example.com/new.jpg"]);
assert.deepEqual(resolveProductImages([src],links.get("other"),local),[src]);
console.log("Product image storage resolution passed");

assert.deepEqual(imagePreview(src,links.get("p"),local),{sourceUrl:src,previewUrl:storageImageUrl(local,path),storagePath:path});
assert.deepEqual(imagePreview(src,links.get("other"),local),{sourceUrl:src,previewUrl:src,storagePath:null});
assert.deepEqual(imagePreview(src,links.get("p"),undefined),{sourceUrl:src,previewUrl:src,storagePath:null});

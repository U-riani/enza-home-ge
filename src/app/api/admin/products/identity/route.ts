import {NextResponse} from "next/server";
import {requirePermission} from "@/lib/staff-admin";
import {rpcAdmin,ADMIN_CATALOGUE_TAG} from "@/lib/admin-db";
import {revalidateTag} from "next/cache";
import {refreshStorefront} from "@/lib/revalidate";
import {isProductId,isBusinessCode,parseProductCodes,type ProductIdentity} from "@/modules/catalogue/product-identity";
export const runtime="nodejs";
export const dynamic="force-dynamic";
const json=(body:unknown,status=200)=>NextResponse.json(body,{status,headers:{"Cache-Control":"no-store"}});
const invalid=()=>json({error:"არასწორი პროდუქტის კოდები."},400);
function localOnly(){
  const origin=process.env.NEXT_PUBLIC_SUPABASE_URL?.replace(/\/$/,"");
  return origin==="http://127.0.0.1:54321"||origin==="http://localhost:54321";
}
export async function GET(req:Request){
  if(!localOnly())return json({error:"პროდუქტის კოდების ახალი API მხოლოდ ლოკალურადაა დაშვებული."},403);
  const gate=await requirePermission("catalogue.edit");
  if(!gate.ok)return json({error:gate.error},gate.status);
  const params=new URL(req.url).searchParams;
  const id=params.get("product_id"),barcode=params.get("barcode");
  if((id!==null)===(barcode!==null))return invalid();
  if(id!==null&&!isProductId(id)||barcode!==null&&!isBusinessCode(barcode))return invalid();
  try{
    const identity=id!==null?await rpcAdmin<ProductIdentity|null>("read_product_identity",{p_product_id:id}):await rpcAdmin<ProductIdentity|null>("find_product_identity_by_barcode",{p_barcode:barcode});
    return identity?json(identity):json({error:"პროდუქტი ვერ მოიძებნა."},404);
  }catch{return json({error:"პროდუქტის კოდები ვერ ჩაიტვირთა. შეამოწმეთ მიგრაცია 0059."},503);}
}
export async function POST(req:Request){
  if(!localOnly())return json({error:"პროდუქტის კოდების ახალი API მხოლოდ ლოკალურადაა დაშვებული."},403);
  const gate=await requirePermission("catalogue.edit");
  if(!gate.ok)return json({error:gate.error},gate.status);
  if(req.headers.get("x-product-identity")!=="1")return invalid();
  let body;try{body=await req.json();}catch{return invalid();}
  if(!isProductId(body?.product_id))return invalid();
  let expected,codes;try{expected=parseProductCodes(body.expected,{expected:true});codes=parseProductCodes(body.codes);}catch{return invalid();}
  try{
    const identity=await rpcAdmin<ProductIdentity>("update_product_identity",{p_product_id:body.product_id,p_expected:expected,p_codes:codes,p_by:gate.by});
    revalidateTag(ADMIN_CATALOGUE_TAG,{expire:0});
    refreshStorefront();
    return json(identity);
  }catch(err){
    const msg=err instanceof Error?err.message:"";
    if(msg.includes("PRODUCT_NOT_FOUND"))return json({error:"პროდუქტი ვერ მოიძებნა."},404);
    if(msg.includes("BARCODE_IN_USE")||msg.includes("23505"))return json({error:"შტრიხკოდი უკვე გამოიყენება."},409);
    if(msg.includes("PRODUCT_IDENTITY_CONFLICT"))return json({error:"კოდები შეიცვალა. განაახლეთ და სცადეთ თავიდან."},409);
    if(msg.includes("INVALID_PRODUCT_IDENTITY"))return invalid();
    return json({error:"პროდუქტის კოდები ვერ შეინახა."},503);
  }
}

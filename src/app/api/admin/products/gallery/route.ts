import {NextResponse} from "next/server";
import {revalidateTag} from "next/cache";
import {requirePermission} from "@/lib/staff-admin";
import {rpcAdmin,ADMIN_CATALOGUE_TAG} from "@/lib/admin-db";
import {refreshStorefront} from "@/lib/revalidate";
import type {GallerySnapshot} from "@/lib/product-gallery";
export const runtime="nodejs";
export const dynamic="force-dynamic";
const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const json=(body:unknown,status=200)=>NextResponse.json(body,{status});
export async function GET(req:Request){
  const gate=await requirePermission("catalogue.edit");
  if(!gate.ok)return json({error:gate.error},gate.status);
  const id=new URL(req.url).searchParams.get("productId")??"";
  if(!uuid.test(id))return json({error:"არასწორი პროდუქტი."},400);
  try{
    const result=await rpcAdmin<GallerySnapshot|null>("read_product_gallery",{p_product:id});
    return result?json(result):json({error:"პროდუქტი ვერ მოიძებნა."},404);
  }catch{return json({error:"გალერეა ვერ ჩაიტვირთა."},503);}
}
export async function POST(req:Request){
  const gate=await requirePermission("catalogue.edit");
  if(!gate.ok)return json({error:gate.error},gate.status);
  if(req.headers.get("x-product-media")!=="1")return json({error:"არასწორი მოთხოვნა."},400);
  const origin=process.env.NEXT_PUBLIC_SUPABASE_URL?.replace(/\/$/,"");
  if(origin!=="http://127.0.0.1:54321"&&origin!=="http://localhost:54321")return json({error:"გალერეის შეცვლა მხოლოდ ლოკალურ გარემოშია დაშვებული."},403);
  try{
    const body=await req.json();
    const validPaths=(v:unknown)=>Array.isArray(v)&&v.length<=500&&v.every(p=>typeof p==="string"&&p.length<=220);
    if(!body||typeof body.productId!=="string"||!uuid.test(body.productId)||body.expected?.product_id!==body.productId
      ||!Array.isArray(body.expected?.items)||body.expected.items.length>500
      ||!validPaths(body.ordered)||!validPaths(body.hidden)||!validPaths(body.detach))
      return json({error:"არასწორი არჩევანი."},400);
    const result=await rpcAdmin<GallerySnapshot>("save_product_gallery",{p_product:body.productId,p_expected:body.expected,
      p_ordered:body.ordered,p_hidden:body.hidden,p_detach:body.detach,p_by:gate.by});
    revalidateTag(ADMIN_CATALOGUE_TAG,{expire:0});refreshStorefront();
    return json(result);
  }catch{return json({error:"გალერეა ვერ შეინახა. განაახლეთ მონაცემები და გადაამოწმეთ ცვლილებები."},409);}
}

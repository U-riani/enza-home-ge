import {NextResponse} from "next/server";
import {requirePermission} from "@/lib/staff-admin";
import {rpcAdmin} from "@/lib/admin-db";
import type {ComponentReview} from "@/modules/catalogue/composition-review";
import {validateComponents} from "@/modules/catalogue/components";
export const runtime="nodejs";
export const dynamic="force-dynamic";
const json=(body:unknown,status=200)=>NextResponse.json(body,{status});
const validSku=(v:unknown):v is string=>typeof v==="string"&&v.length>0&&v.length<=200&&v===v.trim();
export async function GET(req:Request){
  const gate=await requirePermission("catalogue.edit");
  if(!gate.ok)return json({error:gate.error},gate.status);
  const sku=new URL(req.url).searchParams.get("sku");
  if(!validSku(sku))return json({error:"არასწორი SKU."},400);
  try{
    const review=await rpcAdmin<ComponentReview|null>("read_component_review",{p_sku:sku});
    return review?json(review):json({error:"პროდუქტი ვერ მოიძებნა."},404);
  }catch{return json({error:"ERP შემადგენლობა ვერ ჩაიტვირთა. შეამოწმეთ მიგრაცია 0053."},503);}
}
export async function POST(req:Request){
  const gate=await requirePermission("catalogue.edit");
  if(!gate.ok)return json({error:gate.error},gate.status);
  if(req.headers.get("x-erp-composition")!=="1")return json({error:"არასწორი მოთხოვნა."},400);
  const origin=process.env.NEXT_PUBLIC_SUPABASE_URL?.replace(/\/$/,"");
  if(origin!=="http://127.0.0.1:54321"&&origin!=="http://localhost:54321")return json({error:"დადასტურება მხოლოდ ლოკალურ გარემოშია დაშვებული."},403);
  try{
    const body=await req.json();
    if(!validSku(body?.sku)||!Number.isSafeInteger(body?.expectedVersion)||body.expectedVersion<0||
       !Number.isSafeInteger(body?.expected?.revision)||body.expected.revision<1)return json({error:"არასწორი მონახაზი."},400);
    validateComponents(body.expected.components);
    const review=await rpcAdmin<ComponentReview>("approve_component_composition",{p_sku:body.sku,p_expected:body.expected,p_expected_version:body.expectedVersion,p_by:gate.by});
    return json(review);
  }catch(err){
    const message=err instanceof Error?err.message:"";
    if(message.includes("ERP_SOURCE_NOT_VERIFIED"))return json({error:"ERP წყაროში კომპონენტების არსებობა ჯერ არ არის დადასტურებული."},409);
    if(message.includes("ERP_BARCODE_MISSING"))return json({error:"კომპონენტს შტრიხკოდი არ აქვს."},409);
    return json({error:"დადასტურება ვერ შესრულდა. განაახლეთ და გადაამოწმეთ მონახაზი."},409);
  }
}

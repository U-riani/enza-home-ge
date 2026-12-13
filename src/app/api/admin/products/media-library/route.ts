import {NextResponse} from "next/server";
import {revalidateTag} from "next/cache";
import {requirePermission} from "@/lib/staff-admin";
import {rpcAdmin,ADMIN_CATALOGUE_TAG} from "@/lib/admin-db";
import {refreshStorefront} from "@/lib/revalidate";
import {libraryFilter,validAssignment,type LibraryResult} from "@/lib/product-media-library";
export const runtime="nodejs";
export const dynamic="force-dynamic";
const json=(body:unknown,status=200)=>NextResponse.json(body,{status});
export async function GET(req:Request){
  const gate=await requirePermission("catalogue.edit");
  if(!gate.ok)return json({error:gate.error},gate.status);
  const params=new URL(req.url).searchParams;
  const filters=libraryFilter(params.get("q")??"",params.get("status")??"all",params.get("page"));
  if(!filters)return json({error:"არასწორი ფილტრი."},400);
  try{return json(await rpcAdmin<LibraryResult>("list_product_media_library",filters));}
  catch{return json({error:"მედია ბიბლიოთეკა ვერ ჩაიტვირთა."},503);}
}
export async function POST(req:Request){
  const gate=await requirePermission("catalogue.edit");
  if(!gate.ok)return json({error:gate.error},gate.status);
  if(req.headers.get("x-product-media")!=="1")return json({error:"არასწორი მოთხოვნა."},400);
  // Development-only mutation until cloud rollout is approved.
  const origin=process.env.NEXT_PUBLIC_SUPABASE_URL?.replace(/\/$/,"");
  if(origin!=="http://127.0.0.1:54321"&&origin!=="http://localhost:54321")return json({error:"მიბმა მხოლოდ ლოკალურ გარემოშია დაშვებული."},403);
  try{
    const body=await req.json();
    if(!validAssignment(body?.items))return json({error:"არასწორი არჩევანი."},400);
    const result=await rpcAdmin<{attached:number}>("attach_product_media_library",{p_items:body.items,p_by:gate.by});
    revalidateTag(ADMIN_CATALOGUE_TAG,{expire:0});refreshStorefront();
    return json(result);
  }catch{return json({error:"მიბმა ვერ შესრულდა. განაახლეთ ბიბლიოთეკა და გადაამოწმეთ არჩევანი."},409);}
}

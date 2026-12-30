import {NextResponse} from "next/server";
import {requirePermission} from "@/lib/staff-admin";
import {rpcAdmin,AdminDbError} from "@/lib/admin-db";
import {isBusinessCode} from "@/modules/catalogue/product-identity";
import type {DraftComponent} from "@/modules/catalogue/components";
export const runtime="nodejs";
export const dynamic="force-dynamic";
export async function GET(req:Request){
 const gate=await requirePermission("catalogue.edit");
 if(!gate.ok)return NextResponse.json({error:gate.error},{status:gate.status});
 const origin=process.env.NEXT_PUBLIC_SUPABASE_URL?.replace(/\/$/,"");
 if(origin!=="http://127.0.0.1:54321"&&origin!=="http://localhost:54321")return NextResponse.json({error:"ERP დამატებითი კოდის ახალი ფუნქცია ჯერ მხოლოდ ლოკალურადაა დაშვებული."},{status:403});
 const code=new URL(req.url).searchParams.get("code");
 if(!isBusinessCode(code))return NextResponse.json({error:"მიუთითეთ ზუსტი ERP დამატებითი კოდი."},{status:400});
 try{return NextResponse.json({items:await rpcAdmin<DraftComponent[]>("resolve_erp_secondary_components",{p_code:code})});}
 catch(e){let message=e instanceof AdminDbError?e.message:"ERP ჯგუფი ვერ ჩაიტვირთა.";try{const parsed=JSON.parse(message);if(typeof parsed.message==="string")message=parsed.message;}catch{}return NextResponse.json({error:message},{status:422});}
}

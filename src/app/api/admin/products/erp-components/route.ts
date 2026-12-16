import {NextResponse} from "next/server";
import {requirePermission} from "@/lib/staff-admin";
import {rpcAdmin} from "@/lib/admin-db";
import {parseErpBrowse,type ErpBrowseResult,type ErpPhysicalStock} from "@/modules/catalogue/erp-browser";
export const runtime="nodejs";
export const dynamic="force-dynamic";
const json=(body:unknown,status=200)=>NextResponse.json(body,{status,headers:{"Cache-Control":"no-store"}});
export async function GET(req:Request){
  const gate=await requirePermission("catalogue.edit");
  if(!gate.ok)return json({error:gate.error},gate.status);
  const params=new URL(req.url).searchParams;
  if(params.has("erp_id")){
    const id=params.get("erp_id")??"";
    if(!id||id.length>200||id.trim()!==id)return json({error:"არასწორი ERP ID."},400);
    try{
      const stock=await rpcAdmin<ErpPhysicalStock|null>("read_erp_component_physical_stock",{p_erp_id:id});
      return stock?json(stock):json({error:"კომპონენტი ვერ მოიძებნა."},404);
    }catch{return json({error:"ERP მარაგი ვერ ჩაიტვირთა. შეამოწმეთ მიგრაცია 0057."},503);}
  }
  let filter:ReturnType<typeof parseErpBrowse>;
  try{filter=parseErpBrowse(params);}catch{return json({error:"არასწორი ძიების პარამეტრები."},400);}
  try{return json(await rpcAdmin<ErpBrowseResult>("browse_erp_components",{p_query:filter.query,p_field:filter.field,p_status:filter.status,p_page:filter.page}));}
  catch{return json({error:"ERP კატალოგი ვერ ჩაიტვირთა. შეამოწმეთ მიგრაცია 0057."},503);}
}

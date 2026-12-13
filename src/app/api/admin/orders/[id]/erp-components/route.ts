import { NextResponse } from "next/server";
import { requirePermission } from "@/lib/staff-admin";
import { rpcAdmin } from "@/lib/admin-db";
export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export async function GET(_req: Request,ctx:{params:Promise<{id:string}>}) {
  const gate=await requirePermission("orders.view");
  if(!gate.ok)return NextResponse.json({error:gate.error},{status:gate.status});
  const {id}=await ctx.params;
  if(!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id))
    return NextResponse.json({error:"არასწორი იდენტიფიკატორი."},{status:400});
  try{
    const components=await rpcAdmin("read_order_component_allocations",{p_order:id});
    return NextResponse.json({components});
  }catch(err){
    console.error("[erp-order-components] read failed",err);
    return NextResponse.json({error:"ERP კომპონენტების წაკითხვა ვერ მოხერხდა."},{status:503});
  }
}

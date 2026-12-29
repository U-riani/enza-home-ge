import {redirect} from "next/navigation";
import {identity} from "@/lib/staff-admin";
import {can} from "@/lib/admin-roles";
import {NoPermission} from "@/components/admin/screen";
export const dynamic="force-dynamic";
export default async function AdminProductMaster(){const who=await identity();if(!can(who.role,"catalogue.view"))return <NoPermission/>;redirect("/admin/products?view=import");}

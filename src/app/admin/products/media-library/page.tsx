import Link from "next/link";
import {identity} from "@/lib/staff-admin";
import {can} from "@/lib/admin-roles";
import {NoPermission} from "@/components/admin/screen";
import {AdminCard,AdminPageHeader} from "@/components/admin/ui/primitives";
import {ProductMediaLibrary} from "@/components/admin/ProductMediaLibrary";
export const dynamic="force-dynamic";
export default async function AdminProductMediaLibrary(){
  const who=await identity();
  if(!can(who.role,"catalogue.edit"))return <NoPermission/>;
  return <div className="ad-page">
    <Link href="/admin/products" className="ad-back">პროდუქტების სიაში დაბრუნება</Link>
    <AdminPageHeader title="პროდუქტების მედია ბიბლიოთეკა" description="Supabase Storage — ფოტოები, სტატუსები და SKU-ის მიხედვით მიბმა." actions={<Link href="/admin/products/media-bulk" className="ad-button ad-button-primary">ფოტოების ატვირთვა</Link>}/>
    <AdminCard><ProductMediaLibrary origin={process.env.NEXT_PUBLIC_SUPABASE_URL}/></AdminCard>
  </div>;
}

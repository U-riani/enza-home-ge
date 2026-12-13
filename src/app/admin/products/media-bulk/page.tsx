import Link from "next/link";
import {identity} from "@/lib/staff-admin";
import {can} from "@/lib/admin-roles";
import {NoPermission} from "@/components/admin/screen";
import {AdminCard,AdminPageHeader} from "@/components/admin/ui/primitives";
import {ProductMediaBulk} from "@/components/admin/ProductMediaBulk";
export const dynamic="force-dynamic";
export default async function AdminProductMediaBulk(){
  const who=await identity();
  if(!can(who.role,"catalogue.edit"))return <NoPermission/>;
  return <div className="ad-page">
    <Link href="/admin/products" className="ad-back">პროდუქტების სიაში დაბრუნება</Link>
    <AdminPageHeader title="პროდუქტის ფოტოების ატვირთვა" description="Supabase Storage — SKU-ის მიხედვით ფაილების მომზადება. საცდელი, ლოკალური ფუნქცია." actions={<Link href="/admin/products/media-library" className="ad-button ad-button-secondary">მედია ბიბლიოთეკა</Link>}/>
    <AdminCard><ProductMediaBulk/></AdminCard>
  </div>;
}

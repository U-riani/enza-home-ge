import type { Metadata } from "next";
import { serverT } from "@/lib/locale-server";
import { metaFor } from "@/lib/page-meta";
import { mediaUrl } from "@/lib/media";
import { DELIVERY_POLICY } from "@/data/policies";
import { PolicyPage } from "@/components/layout/PolicyPage";

export const generateMetadata = metaFor({
  title: "მიწოდების პოლიტიკა",
  description:
    "ენზა ჰოუმის მიწოდების პირობები: ვადები მარაგში არსებულ და შეკვეთით ჩამოსატან პროდუქციაზე, ღირებულება, აწყობა და მიღების წესი.",
  path: "/delivery-policy",
});

export default async function DeliveryPolicyPage() {
  const t = await serverT();
  return (
    <PolicyPage
      title={t("მიწოდების პოლიტიკა")}
      intro={t("მიწოდების ვადა დამოკიდებულია იმაზე, პროდუქტი მარაგშია თუ შეკვეთით ჩამოდის. თითოეული პროდუქტის გვერდზე ნახავთ მის მიმდინარე სტატუსსა და სავარაუდო ვადას.")}
      banner={mediaUrl("page.delivery.banner")}
      sections={DELIVERY_POLICY}
    />
  );
}

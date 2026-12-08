import type { Metadata } from "next";
import { serverT } from "@/lib/locale-server";
import { metaFor } from "@/lib/page-meta";
import { mediaUrl } from "@/lib/media";
import { RETURN_POLICY } from "@/data/policies";
import { PolicyPage } from "@/components/layout/PolicyPage";

export const generateMetadata = metaFor({
  title: "დაბრუნების პოლიტიკა",
  description:
    "ენზა ჰოუმის დაბრუნების პირობები: 14-დღიანი ვადა, დაბრუნების პროცესი, თანხის დაბრუნება, გამონაკლისები და გარანტია.",
  path: "/return-policy",
});

export default async function ReturnPolicyPage() {
  const t = await serverT();
  return (
    <PolicyPage
      title={t("დაბრუნების პოლიტიკა")}
      intro={t("გვსურს, შენაძენით კმაყოფილი დარჩეთ. თუ ნივთი არ მოგერგოთ, ქვემოთ აღწერილია, რა ვადაში და რა პირობებით შეგიძლიათ მისი დაბრუნება.")}
      banner={mediaUrl("page.returns.banner")}
      sections={RETURN_POLICY}
    />
  );
}

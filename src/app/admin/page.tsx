import Link from "next/link";
import { ADMIN_DB_READY } from "@/lib/admin-db";
import { read } from "@/lib/admin-read";
import { ReadFailure } from "@/components/admin/ReadFailure";
import { dashboardFigures } from "@/lib/admin-modules";
import { syncHealth } from "@/lib/stock-admin";
import { SyncHealthStrip } from "@/components/admin/SyncHealthStrip";
import { formatDateTime } from "@/lib/format";
import { NoPermission } from "@/components/admin/screen";
import { can, type Permission } from "@/lib/admin-roles";
import { identity } from "@/lib/staff-admin";

/**
 * The landing page's own cards, each with the permission it needs.
 *
 * 🔴 ADDED 2026-11-13, with the owner's narrowing of SALES and VIEWER. Until
 * then this list was unconditional: a salesperson who may not open the price
 * list still landed on a card inviting them to publish prices, and clicking
 * it gave them „you do not have permission" — a panel that offers what it
 * then refuses. The permission is now carried with the card and the card is
 * dropped, exactly as the navigation drops the menu entry.
 */
const SECTIONS: {
  title: string;
  href: string;
  cta: string;
  items: string[];
  permission: Permission;
}[] = [
  {
    title: "მომხმარებლები",
    href: "/admin/customers",
    cta: "მომხმარებლებზე გადასვლა",
    items: ["რეგისტრირებული კლიენტები", "ნომრის დადასტურება", "შეკვეთების ჯამი"],
    permission: "customers.view",
  },
  {
    title: "დაბრუნება და თანხის დაბრუნება",
    href: "/admin/orders",
    cta: "შეკვეთებზე გადასვლა",
    items: ["დაბრუნება პოზიციით და რაოდენობით", "ნაღდი და ბარათის refund", "გადახდილი / დარჩენილი ვალი"],
    permission: "finance.view",
  },
  {
    title: "ცვლილებების ისტორია",
    href: "/admin/history",
    cta: "ისტორიაზე გადასვლა",
    items: ["პროდუქტი და შეკვეთა", "ფასი, მარაგი, კამპანია", "ვინ და როდის"],
    permission: "history.view",
  },
  {
    title: "შეკვეთები",
    href: "/admin/orders",
    cta: "შეკვეთებზე გადასვლა",
    items: ["კლიენტი და ნომრის სტატუსი", "სტატუსის მართვა", "APEX-ის ნომრის მითითება"],
    permission: "orders.view",
  },
  {
    title: "შეკვეთის მოთხოვნები",
    href: "/admin/requests",
    cta: "მოთხოვნებზე გადასვლა",
    items: ["საიტიდან მიღებული მოთხოვნები", "კლიენტის საკონტაქტო", "სტატუსის მართვა"],
    permission: "requests.view",
  },
  {
    title: "პროდუქტების მართვა",
    href: "/admin/product-master",
    cta: "პროდუქტებზე გადასვლა",
    items: ["Excel-ის ატვირთვა", "APEX კოდების შევსება", "ჩატვირთვების ისტორია"],
    permission: "catalogue.view",
  },
  {
    title: "კამპანიები და პარამეტრები",
    href: "/admin/promotions",
    cta: "კამპანიებზე გადასვლა",
    items: ["კამპანიის ტექსტი და ციფრი", "ვადები და განთავსება", "მიწოდების ზღვარი"],
    permission: "promotions.view",
  },
  {
    title: "ფასების მართვა",
    href: "/admin/pricing",
    cta: "ფასებზე გადასვლა",
    items: ["Excel-ის ატვირთვა", "მიმდინარე ფასები", "იმპორტის ისტორია"],
    permission: "pricing.view",
  },
  {
    title: "მარაგი (Live Stock)",
    href: "/admin/stock",
    cta: "მარაგზე გადასვლა",
    items: ["APEX / რეზერვი / ხელმისაწვდომი", "ხელით კორექტირება მიზეზით", "ინტეგრაციის ჟურნალი"],
    permission: "stock.view",
  },
];

export default async function AdminHome() {
  /**
   * §31.17 — the landing page checks too.
   *
   * It was the one screen that trusted the perimeter alone. A session that is
   * "locked" (staff accounts exist and this request has none) must not read
   * the shop's figures, and a role without `orders.view` has no business
   * seeing order and revenue counts on its way past.
   */
  const who = await identity();
  if (who.mode === "locked") return <NoPermission />;
  const may = (p: Permission) => can(who.role, p);

  /**
   * Each figure is read only if this role may see the thing it counts.
   *
   * The restricted roles (owner's instruction, 2026-11-13) may read orders,
   * requests and money and nothing else — so a salesperson's landing page
   * shows two numbers rather than a catalogue total they cannot act on and a
   * price count they may not open.
   */
  const FIGURE_PERMISSIONS: Permission[] = [
    "orders.view", "requests.view", "catalogue.view", "pricing.view", "customers.view",
  ];
  const maySeeFigures = FIGURE_PERMISSIONS.some(may);

  // The figures used to be counted from `src/data/products.ts` — the 600
  // products compiled into the bundle — while the catalogue has 4,355. A
  // dashboard that is wrong on its first line teaches its reader to distrust
  // every screen behind it.
  const figuresRead = ADMIN_DB_READY && maySeeFigures
    ? await read(dashboardFigures(), null)
    : { value: null, error: null };
  // the warehouse strip belongs to the stock module, not to the dashboard
  const health = ADMIN_DB_READY && may("stock.view") ? await syncHealth() : null;
  const figures = figuresRead.value;

  const cards = ([
    {
      label: "კატალოგი",
      permission: "catalogue.view" as Permission,
      value: figures?.products_total ?? 0,
      note: `${figures?.products_visible ?? 0} ხილული`,
    },
    {
      label: "გამოქვეყნებული ფასი",
      permission: "pricing.view" as Permission,
      value: figures?.prices_active ?? 0,
      note: "აქტიური ფასების ვერსიიდან",
    },
    {
      label: "APEX კოდი",
      permission: "catalogue.view" as Permission,
      value: figures?.products_with_apex_code ?? 0,
      note: figures && figures.products_with_apex_code === 0
        ? "ERP-ის ინტეგრაციას ეს სჭირდება"
        : `${figures?.products_total ?? 0}-დან`,
    },
    {
      label: "შეკვეთა",
      permission: "orders.view" as Permission,
      value: figures?.orders_total ?? 0,
      note: `${figures?.orders_new ?? 0} ახალი`,
    },
    {
      label: "მოთხოვნა",
      permission: "requests.view" as Permission,
      value: figures?.requests_total ?? 0,
      note: `${figures?.requests_new ?? 0} ახალი`,
    },
    {
      label: "მომხმარებელი",
      permission: "customers.view" as Permission,
      value: figures?.customers_total ?? 0,
      note: `${figures?.customers_verified ?? 0} დადასტურებული ნომრით`,
    },
  ]).filter((c) => may(c.permission));

  return (
    <div className="space-y-8">
      {/* a dashboard that is wrong on its first line teaches its reader to
          distrust every screen behind it — so it says when it could not read */}
      {figuresRead.error && <ReadFailure what="მაჩვენებლები" error={figuresRead.error} />}

      {cards.length > 0 && (
      <div className="grid gap-4 sm:grid-cols-3">
        {cards.map((c) => (
          <div key={c.label} className="border border-line bg-white p-5">
            <p className="text-[12px] font-light text-black/55">{c.label}</p>
            <p className="mt-1 text-[28px] font-medium leading-9">{c.value}</p>
            <p className="mt-1 text-[11px] font-light text-black/55">{c.note}</p>
          </div>
        ))}
      </div>
      )}

      {health && <SyncHealthStrip health={health} />}

      {may("stock.view") && (
      <div className="border border-line bg-white p-6">
        <h2 className="mb-2 text-[13px] font-semibold uppercase tracking-[0.05em]">
          მარაგი
        </h2>
        <p className="text-[13px] font-light leading-6 text-black/70">
          {figures?.inventory_rows
            ? `${figures.inventory_rows} ჩანაწერი · ბოლო სინქრონიზაცია: ${
                figures.last_apex_sync
                  ? formatDateTime(figures.last_apex_sync)
                  : "ჯერ არ ყოფილა"
              }`
            : "მარაგის ჩანაწერი ჯერ არ არის — ის APEX-ის ინტეგრაციიდან მოვა. საიტი ამ დროისთვის ბოლო ატვირთულ Excel-ს იყენებს."}
        </p>
        <Link href="/admin/stock" className="eh-btn eh-btn--outlined mt-4">მარაგის ნახვა</Link>
      </div>
      )}

      <div className="grid gap-4 sm:grid-cols-3">
        {SECTIONS.filter((s) => may(s.permission)).map((s) => (
          <div key={s.href} className="flex flex-col border border-line bg-white p-6">
            <h2 className="text-[15px] font-semibold">{s.title}</h2>
            <ul className="mt-3 flex-1 space-y-1 text-[12px] font-light text-black/70">
              {s.items.map((i) => <li key={i}>· {i}</li>)}
            </ul>
            <Link href={s.href} className="eh-btn eh-btn--filled mt-5">{s.cta}</Link>
          </div>
        ))}
      </div>

      {may("catalogue.import") && (
      <div className="border border-line bg-white p-6">
        <h2 className="mb-3 text-[13px] font-semibold uppercase tracking-[0.05em]">სამუშაო პროცესი</h2>
        <ol className="space-y-2 text-[13px] font-light leading-6 text-black/75">
          <li>1. აირჩიეთ განყოფილება და ატვირთეთ Excel.</li>
          <li>2. სისტემა შეამოწმებს ფაილს და გაჩვენებთ, ზუსტად რა შეიცვლება.</li>
          <li>3. თუ ყველაფერი სწორია — დააჭირეთ „დადასტურება და გამოქვეყნება“. მხოლოდ ამის შემდეგ განახლდება საიტი.</li>
          <li>4. შეცდომის შემთხვევაში ისტორიიდან შეგიძლიათ წინა ვერსიაზე დაბრუნება.</li>
        </ol>
        <p className="mt-4 border border-line bg-surface p-3 text-[12px] font-light leading-5">
          სამი მონაცემთა წყარო ერთმანეთისგან სრულად დამოუკიდებელია: ფასების ატვირთვა
          მარაგს ვერ შეცვლის, მარაგის ატვირთვა ფასს ვერ შეცვლის, MTS/MTO ვერც ერთს.
        </p>
      </div>
      )}
    </div>
  );
}

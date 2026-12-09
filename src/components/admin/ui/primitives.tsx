import Link from "next/link";
import type { ButtonHTMLAttributes, InputHTMLAttributes, SelectHTMLAttributes, TextareaHTMLAttributes, TableHTMLAttributes, ReactNode, SVGProps } from "react";

export const cx = (...values: (string | false | null | undefined)[]) => values.filter(Boolean).join(" ");
export type AdminTone = "neutral" | "success" | "warning" | "danger" | "info";
export type AdminIconName = "search" | "plus" | "download" | "upload" | "edit" | "trash" | "close" | "left" | "right" | "down" | "refresh" | "filter" | "package" | "check" | "alert";
const paths: Record<AdminIconName, ReactNode> = {
  search: <><circle cx="11" cy="11" r="7"/><path d="m16 16 4 4"/></>,
  plus: <path d="M12 5v14M5 12h14"/>,
  download: <path d="M12 3v12m-5-5 5 5 5-5M4 16v4h16v-4"/>,
  upload: <path d="M12 16V4m-5 5 5-5 5 5M4 16v4h16v-4"/>,
  edit: <path d="m14 5 5 5M4 20l5-1L20 8l-4-4L5 15z"/>,
  trash: <path d="M4 6h16M9 6V3h6v3M6 6l1 15h10l1-15M10 10v7m4-7v7"/>,
  close: <path d="m6 6 12 12M6 18 18 6"/>,
  left: <path d="m15 6-6 6 6 6"/>,
  right: <path d="m9 6 6 6-6 6"/>,
  down: <path d="m6 9 6 6 6-6"/>,
  refresh: <path d="M20 11a8 8 0 1 0-2 6M20 4v7h-7"/>,
  filter: <path d="M4 6h16M7 12h10m-7 6h4"/>,
  package: <><path d="m3 7 9-4 9 4v10l-9 4-9-4zM3 7l9 4 9-4m-9 4v10"/></>,
  check: <path d="m5 12 4 4L19 6"/>,
  alert: <><path d="m12 3 10 18H2zM12 9v5"/><circle cx="12" cy="17" r=".5"/></>,
};
export function AdminIcon({ name, ...props }: SVGProps<SVGSVGElement> & { name: AdminIconName }) {
  return <svg {...props} aria-hidden="true" focusable="false" width={props.width ?? 18} height={props.height ?? 18} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round">{paths[name]}</svg>;
}

type Variant = "primary" | "secondary" | "ghost" | "danger";
export function AdminButton({ variant = "secondary", icon, iconOnly = false, className, type = "button", children, ...props }: ButtonHTMLAttributes<HTMLButtonElement> & { variant?: Variant; icon?: AdminIconName; iconOnly?: boolean }) {
  return <button {...props} type={type} className={cx("ad-button", "ad-button-" + variant, iconOnly && "ad-button-icon", className)}>{icon && <AdminIcon name={icon}/>}{children}</button>;
}
export function AdminPageHeader({ title, description, actions }: { title: string; description?: ReactNode; actions?: ReactNode }) {
  return <header className="ad-head"><div><h1>{title}</h1>{description && <div className="ad-lead">{description}</div>}</div>{actions && <div className="ad-actions">{actions}</div>}</header>;
}
export function AdminCard({ title, children, className }: { title?: string; children: ReactNode; className?: string }) {
  return <section className={cx("ad-card", className)}>{title && <h2 className="ad-card-title">{title}</h2>}{children}</section>;
}
export function AdminToolbar({ children }: { children: ReactNode }) { return <div className="ad-toolbar">{children}</div>; }

type Field = { label: string; id: string; hint?: string; error?: string; className?: string };
function FieldLayout({ label, id, hint, error, className, children }: Field & { children: ReactNode }) {
  return <div className={cx("ad-field", className)}><label className="ad-label" htmlFor={id}>{label}</label>{children}{hint && <span className="ad-hint" id={id + "-hint"}>{hint}</span>}{error && <span className="ad-field-error" id={id + "-error"}>{error}</span>}</div>;
}
const descriptionIds = (id: string, hint?: string, error?: string, extra?: string) => [hint && id + "-hint", error && id + "-error", extra].filter(Boolean).join(" ") || undefined;
export function AdminInput({ label, id, hint, error, className, ...props }: Field & Omit<InputHTMLAttributes<HTMLInputElement>, "id">) {
  return <FieldLayout {...{ label, id, hint, error, className }}><input {...props} id={id} className="ad-control" aria-invalid={error ? true : props["aria-invalid"]} aria-describedby={descriptionIds(id, hint, error, props["aria-describedby"])}/></FieldLayout>;
}
export function AdminSelect({ label, id, hint, error, className, children, ...props }: Field & Omit<SelectHTMLAttributes<HTMLSelectElement>, "id">) {
  return <FieldLayout {...{ label, id, hint, error, className }}><select {...props} id={id} className="ad-control" aria-invalid={error ? true : props["aria-invalid"]} aria-describedby={descriptionIds(id, hint, error, props["aria-describedby"])}>{children}</select></FieldLayout>;
}
export function AdminTextarea({ label, id, hint, error, className, ...props }: Field & Omit<TextareaHTMLAttributes<HTMLTextAreaElement>, "id">) {
  return <FieldLayout {...{ label, id, hint, error, className }}><textarea {...props} id={id} className="ad-control" aria-invalid={error ? true : props["aria-invalid"]} aria-describedby={descriptionIds(id, hint, error, props["aria-describedby"])}/></FieldLayout>;
}
export function AdminCheckbox({ label, className, ...props }: Omit<InputHTMLAttributes<HTMLInputElement>, "type"> & { label: ReactNode }) {
  return <label className={cx("ad-checkbox-label", className)}><input {...props} type="checkbox" className="ad-check"/><span>{label}</span></label>;
}
export function AdminSearch({ label = "ძიება", className, ...props }: Omit<InputHTMLAttributes<HTMLInputElement>, "type"> & { label?: string }) {
  return <div className="ad-search"><AdminIcon name="search"/><input {...props} type="search" className={cx("ad-control", className)} aria-label={props["aria-label"] ?? label}/></div>;
}
export function AdminStatus({ tone = "neutral", children }: { tone?: AdminTone; children: ReactNode }) {
  return <span className={"ad-status ad-status-" + tone}>{children}</span>;
}
export function AdminStats({ items }: { items: { label: string; value: ReactNode; icon?: AdminIconName }[] }) {
  return <div className="ad-stats">{items.map(item => <AdminCard key={item.label}><div className="ad-toolbar"><span className="ad-stat-label">{item.label}</span>{item.icon && <AdminIcon name={item.icon}/>}</div><div className="ad-stat-value">{item.value}</div></AdminCard>)}</div>;
}
export function AdminTable({ children, label, className, ...props }: TableHTMLAttributes<HTMLTableElement> & { label: string }) {
  return <div className="ad-table-frame"><div className="ad-table-scroll" tabIndex={0} role="region" aria-label={label}><table {...props} aria-label={label} className={cx("ad-table", className)}>{children}</table></div></div>;
}
export function AdminPagination({ page, pages, previousHref, nextHref, summary }: { page: number; pages: number; previousHref?: string; nextHref?: string; summary?: ReactNode }) {
  return <nav className="ad-pagination" aria-label="გვერდების ნავიგაცია"><span>{summary ?? ("გვერდი " + page + " / " + pages)}</span><div className="ad-actions">
    {previousHref ? <Link href={previousHref} className="ad-button ad-button-secondary"><AdminIcon name="left"/>წინა</Link> : <AdminButton disabled icon="left">წინა</AdminButton>}
    <span aria-current="page">{page} / {pages}</span>
    {nextHref ? <Link href={nextHref} className="ad-button ad-button-secondary">შემდეგი<AdminIcon name="right"/></Link> : <AdminButton disabled>შემდეგი<AdminIcon name="right"/></AdminButton>}
  </div></nav>;
}
export function AdminEmpty({ title, description, action, icon = "package" }: { title: string; description?: ReactNode; action?: ReactNode; icon?: AdminIconName }) {
  return <AdminCard><div className="ad-empty"><AdminIcon name={icon} width={32} height={32}/><strong>{title}</strong>{description && <span>{description}</span>}{action}</div></AdminCard>;
}
export function AdminAlert({ tone = "info", children }: { tone?: Exclude<AdminTone,"neutral">; children: ReactNode }) {
  return <div className={"ad-alert ad-alert-" + tone} role={tone === "danger" ? "alert" : "status"}>{children}</div>;
}
export function AdminSkeleton({ rows = 4 }: { rows?: number }) {
  return <div aria-busy="true" role="status" aria-label="იტვირთება" className="grid gap-3">{Array.from({length:rows}, (_,i) => <span key={i} aria-hidden="true" className="ad-skeleton h-10"/>)}</div>;
}

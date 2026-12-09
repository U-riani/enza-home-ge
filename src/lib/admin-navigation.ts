import { NAV, can, type NavGroupId, type Role } from "./admin-roles";

export type AdminNavGroup = {
  id: NavGroupId;
  label: string;
  links: { href: string; label: string }[];
};

/** Filter on the server before passing the navigation to the client. */
export function adminNavigation(role: Role): AdminNavGroup[] {
  return NAV.map((group) => ({
    id: group.id,
    label: group.label,
    links: group.links
      .filter(([, , permission]) => can(role, permission))
      .map(([href, label]) => ({ href, label })),
  })).filter((group) => group.links.length > 0);
}

/** The most specific visible link wins; the overview is an exact match only. */
export function activeAdminHref(pathname: string, groups: readonly AdminNavGroup[]): string | null {
  const path = pathname.replace(/\/+$/, "") || "/";
  let active: string | null = null;
  for (const group of groups) {
    for (const { href } of group.links) {
      if (path === href || (href !== "/admin" && path.startsWith(href + "/"))) {
        if (!active || href.length > active.length) active = href;
      }
    }
  }
  return active;
}

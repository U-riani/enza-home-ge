import type { Store } from "@/data/site";

/**
 * What the site tells a search engine about itself, in Schema.org terms.
 *
 * The whole catalogue carried exactly ONE structured-data block — the Product
 * on a product page — so a crawler could read a pillow but not the shop: no
 * organisation, no site, no breadcrumbs, and no branch, although there is a
 * real one in Tbilisi.
 *
 * THE RULE HERE IS THE SAME AS EVERYWHERE ELSE IN THIS PROJECT: a field is
 * emitted only when a real value backs it. Google will happily accept
 * `aggregateRating`, `priceValidUntil`, a `gtin` or a `sameAs` — and every one
 * of those would be invented:
 *
 *   · there are no reviews, so there is no rating;
 *   · the published price list carries no expiry date;
 *   · our `sku` is a 6–8 digit internal code, not a GTIN;
 *   · the footer's social links point at instagram.com and facebook.com
 *     THEMSELVES, not at Enza Georgia's accounts, so `sameAs` would send a
 *     crawler to someone else's front page as if it were ours;
 *   · the brand assets are unauthorised (ASSETS.md), so there is no logo this
 *     site may claim as its own.
 *
 * Each of those is left out rather than filled in. A missing recommended field
 * costs a warning in a testing tool; a fabricated one is a lie published on
 * our behalf.
 */

export type Crumb = { label: string; href?: string };

/** The shop itself. */
export function organizationLd(siteUrl: string, name: string) {
  return {
    "@type": "Organization",
    "@id": `${siteUrl}/#organization`,
    name,
    url: siteUrl,
  };
}

/**
 * The site, and the fact that it can be searched.
 *
 * `SearchAction` is only claimed because `/search?q=` genuinely answers.
 */
export function websiteLd(siteUrl: string, name: string) {
  return {
    "@type": "WebSite",
    "@id": `${siteUrl}/#website`,
    url: siteUrl,
    name,
    inLanguage: "ka-GE",
    publisher: { "@id": `${siteUrl}/#organization` },
    potentialAction: {
      "@type": "SearchAction",
      target: {
        "@type": "EntryPoint",
        urlTemplate: `${siteUrl}/search?q={search_term_string}`,
      },
      "query-input": "required name=search_term_string",
    },
  };
}

/**
 * The trail the customer can see, said again for a crawler.
 *
 * A crumb with no href is the current page and still gets a position — the
 * list has to be complete or the hierarchy it describes is wrong.
 */
export function breadcrumbLd(siteUrl: string, trail: Crumb[]) {
  const items = [{ label: "მთავარი", href: "/" }, ...trail];
  return {
    "@type": "BreadcrumbList",
    itemListElement: items.map((c, i) => ({
      "@type": "ListItem",
      position: i + 1,
      name: c.label,
      ...(c.href ? { item: absolute(siteUrl, c.href) } : {}),
    })),
  };
}

/**
 * A branch, for local search.
 *
 * Only a real one. `/stores` deliberately carries two slots whose address,
 * phone and hours all read „დასაზუსტებელია" until the franchise fills them in;
 * publishing those would put "to be confirmed" into Google's map data.
 */
export function storeLd(siteUrl: string, store: Store) {
  if (store.placeholder) return null;
  const hours = openingHours(store.hours);
  return {
    "@type": "FurnitureStore",
    "@id": `${siteUrl}/stores#${store.id}`,
    name: store.name,
    url: `${siteUrl}/stores`,
    telephone: store.phone,
    address: {
      "@type": "PostalAddress",
      streetAddress: store.address,
      addressLocality: store.city,
      addressCountry: "GE",
    },
    geo: { "@type": "GeoCoordinates", latitude: store.lat, longitude: store.lng },
    parentOrganization: { "@id": `${siteUrl}/#organization` },
    ...(hours ? { openingHours: hours } : {}),
  };
}

/**
 * „ორშ.–კვ. 10:00–21:00" as Schema.org writes it.
 *
 * Parsed rather than written out, so that editing the Georgian string is not
 * silently ignored here — and when it cannot be parsed the field is omitted
 * instead of guessed.
 */
export function openingHours(text: string): string | null {
  const times = text.match(/(\d{1,2}:\d{2})\s*[–-]\s*(\d{1,2}:\d{2})/);
  if (!times) return null;
  const DAYS: [RegExp, string][] = [
    [/ორშ/, "Mo"], [/სამ/, "Tu"], [/ოთხ/, "We"], [/ხუთ/, "Th"],
    [/პარ/, "Fr"], [/შაბ/, "Sa"], [/კვ/, "Su"],
  ];
  const before = text.slice(0, times.index ?? 0);
  const found = DAYS.filter(([re]) => re.test(before)).map(([, code]) => code);
  if (found.length === 0) return null;
  const span = found.length === 1 ? found[0] : `${found[0]}-${found[found.length - 1]}`;
  return `${span} ${times[1]}-${times[2]}`;
}

/** Wraps blocks as one graph, which is how several types share one page. */
export function graph(...blocks: (object | null)[]) {
  return { "@context": "https://schema.org", "@graph": blocks.filter(Boolean) };
}

function absolute(siteUrl: string, href: string): string {
  return href.startsWith("http") ? href : `${siteUrl}${href.startsWith("/") ? "" : "/"}${href}`;
}

/**
 * The vocabulary of a sales request: statuses, labels and shapes.
 *
 * Split from `requests.ts` because that module is `server-only` — it holds the
 * service-role key path. The admin table is a client component and needs the
 * status list, and importing it from the server module would have dragged the
 * whole thing into the browser bundle (the build refuses, which is how this was
 * caught). Nothing here touches the database.
 */

export const REQUEST_STATUSES = [
  "NEW", "CONTACTED", "CUSTOMER_INTERESTED", "ORDERED_FROM_VENDOR",
  "ARRIVED", "COMPLETED", "CANCELLED",
] as const;
export type RequestStatus = (typeof REQUEST_STATUSES)[number];

/** Georgian labels, in the order the sales team moves through them. */
export const STATUS_LABEL: Record<RequestStatus, string> = {
  NEW: "ახალი",
  CONTACTED: "დაუკავშირდნენ",
  CUSTOMER_INTERESTED: "დაინტერესებულია",
  ORDERED_FROM_VENDOR: "შეკვეთილია მომწოდებელთან",
  ARRIVED: "ჩამოვიდა",
  COMPLETED: "დასრულდა",
  CANCELLED: "გაუქმდა",
};

export type RequestItem = {
  sku: string;
  name: string;
  quantity: number;
  color?: string | null;
  /** price as the customer saw it, or null when none was published */
  unitPrice: number | null;
  url?: string | null;
};

export type SalesRequestInput = {
  kind: "PRODUCT" | "CART";
  productId?: string | null;
  items: RequestItem[];
  fullName: string;
  phone: string;
  email?: string;
  comment?: string;
  availabilityState?: string | null;
  leadTime?: string | null;
  priceKnown: boolean;
  totalPrice?: number | null;
  sourceUrl?: string | null;
};

export type SalesRequest = SalesRequestInput & {
  id: string;
  reference: string;
  status: RequestStatus;
  createdAt: string;
  updatedAt: string;
  assignedTo: string | null;
  salesComment: string | null;
  phoneVerifiedAt: string | null;
};

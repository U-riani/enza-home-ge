/**
 * The sync's vocabulary, in Georgian.
 *
 * Kept in its own data-free module because both the API route (server) and
 * the stock screen (client) read it — the same split the catalogue types and
 * the order statuses already needed.
 */

/** Why one feed row was not applied (§17). */
export const FEED_PROBLEMS: Record<string, string> = {
  NO_PRODUCT_CODE: "პროდუქტის კოდი ცარიელია",
  NO_WAREHOUSE_CODE: "საწყობის კოდი ცარიელია",
  BAD_QUANTITY: "რაოდენობა ვერ წაიკითხა (მთელი რიცხვი უნდა იყოს)",
  DUPLICATE_ROW: "იგივე პროდუქტი და საწყობი ფაილში მეორდება — ბოლო ხაზი ჩაითვალა",
  UNKNOWN_PRODUCT: "ამ APEX კოდის პროდუქტი საიტზე არ არის",
  UNKNOWN_WAREHOUSE: "ამ კოდის საწყობი საიტზე არ არის",
};

/** Why a pending hold may not be released yet (§15.3). */
export const RELEASE_BLOCKERS: Record<string, string> = {
  ORDER_NOT_IN_APEX: "შეკვეთა ჯერ APEX-ში არ არის შექმნილი",
  NO_BASELINE: "დაჯავშნის მომენტის APEX რაოდენობა ჩაწერილი არ არის",
  NO_INVENTORY_ROW: "ამ პროდუქტს ამ საწყობში მარაგის ჩანაწერი არ აქვს",
  APEX_HAS_NOT_DROPPED: "APEX-ის მარაგი ჯერ არ შემცირდა",
};

/** The database's refusals for the whole operation. */
export const SYNC_MESSAGES: Record<string, string> = {
  FEED_NOT_AN_ARRAY: "ფაილი ვერ წაიკითხა.",
  FEED_EMPTY: "ფაილში ერთი ხაზიც არ არის.",
  NO_RESERVATIONS: "აირჩიეთ ერთი ჯავშანი მაინც.",
  RESERVATION_NOT_PENDING:
    "არჩეული ჯავშნებიდან ერთი მაინც აღარ ელოდება APEX-ის ჩამოჭრას — განაახლეთ გვერდი.",
  NOT_RELEASABLE:
    "ჯავშნის გათავისუფლებისთვის მტკიცებულება არ არის: საჭიროა APEX-ში შექმნილი შეკვეთა და " +
    "APEX-ის მარაგის შემცირება დაჯავშნილი რაოდენობით.",
};

export const SYNC_STATUS_LABEL: Record<string, string> = {
  DRY_RUN: "სიმულაცია",
  RUNNING: "მიმდინარეობს",
  SUCCESS: "წარმატება",
  PARTIAL: "ნაწილობრივ",
  FAILED: "ჩავარდა",
};

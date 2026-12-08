/**
 * What a website setting is allowed to hold (§46).
 *
 * The admin editor used to strip every character that was not a digit, and
 * the API route turned every value into a number. That was right while the
 * only settings were the delivery threshold and the delivery fee — both are
 * read back as `numeric` in SQL, so a word saved into one would raise inside
 * `place_order` and take the checkout down.
 *
 * §29 needs the opposite: a sentence. So which keys hold text is DECLARED
 * here rather than guessed from what was typed — a wrong guess on a money
 * figure is a broken checkout, and nothing about an admin's keystrokes should
 * decide it.
 */

/** Keys whose value is a sentence. Everything else is a non-negative number. */
export const TEXT_SETTINGS: readonly string[] = [
  "stock.out_of_stock_label",
  "stock.out_of_stock_note",
  "stock.out_of_stock_short",
];

export function isTextSetting(key: string): boolean {
  return TEXT_SETTINGS.includes(key);
}

/** Long enough to be a sentence, short enough to fit a buy box. */
export const TEXT_SETTING_MAX = 160;

/**
 * Keys that are on or off, stored as 1 or 0.
 *
 * A number field would accept „2", and a free number is a poor way to ask
 * „should this shop take cards". Declaring them makes the admin render a
 * proper switch and makes the server refuse anything else.
 */
export const SWITCH_SETTINGS: readonly string[] = ["payment.card_enabled"];

export function isSwitchSetting(key: string): boolean {
  return SWITCH_SETTINGS.includes(key);
}

export type SettingCheck =
  | { ok: true; value: string | number }
  | { ok: false; error: string };

/**
 * Validates one edit before it reaches the database.
 *
 * A text setting may not be emptied: the storefront falls back to its own
 * default for a blank value, so saving one would look like a change and do
 * nothing. Better to refuse and say so.
 */
export function validateSetting(key: string, raw: unknown): SettingCheck {
  const text = String(raw ?? "").replace(/\s+/g, " ").trim();

  if (isTextSetting(key)) {
    if (text.length < 2) {
      return { ok: false, error: "ტექსტი ძალიან მოკლეა." };
    }
    if (text.length > TEXT_SETTING_MAX) {
      return { ok: false, error: `ტექსტი ${TEXT_SETTING_MAX} სიმბოლოზე გრძელია.` };
    }
    return { ok: true, value: text };
  }

  if (isSwitchSetting(key)) {
    // only the two values that mean anything; „2" would read as on and is
    // more likely a typo than an intention
    if (text !== "0" && text !== "1") {
      return { ok: false, error: "მნიშვნელობა 0 ან 1 უნდა იყოს." };
    }
    return { ok: true, value: Number(text) };
  }

  const num = Number(text);
  if (!text || !Number.isFinite(num) || num < 0) {
    return { ok: false, error: "მნიშვნელობა რიცხვი უნდა იყოს." };
  }
  return { ok: true, value: num };
}

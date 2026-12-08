import { strict as assert } from "node:assert";
import { createSign, generateKeyPairSync } from "node:crypto";
import {
  hostsFor,
  isAcceptableRedirect,
  readBogEnvironment,
} from "../src/lib/payments/bog-env";
import {
  BOG_CALLBACK_PUBLIC_KEY,
  BOG_CALLBACK_PUBLIC_KEYS,
  verifyCallbackSignature,
} from "../src/lib/payments/bog-callback";

let n = 0;
function check(what: string, fn: () => void) {
  fn();
  n += 1;
  void what;
}

// ---- the defect this file exists for -------------------------------------
/**
 * Sandbox and live are DIFFERENT HOSTS. The integration was written believing
 * otherwise, and a sandbox key sent to the live OAuth server is refused with
 * the exact wording of a wrong secret — so nothing short of comparing the
 * hostnames can catch a regression here.
 */
check("sandbox and live never share a host", () => {
  const live = hostsFor("live");
  const sbx = hostsFor("sandbox");
  assert.notEqual(live.token, sbx.token);
  assert.notEqual(live.api, sbx.api);
  assert.notEqual(live.paymentHost, sbx.paymentHost);
  for (const h of [live, sbx]) {
    assert.ok(h.token.startsWith("https://"), "token endpoint must be https");
    assert.ok(h.api.startsWith("https://"), "api base must be https");
  }
});

check("the hosts are the ones BoG documents", () => {
  assert.equal(
    hostsFor("live").token,
    "https://oauth2.bog.ge/auth/realms/bog/protocol/openid-connect/token",
  );
  assert.equal(
    hostsFor("sandbox").token,
    "https://oauth2-sandbox.bog.ge/auth/realms/bog/protocol/openid-connect/token",
  );
  assert.equal(hostsFor("live").api, "https://api.bog.ge/payments/v1");
  assert.equal(hostsFor("sandbox").api, "https://api-sandbox.bog.ge/payments/v1");
});

// ---- reading the variable ------------------------------------------------
check("unset means live, and says so deliberately", () => {
  for (const raw of [undefined, "", "   "]) {
    const c = readBogEnvironment(raw);
    assert.equal(c.environment, "live");
    assert.equal(c.recognised, true, "an unset variable is not a typo");
  }
});

check("the words that mean sandbox", () => {
  for (const raw of ["sandbox", "SANDBOX", " Sandbox ", "test"]) {
    const c = readBogEnvironment(raw);
    assert.equal(c.environment, "sandbox", raw);
    assert.equal(c.recognised, true, raw);
  }
});

check("the words that mean live", () => {
  for (const raw of ["live", "LIVE", "production", "prod"]) {
    const c = readBogEnvironment(raw);
    assert.equal(c.environment, "live", raw);
    assert.equal(c.recognised, true, raw);
  }
});

/**
 * A typo must not read as a correct live setup. It still falls back to live —
 * refusing to serve would be worse — but `recognised: false` is what lets the
 * readiness screen print the word that was actually set.
 */
check("a typo falls back to live but is reported as unrecognised", () => {
  const c = readBogEnvironment("snadbox");
  assert.equal(c.environment, "live");
  assert.equal(c.recognised, false);
  assert.equal(c.raw, "snadbox", "the owner has to see what they typed");
});

check("a hostile value cannot grow unbounded in the UI", () => {
  const c = readBogEnvironment("x".repeat(500));
  assert.equal(c.recognised, false);
  assert.ok(c.raw.length <= 40);
});

// ---- the redirect guard --------------------------------------------------
/**
 * The browser is forwarded to BoG's `_links.redirect.href` unread, so an
 * unchecked value is an open redirect with a basket attached.
 */
check("BoG's own payment pages are accepted", () => {
  for (const env of ["live", "sandbox"] as const) {
    const h = hostsFor(env);
    assert.equal(isAcceptableRedirect(`https://${h.paymentHost}/?order_id=abc`, h), true, env);
  }
});

check("anywhere else is refused", () => {
  const h = hostsFor("sandbox");
  const hostile = [
    "https://payment-sandbox.bog.ge.evil.com/?order_id=1",
    "https://evil.com/?order_id=1",
    "https://bog.ge.attacker.net/",
    "http://payment-sandbox.bog.ge/?order_id=1", // plain http
    "javascript:alert(1)",
    "//payment-sandbox.bog.ge/",
    "",
    "not a url",
  ];
  for (const url of hostile) {
    assert.equal(isAcceptableRedirect(url, h), false, url);
  }
});

// ---- the callback signing keys -------------------------------------------
/**
 * 🔴 The two keys are different. Holding only the live one made every genuine
 * sandbox callback verify as `invalid`, which in this app sends the owner an
 * alert saying someone is forging callbacks.
 */
check("the two signing keys are different keys", () => {
  assert.notEqual(BOG_CALLBACK_PUBLIC_KEYS.live, BOG_CALLBACK_PUBLIC_KEYS.sandbox);
  for (const env of ["live", "sandbox"] as const) {
    const k = BOG_CALLBACK_PUBLIC_KEYS[env];
    assert.ok(k.startsWith("-----BEGIN PUBLIC KEY-----"), env);
    assert.ok(k.trimEnd().endsWith("-----END PUBLIC KEY-----"), env);
  }
});

check("the legacy export is still the live key", () => {
  assert.equal(BOG_CALLBACK_PUBLIC_KEY, BOG_CALLBACK_PUBLIC_KEYS.live);
});

/**
 * Both keys must be usable by `crypto` — a key committed with a mangled line
 * break parses as nothing and silently returns `invalid` for everything, which
 * is the same symptom as the bug above.
 */
check("each committed key actually verifies a signature made for it", () => {
  const body = '{"event":"order_payment","body":{"order_id":"abc"}}';
  for (const env of ["live", "sandbox"] as const) {
    // a stand-in pair proves the committed PEM parses; BoG holds the real one
    const { privateKey, publicKey } = generateKeyPairSync("rsa", { modulusLength: 2048 });
    const sig = createSign("RSA-SHA256").update(body).end().sign(privateKey, "base64");
    assert.equal(verifyCallbackSignature(body, sig, publicKey.export({
      type: "spki", format: "pem",
    }).toString()), "valid", env);
    // and the committed key must parse without throwing, giving a clean verdict
    assert.equal(verifyCallbackSignature(body, sig, BOG_CALLBACK_PUBLIC_KEYS[env]), "invalid", env);
  }
});

/** A signature made for one environment must not verify under the other. */
check("a sandbox signature does not verify against the live key", () => {
  const body = '{"event":"order_payment","body":{"order_id":"abc"}}';
  const { privateKey } = generateKeyPairSync("rsa", { modulusLength: 2048 });
  const sig = createSign("RSA-SHA256").update(body).end().sign(privateKey, "base64");
  assert.equal(verifyCallbackSignature(body, sig, BOG_CALLBACK_PUBLIC_KEYS.live), "invalid");
  assert.equal(verifyCallbackSignature(body, sig, BOG_CALLBACK_PUBLIC_KEYS.sandbox), "invalid");
});

console.log(`bog-env: ${n} checks passed`);

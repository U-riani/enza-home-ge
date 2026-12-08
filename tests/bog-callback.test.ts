import { generateKeyPairSync, createSign } from "node:crypto";
import {
  BOG_CALLBACK_PUBLIC_KEY, readCallbackClaim, settlementFor, verifyCallbackSignature,
} from "@/lib/payments/bog-callback";
import { createPublicKey } from "node:crypto";

let pass = 0, fail = 0;
function check(label: string, got: unknown, want: unknown) {
  const a = JSON.stringify(got), b = JSON.stringify(want);
  if (a === b) pass++;
  else { fail++; console.log(`  FAIL ${label}\n       got  ${a}\n       want ${b}`); }
}

// ---- the key BoG publishes -------------------------------------------
/**
 * A transcription error in a cryptographic key is silent: every signature
 * would simply read „invalid" for ever. So the committed PEM is asserted to be
 * a real 2048-bit RSA key, not just a plausible-looking string.
 */
const key = createPublicKey(BOG_CALLBACK_PUBLIC_KEY);
check("BoG's published key parses as RSA", key.asymmetricKeyType, "rsa");
check("…with the modulus length a real BoG key has",
  key.asymmetricKeyDetails?.modulusLength, 2048);

// ---- signature verification ------------------------------------------
const pair = generateKeyPairSync("rsa", { modulusLength: 2048 });
const body = JSON.stringify({ event: "order_payment", body: { order_id: "abc" } });
function sign(data: string, encoding: "base64" | "hex" = "base64") {
  const s = createSign("RSA-SHA256");
  s.update(data);
  s.end();
  return s.sign(pair.privateKey).toString(encoding);
}
const pem = pair.publicKey.export({ type: "spki", format: "pem" }).toString();

check("a genuine signature over the raw body verifies",
  verifyCallbackSignature(body, sign(body), pem), "valid");
check("…in hex too, since BoG does not document the encoding",
  verifyCallbackSignature(body, sign(body, "hex"), pem), "valid");
/**
 * 🔴 THE BYTES MATTER. BoG's own instruction is to verify "before the
 * deserialization of the request body" — a re-serialised object has the same
 * meaning and different bytes, and would fail against a perfectly genuine
 * signature. This is the test that would catch someone "tidying" the route to
 * verify `JSON.stringify(parsed)`.
 */
const asSent: string = '{"event":"order_payment","body":{"order_id":"abc"}}';
const sameMeaningOtherBytes: string = '{"body":{"order_id":"abc"},"event":"order_payment"}';
// same data, different field order — which is exactly what BoG warns about
const a = JSON.parse(asSent) as { event: string; body: { order_id: string } };
const b = JSON.parse(sameMeaningOtherBytes) as typeof a;
check("the two forms really do carry the same data",
  [a.event === b.event, a.body.order_id === b.body.order_id, asSent === sameMeaningOtherBytes],
  [true, true, false]);
check("…but only the bytes that were signed verify",
  verifyCallbackSignature(asSent, sign(asSent), pem), "valid");
check("a body with the same meaning and different bytes does NOT verify",
  verifyCallbackSignature(sameMeaningOtherBytes, sign(asSent), pem), "invalid");
check("someone else's signature does not verify",
  verifyCallbackSignature(body, sign("a different body"), pem), "invalid");
check("a forged signature does not verify",
  verifyCallbackSignature(body, Buffer.from("nonsense").toString("base64"), pem), "invalid");
check("no header reads as absent, which is not the same as invalid",
  verifyCallbackSignature(body, null, pem), "absent");
check("…and neither is an empty one",
  verifyCallbackSignature(body, "   ", pem), "absent");
check("a body signed for the real BoG key does not verify against ours",
  verifyCallbackSignature(body, sign(body), BOG_CALLBACK_PUBLIC_KEY), "invalid");

// ---- what may be read out of a callback ------------------------------
/**
 * Only two identifiers, by design: the amount and the status are read back
 * from BoG over an authenticated connection, because this body arrives on a
 * URL anyone can POST to.
 */
check("the bank's order id is read from the nested body",
  readCallbackClaim({
    event: "order_payment",
    body: { order_id: " ord-1 ", external_order_id: "ENZ-10042", order_status: { key: "completed" } },
  }),
  { orderId: "ord-1", externalOrderId: "ENZ-10042", claimedStatus: "completed" });
check("a flat body is accepted too — the docs nest it, the field is what matters",
  readCallbackClaim({ order_id: "ord-2" }),
  { orderId: "ord-2", externalOrderId: null, claimedStatus: null });
check("no order id means nothing to look up", readCallbackClaim({ body: {} }), null);
check("…and neither does rubbish", readCallbackClaim("paid!"), null);
check("an empty order id is no order id", readCallbackClaim({ order_id: "   " }), null);

// ---- which statuses settle -------------------------------------------
check("only completed is money received", settlementFor("completed"), "paid");
check("only rejected is a dead attempt", settlementFor("rejected"), "failed");
/**
 * 🔴 „processing" TREATED AS A FAILURE WOULD KILL A CARD waiting for a 3-D
 * Secure code — the customer is mid-payment, not refused.
 */
for (const k of ["created", "processing", "auth_requested", "blocked"]) {
  check(`${k}: not yet, not no`, settlementFor(k), "pending");
}
/** A partial or refunded amount is not the order's amount: a person decides. */
for (const k of ["partial_completed", "refund_requested", "refunded", "refunded_partially"]) {
  check(`${k}: goes to a person, never to paid`, settlementFor(k), "review");
}
/**
 * 🔴 A STATUS BOG ADDS LATER MUST NOT BE ABLE TO SETTLE AN ORDER BY SURPRISE.
 */
check("an unknown status is pending, never paid", settlementFor("completed_maybe"), "pending");
check("…and an empty one too", settlementFor(""), "pending");

console.log(`bog-callback: ${pass} passed, ${fail} failed`);
if (fail > 0) process.exit(1);

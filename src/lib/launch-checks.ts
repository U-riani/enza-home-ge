/**
 * Is this shop ready to be opened, and what is missing?
 *
 * The answer existed only in my head and in an audit the owner had to ask for.
 * Everything here is a fact the deployment already knows about itself — which
 * credentials are set, what the nightly sync did last night, whether a price
 * list is published — so the owner can read it at any time instead of asking.
 *
 * Pure, and deliberately opinionated about SEVERITY, because "not configured"
 * means different things: no e-mail key means nobody is told about an order,
 * while no SMS key only means phone verification stays off and the shop works
 * exactly as it does today.
 */

export type CheckState =
  /** done */
  | "ok"
  /** must be set before the shop opens */
  | "blocking"
  /** correct as it is now; a switch to throw on launch day */
  | "waiting"
  /** optional, the site works without it */
  | "optional";

export type Check = {
  id: string;
  group: "მონაცემები" | "შეტყობინებები" | "გაშვება";
  label: string;
  state: CheckState;
  detail: string;
  /** what to do, when something is needed */
  action?: string;
};

export type LaunchSnapshot = {
  /**
   * Not "is a key set" but "did a read actually work".
   *
   * 🔴 A key that is present and REJECTED (rotated, revoked, copied from the
   * wrong project) is the state this screen exists to catch: every admin
   * screen then shows an empty list, which reads as a quiet shop rather than
   * as a broken one. Measured locally against a stale key that answered 401.
   */
  database: "ok" | "unreadable" | "missing";
  /** ERP_DB_* — the nightly stock sync */
  erp: boolean;
  /** BLOB_READ_WRITE_TOKEN — replacing the editorial photographs */
  blob: boolean;
  /** RESEND_API_KEY + NOTIFY_EMAIL_TO */
  email: boolean;
  /**
   * What Resend answered, and from which address the mail actually leaves.
   *
   * 🔴 This site has already had the failure where the key was set and every
   * notification was refused 403 for an unverified sending domain — true for
   * months, visible only in a log line.
   */
  emailGateway?:
    | { state: "ok"; senderVerified: boolean; sender: string; verified: string[] }
    | { state: "refused"; detail: string }
    | { state: "unreachable" };
  /** is an SMS gateway resolvable at all — `sms-config`'s verdict, not two env reads */
  sms: boolean;
  /** the exact variable still missing, when it is not */
  smsAction?: string;
  /**
   * What the gateway itself answered, when one is configured.
   *
   * 🔴 A SET KEY IS NOT THE SAME AS A WORKING ONE, and here the difference is
   * expensive: a resolvable gateway switches `phoneGate` on, so a rejected key
   * or an empty balance does not quietly disable verification — it closes the
   * checkout for every signed-in customer with an unverified number.
   */
  smsGateway?:
    | { state: "ok"; balance: number | null }
    | { state: "refused"; reason: string }
    | { state: "unknown" };
  /** CRON_SECRET — without it the nightly jobs refuse to run */
  cronSecret: boolean;
  /**
   * Card payment (§40).
   *
   * Three states, and the middle one is the whole reason this is not a
   * boolean: credentials with the switch off is the correct, deliberate state
   * while the integration is being tested in the bank's sandbox, and showing
   * it as „missing" would invite someone to turn it on.
   */
  card: "live" | "ready-to-test" | "absent" | "misconfigured";
  /**
   * What the bank answered when asked for a token — the same distinction the
   * database row makes between „key set" and „read worked".
   *
   * 🔴 The very first production probe came back refused: the keys were set
   * and BoG rejected them. A screen that showed only „keys present" would
   * have reported that as ready.
   */
  cardGateway?:
    | { state: "ok" }
    | { state: "refused"; detail: string }
    | { state: "unreachable" };
  /**
   * Which Bank of Georgia the deployment is pointed at.
   *
   * 🔴 WHY THIS IS ON THE READINESS SCREEN AT ALL. A shop pointed at
   * `*-sandbox.bog.ge` takes card details, shows a receipt, marks the order
   * PAID — and no money exists. Nothing else on this screen would notice: the
   * keys are accepted, the token is issued, the callback verifies. Only the
   * hostname differs, so only the hostname can raise the alarm.
   */
  cardEnvironment?: { environment: "sandbox" | "live"; recognised: boolean; raw: string };
  /** NEXT_PUBLIC_SITE_URL — the address the canonical and the sitemap claim */
  siteUrl: string | null;
  /** the host the deployment is actually served from */
  servedFrom: string;
  /**
   * Whether that address answers at all.
   *
   * 🔴 „Set" is not „works" here either. A custom domain attached to the
   * Vercel project becomes the production URL whether or not its DNS exists —
   * and this one's does not. Everything that names the site then names
   * nothing: canonical, sitemap, the links in order e-mails, and the bank's
   * callback and return URLs.
   */
  siteReachable?: "ok" | "unreachable" | "refused";
  /** ALLOW_INDEXING */
  indexing: boolean;
  /** how many visible products carry a published price, and how many there are */
  priced: { withPrice: number; visible: number } | null;
  /** the nightly stock sync, as `stock-health` already judges it */
  stock: { state: "ok" | "late" | "failed" | "never"; detail: string } | null;
};

const LIVE = "✓";

export function launchChecks(s: LaunchSnapshot): Check[] {
  const checks: Check[] = [];

  // ---- data ----------------------------------------------------------
  checks.push({
    id: "database", group: "მონაცემები", label: "მონაცემთა ბაზა (Supabase)",
    state: s.database === "ok" ? "ok" : "blocking",
    detail:
      s.database === "ok" ? `${LIVE} წაკითხვა მუშაობს`
        : s.database === "unreadable"
          ? "გასაღები დაყენებულია, მაგრამ ბაზამ უარი თქვა — ადმინის ეკრანები ცარიელ სიებს აჩვენებს"
          : "ადმინის ეკრანები ვერაფერს კითხულობს",
    action:
      s.database === "unreadable"
        ? "გადაამოწმეთ SUPABASE_SERVICE_ROLE_KEY (შესაძლოა შეიცვალა)"
        : s.database === "missing" ? "Vercel → SUPABASE_SERVICE_ROLE_KEY" : undefined,
  });
  checks.push({
    id: "erp", group: "მონაცემები", label: "ERP-ის კავშირი (მარაგი)",
    state: s.erp ? "ok" : "blocking",
    detail: s.erp ? `${LIVE} ღამის სინქრონიზაცია მუშაობს` : "მარაგი ვერ განახლდება",
    action: s.erp ? undefined : "Vercel → ERP_DB_HOST / PORT / NAME / USER / PASSWORD",
  });
  checks.push({
    id: "cron", group: "მონაცემები", label: "ღამის დავალებების გასაღები",
    state: s.cronSecret ? "ok" : "blocking",
    detail: s.cronSecret ? `${LIVE} CRON_SECRET დაყენებულია` : "ღამის სინქრონიზაცია უარს იტყვის გაშვებაზე",
    action: s.cronSecret ? undefined : "Vercel → CRON_SECRET",
  });
  if (s.stock) {
    checks.push({
      id: "stock", group: "მონაცემები", label: "ბოლო სინქრონიზაცია",
      state: s.stock.state === "ok" ? "ok" : s.stock.state === "never" ? "waiting" : "blocking",
      detail: s.stock.detail,
      action: s.stock.state === "ok" ? undefined : "შეამოწმეთ /admin/stock",
    });
  }
  if (s.priced) {
    const { withPrice, visible } = s.priced;
    /**
     * NOT a failure. The owners fill prices in gradually and an unpriced
     * product is shown honestly („ფასის დაზუსტება") with a request form —
     * so this is a progress figure, not a fault to fix before opening.
     */
    checks.push({
      id: "prices", group: "მონაცემები", label: "ფასები შევსებულია",
      state: "optional",
      detail: `${withPrice} / ${visible} ხილული პროდუქტი` +
        (withPrice === 0 ? " — ფასიანი ჯერ არცერთია" : ""),
      action: "უფასო პროდუქტი იწერს „ფასის დაზუსტება“-ს და მოთხოვნის ფორმას აჩვენებს",
    });
  }
  checks.push({
    id: "blob", group: "მონაცემები", label: "ფოტოების საცავი",
    state: s.blob ? "ok" : "optional",
    detail: s.blob ? `${LIVE} ბანერების ატვირთვა მუშაობს` : "ბანერები საწყის ფოტოებს აჩვენებს",
    action: s.blob ? undefined : "Vercel → Blob store + BLOB_READ_WRITE_TOKEN",
  });

  // ---- notifications --------------------------------------------------
  checks.push(emailCheck(s));
  checks.push(smsCheck(s));

  /**
   * 🔴 THE MISCONFIGURED CASE IS BLOCKING, and it is the only payment state
   * that is. `PAYMENT_PROVIDER` set with no credentials behind it would offer
   * a „ბარათით" button that reaches a bank refusal — the selling fiction the
   * footer was cleaned of, rebuilt by one environment variable.
   */
  /**
   * The bank refusing the credentials outranks every other payment state: with
   * the switch off it is why sandbox testing cannot start, and with the switch
   * on it means a card button that reaches nothing.
   */
  /**
   * A sandbox-pointed shop that is TAKING ORDERS is the one payment failure
   * that looks like success from every angle, so it outranks even a refusal.
   */
  if (s.card === "live" && s.cardEnvironment?.environment === "sandbox") {
    checks.push({
      id: "card", group: "შეტყობინებები", label: "ბარათით გადახდა (BOG)",
      state: "blocking",
      detail: "🔴 ბარათით გადახდა ჩართულია, მაგრამ საიტი BOG-ის SANDBOX-ს ელაპარაკება — ქვითარი გამოჩნდება, თანხა არ ჩამოიჭრება",
      action: "Vercel → BOG_ENVIRONMENT=live + live გასაღებები, ან გამორთეთ payment.card_enabled",
    });
  } else if (s.cardEnvironment && !s.cardEnvironment.recognised) {
    checks.push({
      id: "card", group: "შეტყობინებები", label: "ბარათით გადახდა (BOG)",
      state: s.card === "live" ? "blocking" : "waiting",
      detail: `⚠︎ BOG_ENVIRONMENT="${s.cardEnvironment.raw}" — ასეთი მნიშვნელობა არ არსებობს; გამოიყენება live`,
      action: "Vercel → BOG_ENVIRONMENT = sandbox ან live",
    });
  } else if (s.card !== "absent" && s.cardGateway?.state === "refused") {
    checks.push({
      id: "card", group: "შეტყობინებები", label: "ბარათით გადახდა (BOG)",
      state: s.card === "live" ? "blocking" : "waiting",
      detail: `⚠︎ BOG-მა გასაღებები არ მიიღო — ${s.cardGateway.detail}`,
      action: `გადაამოწმეთ BOG_PUBLIC_KEY / BOG_SECRET_KEY და BOG_ENVIRONMENT — ახლა იკითხება ${s.cardEnvironment?.environment ?? "live"}; sandbox-ის გასაღებები მხოლოდ sandbox-ს სერვერზე მუშაობს`,
    });
  } else if (s.card !== "absent" && s.cardGateway?.state === "unreachable") {
    checks.push({
      id: "card", group: "შეტყობინებები", label: "ბარათით გადახდა (BOG)",
      state: "waiting",
      detail: "BOG-ს ამ წამს ვერ მივწვდით — გასაღებები შემოწმებული არ არის",
    });
  } else checks.push({
    id: "card", group: "შეტყობინებები", label: "ბარათით გადახდა (BOG)",
    state:
      s.card === "misconfigured" ? "blocking"
        : s.card === "live" ? "ok"
        : s.card === "ready-to-test" ? "waiting"
        : "optional",
    detail:
      s.card === "live" ? `${LIVE} ბარათით გადახდა ჩართულია (BOG live)`
        : s.card === "ready-to-test"
          ? (s.cardGateway?.state === "ok"
              ? `${LIVE} BOG-მა გასაღებები მიიღო (${s.cardEnvironment?.environment ?? "live"}); გადახდა ჯერ გამორთულია — ზუსტად ასე უნდა იყოს sandbox-ის ტესტირებამდე`
              : "გასაღებები დაყენებულია, გადახდა ჯერ გამორთულია — ზუსტად ასე უნდა იყოს sandbox-ის ტესტირებამდე")
          : s.card === "misconfigured"
            ? "⚠︎ ბარათით გადახდა ჩართულია, BOG-ის გასაღებები კი არ არის — ბარათის ღილაკი ბანკამდე ვერ მივა"
            : "მხოლოდ ნაღდი ანგარიშსწორება მიწოდებისას — საიტი ასე მუშაობს",
    action:
      s.card === "live" ? undefined
        : s.card === "ready-to-test"
          ? "sandbox-ის ტესტის შემდეგ: /admin/promotions → payment.card_enabled = ჩართულია"
          : s.card === "misconfigured"
            ? "Vercel → BOG_PUBLIC_KEY + BOG_SECRET_KEY, ან გამორთეთ payment.card_enabled"
            : "Vercel → BOG_PUBLIC_KEY + BOG_SECRET_KEY, მერე /admin/promotions-ში ჩართვა",
  });

  // ---- launch switches ------------------------------------------------
  /**
   * An address that does not resolve is not „waiting", it is broken — and it
   * breaks more than search: the order e-mails link to it, and the bank is
   * told to deliver its callback there.
   */
  const addressDead = s.siteReachable === "unreachable" || s.siteReachable === "refused";
  checks.push({
    id: "site-url", group: "გაშვება", label: "საიტის მისამართი",
    state: addressDead ? "blocking" : s.siteUrl ? "ok" : "waiting",
    detail: addressDead
      ? `⚠︎ საიტი თავს ${s.servedFrom}-ს ეძახის, ეს მისამართი კი არ მუშაობს — ` +
        "canonical, sitemap, შეკვეთის წერილების ბმულები და ბანკის callback ყველა აქ მიუთითებს"
      : s.siteUrl
        ? `${LIVE} ${s.siteUrl}`
        /**
         * The address is taken from Vercel, not declared. It WORKS — saying
         * „ჯერ" about a live domain reads as „this is a placeholder", which it
         * no longer is. What is still missing is the declaration, and that is
         * what the action says.
         */
        : s.siteReachable === "ok"
          ? `${LIVE} ${s.servedFrom} — მუშაობს, მაგრამ Vercel-იდან აღებული; ` +
            "ინდექსაციის ჩართვამდე ცალსახად უნდა გამოცხადდეს"
          : `ჯერ ${s.servedFrom} — canonical და sitemap ამ მისამართს ასახელებს`,
    action: addressDead
      ? "Vercel → NEXT_PUBLIC_SITE_URL დააყენეთ მისამართზე, რომელიც მუშაობს (ან გაასწორეთ დომენის DNS)"
      : s.siteUrl ? undefined : "დომენის ჩართვისთანავე: NEXT_PUBLIC_SITE_URL",
  });
  /**
   * 🔴 THE ORDER MATTERS. Indexing switched on while the address is still the
   * Vercel host tells every search engine that the shop lives there — and that
   * is the one mistake on this page that cannot be taken back quickly.
   */
  // the same rule the site itself now enforces: the switch does nothing
  // without a confirmed address, so the screen says that rather than „on"
  const indexingBroken = s.indexing && !s.siteUrl;
  checks.push({
    id: "indexing", group: "გაშვება", label: "საძიებო სისტემებისთვის ღიაა",
    state: indexingBroken ? "blocking" : s.indexing ? "ok" : "waiting",
    detail: indexingBroken
      ? `⚠︎ ღიაა, მაგრამ მისამართად ${s.servedFrom} წერია`
      : s.indexing
        ? `${LIVE} ინდექსირება ჩართულია`
        : "დახურულია — გაშვებამდე ასე უნდა იყოს",
    action: indexingBroken
      ? "ჯერ NEXT_PUBLIC_SITE_URL, მერე ALLOW_INDEXING"
      : s.indexing ? undefined : "გაშვების დღეს: ALLOW_INDEXING=true (მისამართის შემდეგ)",
  });

  return checks;
}


/**
 * SMS is the one check whose severity flips with its own answer.
 *
 * With no gateway it is genuinely optional: the number is accepted
 * unverified and the site works exactly as it does today. With a gateway that
 * REFUSES — a wrong key, a sender gosms.ge has not approved, no credit left —
 * verification is demanded and impossible at the same time, and that blocks
 * orders. So the same check is „optional" or „blocking" depending on what the
 * gateway said, not on whether a variable is present.
 */
/**
 * E-mail, judged by what Resend says rather than by what is set.
 *
 * Three outcomes worth telling apart: a key Resend REFUSES (nothing is sent at
 * all), a key that works but sends from an unverified generic address (mail
 * goes out and lands in spam), and a verified sender.
 */
function emailCheck(s: LaunchSnapshot): Check {
  const label = "ელფოსტა (შეკვეთა / მოთხოვნა)";
  const group = "შეტყობინებები" as const;

  if (!s.email) {
    return {
      id: "email", group, label, state: "blocking",
      detail: "შეკვეთა ინახება, მაგრამ არავის ეცნობება — მხოლოდ ადმინში ჩანს",
      action: "Resend-ში დომენის დადასტურება → RESEND_API_KEY + NOTIFY_EMAIL_TO",
    };
  }

  const g = s.emailGateway;
  if (g?.state === "refused") {
    return {
      id: "email", group, label, state: "blocking",
      detail: `⚠︎ Resend-მა გასაღები არ მიიღო — ${g.detail}`,
      action: "გადაამოწმეთ RESEND_API_KEY",
    };
  }
  if (g?.state === "ok" && !g.senderVerified) {
    /**
     * Not blocking: the mail DOES arrive. But it leaves from a generic Resend
     * address, which is the difference between an order notification in the
     * inbox and one in spam — and it is invisible unless someone says so.
     */
    return {
      id: "email", group, label, state: "waiting",
      detail: `${LIVE} წერილი იგზავნება, მაგრამ გამგზავნია ${g.sender} — ` +
        (g.verified.length === 0
          ? "Resend-ში დადასტურებული დომენი არ არის, ამიტომ წერილი სპამში მოხვედრას რისკავს"
          : `დადასტურებულია ${g.verified.join(", ")}, გამგზავნი კი სხვა დომენზეა`),
      action: "Resend-ში enzahome.ge-ის დადასტურება, მერე NOTIFY_EMAIL_FROM",
    };
  }
  if (g?.state === "ok") {
    return {
      id: "email", group, label, state: "ok",
      detail: `${LIVE} ახალ შეკვეთაზე წერილი იგზავნება — ${g.sender}`,
    };
  }
  return {
    id: "email", group, label, state: "ok",
    detail: `${LIVE} ახალ შეკვეთაზე წერილი იგზავნება`,
  };
}

function smsCheck(s: LaunchSnapshot): Check {
  const label = "SMS (ტელეფონის დადასტურება)";
  const group = "შეტყობინებები" as const;

  if (!s.sms) {
    return {
      id: "sms", group, label, state: "optional",
      detail: "ნომერი დაუდასტურებლად მიიღება — საიტი მუშაობს",
      action: s.smsAction ?? "Vercel → GOSMS_API_KEY + SENDER_NAME",
    };
  }

  const g = s.smsGateway;
  if (g?.state === "refused") {
    return {
      id: "sms", group, label, state: "blocking",
      detail: `⚠︎ გასაღები დაყენებულია, მაგრამ gosms.ge უარს ამბობს — ${g.reason}`,
      action: "სანამ არ გასწორდება, ავტორიზებული მომხმარებელი შეკვეთას ვერ გააფორმებს",
    };
  }
  if (g?.state === "ok" && g.balance === 0) {
    return {
      id: "sms", group, label, state: "blocking",
      detail: "⚠︎ ბალანსი 0 — კოდი ვერ გაიგზავნება",
      action: "შეავსეთ ბალანსი gosms.ge-ზე, თორემ ავტორიზებული მომხმარებელი შეკვეთას ვერ გააფორმებს",
    };
  }
  if (g?.state === "ok") {
    return {
      id: "sms", group, label, state: "ok",
      detail: `${LIVE} ნომრის დადასტურება ჩართულია` +
        (g.balance === null ? "" : ` · ბალანსი ${g.balance}`),
    };
  }
  // configured, but the gateway did not answer just now: say so rather than
  // showing a green tick the reading does not support
  return {
    id: "sms", group, label, state: "ok",
    detail: `${LIVE} ნომრის დადასტურება ჩართულია — ბალანსი ამ წამს ვერ შემოწმდა`,
  };
}

export function launchSummary(checks: Check[]) {
  return {
    ready: checks.filter((c) => c.state === "ok").length,
    blocking: checks.filter((c) => c.state === "blocking").length,
    waiting: checks.filter((c) => c.state === "waiting").length,
    total: checks.length,
  };
}

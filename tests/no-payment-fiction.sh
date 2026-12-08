#!/bin/bash
# The shop never advertises a payment it cannot take.
#
# 🔴 FOUND IN THE END-TO-END AUDIT: the footer listed VISA · Mastercard · BOG ·
# TBC · Amex under „გადახდის მეთოდები", and EVERY product page claimed
# „ვიღებთ Visa, Mastercard და American Express ბარათებს" plus „9 თვემდე
# უპროცენტო განვადება" — while the checkout takes cash on delivery and no
# gateway code exists at all. The same selling fiction this project refuses
# everywhere else: it never shows a price it cannot charge or stock it cannot
# back.
#
# Card brands and instalment promises now live nowhere but
# `lib/payment-methods.ts`, which derives them from PAYMENT_PROVIDER.
cd "$(dirname "$0")/.." || exit 1

# A comment is not copy. Quoting the removed sentence in the note that
# explains why it was removed must not read as reintroducing it.
drop_comments() { grep -vE ':[0-9]+: *(\*|//|#)'; }

# Card BRANDS only. „განვადება" is deliberately NOT banned here: instalments
# are arranged with partner banks and may well be true in the shops, which is
# the owner's claim to make — it is raised with them rather than deleted by a
# grep. What is not theirs to claim is a card this website cannot charge.
hits=$(grep -rn "Visa\|VISA\|Mastercard\|MasterCard\|Amex\|American Express" \
  src/components src/app src/data --include="*.tsx" --include="*.ts" 2>/dev/null \
  | grep -v "payment-methods.ts" | drop_comments)

if [ -n "$hits" ]; then
  echo "$hits" | sed 's/^/  /'
  echo "  a card brand or instalment promise outside lib/payment-methods.ts"
  exit 1
fi

# A security promise about a payment is still a promise about a payment.
# The home page's trust bar said „გადახდა დაცული SSL არხით" — reassurance
# about a card transaction that never happens here. Saying the ORDER DATA is
# encrypted is true and allowed; saying the PAYMENT is, is not.
ssl=$(grep -rn "SSL" src/components src/app src/data --include="*.tsx" --include="*.ts" 2>/dev/null \
  | grep -v "payment-methods.ts" \
  | grep "გადახდ" | drop_comments)

if [ -n "$ssl" ]; then
  echo "$ssl" | sed 's/^/  /'
  echo "  a payment-security promise, on a checkout that takes no payment"
  exit 1
fi

echo "  nothing advertises a payment method the checkout cannot take"

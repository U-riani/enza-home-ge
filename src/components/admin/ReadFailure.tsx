/**
 * „This screen could not read its data" — said once, plainly.
 *
 * Every list below such a banner is empty because the read failed, NOT
 * because the shop is quiet, and that is the whole point of showing it: an
 * empty screen is a sentence the owner would otherwise have believed.
 */
export function ReadFailure({ what, error }: { what: string; error: string }) {
  return (
    <div className="border border-sale bg-[#fdf1f1] p-4 text-[13px] font-light leading-6">
      <p className="font-medium text-sale">{what} ვერ წაიკითხა.</p>
      <p className="mt-1 text-black/70">
        ქვემოთ ცარიელი სია იმას არ ნიშნავს, რომ ჩანაწერი არ არის — ბაზამ პასუხი ვერ გასცა:{" "}
        <code className="break-all bg-white px-1">{error}</code>
      </p>
    </div>
  );
}

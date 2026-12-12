const rupees = new Intl.NumberFormat("en-IN", {
  style: "currency",
  currency: "INR",
  maximumFractionDigits: 0,
});
const day = new Intl.DateTimeFormat("en-IN", {
  day: "numeric",
  month: "short",
  year: "numeric",
});
const dateTime = new Intl.DateTimeFormat("en-IN", {
  weekday: "short",
  day: "numeric",
  month: "short",
  hour: "numeric",
  minute: "2-digit",
});

export function money(minor: number | string | bigint) {
  const amount = BigInt(minor);
  const cents = amount % 100n;
  return (
    rupees.format(amount / 100n) +
    (cents ? "." + cents.toString().padStart(2, "0") : "")
  );
}

export function parseRupees(input: string): number {
  if (!/^\d+(\.\d{1,2})?$/.test(input))
    throw new Error("Enter a price with up to two decimal places.");
  const [whole, fraction = ""] = input.split(".");
  const amount = BigInt(whole) * 100n + BigInt(fraction.padEnd(2, "0"));
  if (amount > 2147483647n) throw new Error("This price is too high.");
  return Number(amount);
}

export const dateLabel = (iso: string) => day.format(new Date(iso));
export const timeLabel = (iso: string) => dateTime.format(new Date(iso));

export function toLocalDateTime(iso: string) {
  const value = new Date(iso);
  return new Date(value.getTime() - value.getTimezoneOffset() * 60_000)
    .toISOString()
    .slice(0, 16);
}

export function artwork(category: string) {
  switch (category.toLowerCase()) {
    case "sports":
      return "/images/sports.webp";
    case "conference":
    case "workshop":
      return "/images/conference.webp";
    default:
      return "/images/concert.webp";
  }
}

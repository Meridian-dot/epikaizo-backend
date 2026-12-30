// Small seasonal touches: a coloured strip and a greeting under the top bar on special days.
// Days are "MM-DD" in Windhoek time, first and last day included.
type Theme = { name: string; from: string; to: string; greeting: string; strip: string };

const THEMES: Theme[] = [
  { name: "new-year", from: "12-27", to: "12-31", greeting: "🎆 Happy New Year from all of us", strip: "linear-gradient(90deg,#3E160C,#B9942C,#f3e3b3,#B9942C,#3E160C)" },
  { name: "new-year", from: "01-01", to: "01-05", greeting: "🎆 Happy New Year from all of us", strip: "linear-gradient(90deg,#3E160C,#B9942C,#f3e3b3,#B9942C,#3E160C)" },
  { name: "valentines", from: "02-10", to: "02-14", greeting: "❤️ Happy Valentine's Day", strip: "linear-gradient(90deg,#7f1d1d,#e11d48,#fda4af,#e11d48,#7f1d1d)" },
  // The flag's colours: blue, red and green with white, and the gold of the sun.
  { name: "independence", from: "03-15", to: "03-22", greeting: "🇳🇦 Happy Independence Day, Namibia", strip: "linear-gradient(90deg,#003580 0 30%,#fff 30% 33%,#d21034 33% 64%,#fff 64% 67%,#009543 67% 94%,#ffce00 94%)" },
  { name: "christmas", from: "12-10", to: "12-26", greeting: "🎄 Merry Christmas", strip: "repeating-linear-gradient(90deg,#14532d 0 40px,#B9942C 40px 46px,#991b1b 46px 86px,#B9942C 86px 92px)" },
];

export function themeFor(date: string): Theme | null {
  const day = date.slice(5);
  return THEMES.find((t) => t.from <= day && day <= t.to) ?? null;
}

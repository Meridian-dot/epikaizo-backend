// Booking and enquiry references shown to guests, e.g. EPK-R-7K3Q9.
//   R = room booking, T = table booking, E = event enquiry, F = food order.
// No 0/O or 1/I, so a reference read out over the phone can't be misheard.
import { randomInt } from "node:crypto";

const ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";

export function makeReference(prefix: "R" | "T" | "E" | "F"): string {
  let code = "";
  for (let i = 0; i < 5; i++) code += ALPHABET[randomInt(ALPHABET.length)];
  return `EPK-${prefix}-${code}`;
}

/** True for a Postgres "unique value already exists" error, e.g. a reference that's already taken. */
export function isUniqueViolation(error: unknown): boolean {
  const e = error as { code?: string; cause?: { code?: string } };
  return e?.code === "23505" || e?.cause?.code === "23505";
}

// Restaurant seats: which start times can take a party of a given size.
//
// The rule: a booking holds its seats from its start time for `diningMinutes`
// (the manager sets this in Settings; the client asked for a 5-hour sitting).
// A new booking fits if, at every moment it would be seated, the seats already
// taken plus its party stay within `maxCoversPerSlot`.
//
// Pending and confirmed bookings both take seats, whatever their source
// (website, phone, walk-in, another website). Declined and cancelled take none.
// Like availability.ts, the maths is pure so it can be tested without a database.

export interface SeatedBooking {
  timeSlot: string; // "HH:MM" or "HH:MM:SS" (Postgres time)
  partySize: number;
  endTime?: string; // set for blocked seats, which end at a fixed time instead of after a sitting
}

export interface SeatBlock {
  startTime: string;
  endTime: string;
  seats: number | null; // null = the whole restaurant
}

/** Blocked seats, in the same shape as bookings so the maths below counts both. */
export const blocksAsSeated = (blocks: SeatBlock[], allSeats: number): SeatedBooking[] =>
  blocks.map((b) => ({ timeSlot: b.startTime, endTime: b.endTime, partySize: b.seats ?? allSeats }));

export interface RestaurantRules {
  openingTime: string; // "HH:MM"
  closingTime: string; // "HH:MM"
  slotMinutes: number;
  diningMinutes: number;
  maxCoversPerSlot: number;
}

/** "19:30" or "19:30:00" -> minutes after midnight (1170). */
export const toMinutes = (t: string) => Number(t.slice(0, 2)) * 60 + Number(t.slice(3, 5));

/** 1170 -> "19:30". */
export const toTime = (m: number) => `${String(Math.floor(m / 60)).padStart(2, "0")}:${String(m % 60).padStart(2, "0")}`;

/** Every bookable start time: from opening, every slotMinutes, before closing. */
export function startTimes(rules: RestaurantRules): string[] {
  const open = toMinutes(rules.openingTime);
  const close = toMinutes(rules.closingTime);
  const out: string[] = [];
  for (let m = open; m < close; m += rules.slotMinutes) out.push(toTime(m));
  return out;
}

/** Seats taken at one moment (minutes after midnight). */
export function seatsTakenAt(minute: number, bookings: SeatedBooking[], diningMinutes: number): number {
  return bookings.reduce((sum, b) => {
    const start = toMinutes(b.timeSlot);
    const end = b.endTime ? toMinutes(b.endTime) : start + diningMinutes;
    return start <= minute && minute < end ? sum + b.partySize : sum;
  }, 0);
}

/**
 * The fewest seats free at any moment while a party starting at `time` would be seated.
 * Checks the new start time and every existing booking's start inside that sitting,
 * because seats only ever get taken at a booking's start time.
 */
export function seatsLeftFor(time: string, bookings: SeatedBooking[], rules: RestaurantRules): number {
  const start = toMinutes(time);
  const end = Math.min(start + rules.diningMinutes, toMinutes(rules.closingTime));
  const moments = new Set<number>([start]);
  for (const b of bookings) {
    const m = toMinutes(b.timeSlot);
    if (m > start && m < end) moments.add(m);
  }
  let least = rules.maxCoversPerSlot;
  for (const m of moments) least = Math.min(least, rules.maxCoversPerSlot - seatsTakenAt(m, bookings, rules.diningMinutes));
  return Math.max(0, least);
}

/** Every start time of the day with the seats left and whether `partySize` fits. */
export function slotsForDay(bookings: SeatedBooking[], rules: RestaurantRules, partySize: number) {
  return startTimes(rules).map((time) => {
    const seatsLeft = seatsLeftFor(time, bookings, rules);
    return { time, seatsLeft, available: seatsLeft >= partySize };
  });
}

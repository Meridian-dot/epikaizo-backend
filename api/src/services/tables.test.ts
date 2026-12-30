// Tests for restaurant seat counting. Run with: npm test
import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { blocksAsSeated, seatsLeftFor, slotsForDay, startTimes, toMinutes, toTime, type RestaurantRules } from "./tables.js";

const rules: RestaurantRules = {
  openingTime: "18:00",
  closingTime: "22:00",
  slotMinutes: 30,
  diningMinutes: 120,
  maxCoversPerSlot: 20,
};

describe("times", () => {
  it("converts both ways, including Postgres's HH:MM:SS", () => {
    assert.equal(toMinutes("19:30"), 1170);
    assert.equal(toMinutes("19:30:00"), 1170);
    assert.equal(toTime(1170), "19:30");
    assert.equal(toTime(540), "09:00");
  });

  it("lists start times from opening, every slot, before closing", () => {
    assert.deepEqual(startTimes(rules), ["18:00", "18:30", "19:00", "19:30", "20:00", "20:30", "21:00", "21:30"]);
  });
});

describe("seatsLeftFor", () => {
  it("has every seat free on an empty evening", () => {
    assert.equal(seatsLeftFor("19:00", [], rules), 20);
  });

  it("counts a booking for its whole sitting, not just its start slot", () => {
    const b = [{ timeSlot: "18:00", partySize: 12 }];
    assert.equal(seatsLeftFor("18:00", b, rules), 8);
    assert.equal(seatsLeftFor("19:30", b, rules), 8); // still seated until 20:00
    assert.equal(seatsLeftFor("20:00", b, rules), 20); // their 2 hours are up
  });

  it("checks later arrivals inside the new party's sitting", () => {
    // Free at 18:00, but a party of 15 arrives at 19:00 while ours would still be eating.
    const b = [{ timeSlot: "19:00", partySize: 15 }];
    assert.equal(seatsLeftFor("18:00", b, rules), 5);
  });

  it("adds up overlapping parties and never goes below zero", () => {
    const b = [
      { timeSlot: "18:00", partySize: 10 },
      { timeSlot: "18:30", partySize: 8 },
      { timeSlot: "19:00", partySize: 9 }, // overbooked by hand
    ];
    assert.equal(seatsLeftFor("19:00", b, rules), 0);
  });

  it("handles staff bookings at times off the 30-minute grid", () => {
    const b = [{ timeSlot: "18:45:00", partySize: 20 }];
    assert.equal(seatsLeftFor("18:00", b, rules), 0); // the 18:45 party arrives mid-sitting
    assert.equal(seatsLeftFor("21:00", b, rules), 20);
  });

  it("works with the client's 5-hour sitting", () => {
    const long = { ...rules, openingTime: "11:00", diningMinutes: 300 };
    const b = [{ timeSlot: "12:00", partySize: 20 }];
    assert.equal(seatsLeftFor("16:30", b, long), 0);
    assert.equal(seatsLeftFor("17:00", b, long), 20);
  });
});

describe("slotsForDay", () => {
  it("marks times that can't take the whole party", () => {
    const slots = slotsForDay([{ timeSlot: "19:00", partySize: 18 }], rules, 4);
    const at = (t: string) => slots.find((s) => s.time === t);
    assert.deepEqual(at("18:00"), { time: "18:00", seatsLeft: 2, available: false });
    assert.deepEqual(at("21:00"), { time: "21:00", seatsLeft: 20, available: true });
  });
});

describe("blocked seats", () => {
  it("closes the whole restaurant only between the block's times", () => {
    const b = blocksAsSeated([{ startTime: "19:00:00", endTime: "20:00:00", seats: null }], 20);
    assert.equal(seatsLeftFor("19:00", b, rules), 0);
    assert.equal(seatsLeftFor("18:00", b, rules), 0); // would still be seated when the block starts
    assert.equal(seatsLeftFor("20:00", b, rules), 20);
  });

  it("adds up with bookings when only some seats are blocked", () => {
    const seated = [{ timeSlot: "18:00", partySize: 5 }, ...blocksAsSeated([{ startTime: "18:00", endTime: "22:00", seats: 8 }], 20)];
    assert.equal(seatsLeftFor("18:30", seated, rules), 7);
    assert.equal(seatsLeftFor("20:00", seated, rules), 12);
  });
});

import assert from "node:assert/strict";
import { it } from "node:test";
import { layout, roomDetails } from "./booking-emails.js";

it("never puts what a guest typed into an email as HTML", () => {
  const html = layout("New", "Hello", [["Name", `<img src=x onerror="alert(1)">`]]);
  assert.ok(!html.includes("<img"));
  assert.ok(html.includes("&lt;img"));
});

it("writes the stay in plain words", () => {
  const rows = roomDetails({ roomName: "Standard", setupName: "Twin", checkIn: "2027-01-04", checkOut: "2027-01-06", guests: 2, childrenUnder12: 1, totalPrice: 1100 });
  assert.deepEqual(rows.map((r) => r[1]), ["Standard, Twin", "Mon, 4 Jan 2027", "Wed, 6 Jan 2027", "2 and 1 children under 12", "N$ 1,100.00"]);
});

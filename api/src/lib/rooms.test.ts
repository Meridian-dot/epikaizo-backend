import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { isRoomNumber } from "./rooms.js";

describe("room numbers for room service", () => {
  it("accepts 1 to 16 only", () => {
    for (const ok of ["1", "9", "16"]) assert.equal(isRoomNumber(ok), true, ok);
    for (const bad of ["0", "17", "99", "-1", "1.5", "", "two", "1 6"]) assert.equal(isRoomNumber(bad), false, bad);
  });
});

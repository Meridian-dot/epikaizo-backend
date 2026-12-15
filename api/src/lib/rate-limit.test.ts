// Tests for the request and login limits. Run with: npm test
import assert from "node:assert/strict";
import { describe, it } from "node:test";

process.env.DATABASE_URL ??= "postgresql://test:test@localhost:5432/test";
const { Counter } = await import("./rate-limit.js");

describe("Counter", () => {
  it("allows up to the limit, then blocks until the window ends", () => {
    const c = new Counter(3, 60_000);
    const t0 = 1_000_000;
    for (let i = 0; i < 3; i++) {
      assert.ok(c.remaining("a", t0) > 0);
      c.hit("a", t0);
    }
    assert.equal(c.remaining("a", t0), 0);
    assert.equal(c.remaining("a", t0 + 59_999), 0);
    assert.equal(c.remaining("a", t0 + 60_000), 3); // window over
  });

  it("keeps visitors separate and can be reset", () => {
    const c = new Counter(1, 60_000);
    c.hit("a");
    assert.equal(c.remaining("a"), 0);
    assert.equal(c.remaining("b"), 1);
    c.reset("a");
    assert.equal(c.remaining("a"), 1);
  });

  it("reports at least one minute to wait", () => {
    const c = new Counter(1, 15 * 60_000);
    c.hit("a", 0);
    assert.equal(c.minutesLeft("a", 0), 15);
    assert.equal(c.minutesLeft("a", 15 * 60_000 - 1), 1);
  });
});

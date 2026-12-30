import assert from "node:assert/strict";
import { it } from "node:test";
import { REAL_MENU } from "../db/menu-data.js";
import { guessMenuKind } from "./menu.js";

it("tells the real menu's drinks sections from its food sections", () => {
  const drinks = REAL_MENU.map((s) => s.name).filter((n) => guessMenuKind(n) === "drinks");
  assert.deepEqual(drinks, [
    "Soft Drinks", "Beers", "Ciders", "Wines: Vin Rouge and Rosé", "Wines: Crisp Dry",
    "Whisky and Spirits", "Schnapps and Liqueurs", "Cocktails",
  ]);
  assert.equal(guessMenuKind("Steak"), "food"); // "tea" inside another word
});

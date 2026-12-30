// Is a menu section food or drinks? Used when a section is created without saying which.
// Staff can change it on the dashboard's Menu page. Migration 0004 uses the same words.
const DRINK_WORDS = /\b(drinks?|beverages?|beers?|ciders?|wines?|whisky|whiskey|spirits|liqueurs?|schnapps|cocktails?|mocktails?|juices?|coffee|teas?|smoothies)\b/i;

export const guessMenuKind = (name: string): "food" | "drinks" => (DRINK_WORDS.test(name) ? "drinks" : "food");

// The restaurant's REAL menu, typed in from photos of the printed menu (pages 1–7 and the
// platters sheet) that Ismael sent on 11 Dec 2026. Prices in N$.
// Used by `npm run db:seed` (dev) and `npm run db:load-menu` (any database, safe to re-run).
// After it is loaded, staff change it in the dashboard (Menu page); this file is only the starting point.
//
// Spelling fixed from the printed menu: Pumpkin, Bacon (pizza), Gordon's, Savanna, Clausthaler,
// Du Toitskloof. Names that may be misprints were kept as printed: "Jack-Mast", "Dude Meester",
// "Spur Ribs". Descriptions are only what the menu says; dietary labels are only set where obvious.

type Tag = "vegetarian" | "vegan" | "halal" | "gluten-free" | "contains-nuts" | "spicy";
export type MenuDish = { name: string; price: number; description?: string; dietaryTags?: Tag[]; sideOptions?: string[] };
export type MenuSection = { name: string; items: MenuDish[] };

// "Served with a choice of one" (pages 2 and 3).
const SIDES = ["Chips", "Rice", "Veggie", "Pasta", "Spaghetti", "Pap", "Baked potatoes", "Boiled potatoes"];
const withSides = (items: MenuDish[]) => items.map((i) => ({ ...i, sideOptions: SIDES }));
const plain = (list: [string, number][]): MenuDish[] => list.map(([name, price]) => ({ name, price }));

export const REAL_MENU: MenuSection[] = [
  // ---- Page 1 ----
  {
    name: "Starters",
    items: [
      { name: "Butternut/Pumpkin Soup", price: 40 },
      { name: "Chicken Soup", price: 40 },
      { name: "Mushroom Soup", price: 40 },
    ],
  },
  {
    name: "Cold Starters",
    items: [
      { name: "Greek Salad", price: 65, description: "Lettuce, cucumber, feta cheese, onions, olives, tomatoes and peppers", dietaryTags: ["vegetarian"] },
      { name: "Green Salad", price: 60, description: "Lettuce, cucumber, onions, tomatoes and peppers", dietaryTags: ["vegetarian", "vegan"] },
      { name: "Chicken Salad", price: 65, description: "Lettuce, Cajun chicken strips, onion, tomatoes and green peppers" },
      { name: "Beef Salad", price: 80, description: "Lettuce, tomatoes, onion, green peppers" },
    ],
  },
  // ---- Page 2: Main course ----
  {
    name: "Red Meat",
    items: withSides(plain([
      ["Grilled T-bone Steak", 210],
      ["Grilled Lamb Chops", 165],
      ["Grilled Goat Steak", 165],
      ["Grilled Beef Steak", 165],
      ["Beef Strips", 155],
      ["Beef Stew", 175],
      ["Goat Stew", 175],
    ])),
  },
  {
    name: "Chicken",
    items: withSides(plain([
      ["Grilled Chicken (Drumsticks)", 155],
      ["Grilled Chicken BBQ Wings (4)", 135],
      ["Chicken Schnitzel", 165],
      ["Chicken Stir-fry", 145],
      ["Chicken Curry", 155],
    ])),
  },
  // ---- Page 3 ----
  {
    name: "Traditional Cuisine",
    items: plain([
      ["Marathon Chicken (½)", 145],
      ["Marathon Chicken (whole)", 250],
      ["Mopane Shrimps", 75],
      ["Eedhingu (Dry Meat)", 110],
      ["Ekaka (Traditional Spinach)", 65],
      ["Extra Pap", 25],
      ["Ondjove (Marula Oil) 5ml", 25],
    ]),
  },
  { name: "Fish", items: withSides(plain([["Hake Fillet", 175], ["Baby Hake", 155], ["Prawns (6)", 185]])) },
  { name: "Pork", items: withSides(plain([["Grilled Pork Chops", 155], ["Pork Schnitzel", 155], ["Spur Ribs", 155]])) },
  // ---- Page 4 ----
  { name: "Pastas", items: plain([["Pasta Chicken", 145], ["Spaghetti Bolognese", 145]]) },
  { name: "Sauces", items: plain([["Mushroom Sauce", 25], ["Garlic Sauce", 25], ["Lemon Sauce", 25], ["Pepper Sauce", 25]]) },
  {
    name: "Light Meals",
    items: plain([
      ["Russian with Chips", 70],
      ["Boerewors with Chips", 70],
      ["Plain Chips", 35],
      ["Russian only", 35],
      ["Boerewors only", 35],
    ]),
  },
  {
    name: "Pizza",
    items: [
      { name: "Chicken Pizza", price: 140, description: "Chicken, onion, mushroom, tomatoes and cheese" },
      { name: "Hawaii Pizza", price: 140, description: "Bacon, pineapple and cheese" },
      { name: "Vegetarian Pizza", price: 140, description: "Mushroom, tomatoes, onion, pineapple and cheese", dietaryTags: ["vegetarian"] },
      { name: "Mexican Pizza", price: 140, description: "Mince, tomatoes, onion, green pepper, mushroom and cheese" },
      { name: "Epikaizo Pizza", price: 160, description: "Red meat, tomatoes, onion, green pepper and cheese" },
      { name: "Pizza Box", price: 5, description: "For takeaway" },
    ],
  },
  { name: "Dessert", items: plain([["Ice Cream", 30], ["Fruit Salad", 45], ["Milkshake", 50]]) },
  // ---- Platters sheet ----
  {
    name: "Platters (serve 8–10 people)",
    items: [
      { name: "Cocktail Dip Platter", price: 660, description: "Chicken, meatballs, Russians" },
      { name: "Savoury Platter", price: 520, description: "Pizza, meat pie, fish fingers" },
      { name: "Sandwich Platter", price: 350, description: "Bread, cheese, polony" },
      { name: "Egg & Sausage Platter", price: 450, description: "Russians, eggs, Epikaizo sauce" },
      { name: "Veggie Platter", price: 590, description: "A variety of veggies", dietaryTags: ["vegetarian"] },
      { name: "Epikaizo Platter", price: 750, description: "Chicken, baby hake, meatballs, beef" },
    ],
  },
  // ---- Page 5: Drinks ----
  {
    name: "Soft Drinks",
    items: plain([
      ["Cool Drink Can 300ml", 18],
      ["Lemonade / Dry Lemon / Ginger Ale / Tonic", 18],
      ["Appletiser / Grapetiser 300ml", 30],
      ["Liqui Fruit Juice 300ml", 22],
      ["A glass of Fruit Juice", 16],
      ["Fruit Juice 1L", 35],
      ["Bonaqua Water 500ml", 16],
    ]),
  },
  { name: "Beers", items: plain([["All Beer Dumpies 330ml", 25], ["All Beer Can 440ml / 500ml", 30]]) },
  {
    name: "Ciders",
    items: plain([
      ["Savanna Lemon / Light / Dry 330ml", 30],
      ["Savanna Dry 500ml", 30],
      ["Hunter's Dry / Gold 330ml", 25],
      ["Belgravia 440ml", 30],
      ["Clausthaler Can 440ml", 30],
    ]),
  },
  // ---- Page 6: Wines ----
  {
    name: "Wines: Vin Rouge and Rosé",
    items: plain([
      ["Annabelle Rosé 750ml", 150],
      ["Nederburg Rosé 750ml", 130],
      ["Nederburg Rosé 250ml", 55],
      ["J.C. Le Roux 750ml", 150],
      ["J.C. Le Roux 250ml", 55],
      ["Royal Non-Alcoholic 750ml", 90],
      ["Saint Celine Natural Sweet 750ml", 120],
      ["Cellar Cask 750ml", 120],
      ["Four Cousins 750ml", 120],
      ["4th Street 750ml", 120],
      ["Delush 750ml", 120],
    ]),
  },
  {
    name: "Wines: Crisp Dry",
    items: plain([
      ["Du Toitskloof 750ml", 150],
      ["Bonne Esperance 750ml", 120],
      ["Nederburg Baronne 750ml", 150],
      ["Nederburg Baronne 250ml", 55],
      ["KWV Pinotage 750ml", 150],
      ["King's Road 750ml", 150],
      ["Tassen / Oshitufi Dry Wine 750ml", 90],
      ["Chateau 750ml", 140],
      ["Robertson Mimosa Sparkling 750ml", 160],
      ["Silk & Spice Route 750ml", 190],
      ["Bellingham 750ml", 250],
      ["Esporão Arco 750ml", 250],
      ["Plaisir de Merle 750ml", 250],
      ["Optima 750ml", 450],
      ["Rupert & Rothschild 750ml", 450],
      ["Hennessy 750ml", 950],
    ]),
  },
  // ---- Page 7 ----
  {
    name: "Whisky and Spirits",
    items: plain([
      ["White Horse 200ml", 110],
      ["Richelieu 200ml", 95],
      ["Jameson 200ml", 195],
      ["Jack Daniel's 50ml", 65],
      ["Jack Daniel's 200ml", 190],
      ["Jack-Mast 20ml", 35],
      ["Gordon's Gin 200ml", 95],
      ["Clubman 200ml", 45],
    ]),
  },
  {
    name: "Schnapps and Liqueurs",
    items: plain([
      ["Monis Cream 750ml", 250],
      ["Dude Meester (Peppermint) 750ml", 350],
      ["PO 10 C 750ml", 295],
      ["Amarula Cream 375ml", 140],
      ["Amarula Cream 50ml", 40],
      ["Underberg 20ml", 35],
      ["Old Brown Sherry 750ml", 130],
      ["Old Brown Sherry 200ml", 35],
      ["Mokador 200ml", 45],
      ["Squadron 200ml", 85],
    ]),
  },
  { name: "Cocktails", items: plain([["Passion Fruit", 45], ["Rock Shandy", 55], ["Beer Shandy", 50], ["Epikaizo", 75]]) },
];

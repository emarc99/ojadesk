import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { askedFoods, nairaFigures, pricesForItem, type MarketHit } from "./monid";
import { marketProgram } from "./market-screen";

const riceHits: MarketHit[] = [
  {
    title: "price tracker - Official website",
    link: "https://lagosagric.com/price-tracker/",
    snippet:
      "Price Tracker Home > Price tracker Lagos Food Price Tracker(December 2026) Imported Rice (Long Grain) - 25kg: N38,000.00 Imported Rice (Short Grain) - 25kg: ...",
  },
  {
    title: "50Kg Rice in Lagos State for sale ▷ Prices on Jiji.ng",
    link: "https://jiji.ng/lagos/287-rice/50kg",
    snippet:
      "Jiji.ng ✓ 308+ 50Kg Rice for sale in Lagos State ✓ From ₦ 1500 ✓ Verified sellers ✓ Local & imported ✓ Taste the best for less!",
  },
  {
    title: "50kg bag of rice in ile epo market in Lagos is N54,000 ... - Facebook",
    link: "https://www.facebook.com/example-rice",
    snippet:
      "Nov 11, 2026 ... 50kg bag of rice in ile epo market in Lagos is N54,000. Same bag in our Saki location is N49,000.",
  },
];

const beansHits: MarketHit[] = [
  {
    title: "50Kg Beans in Nigeria for sale ▷ Prices on Jiji.ng",
    link: "https://jiji.ng/287-beans/50kg",
    snippet:
      "Jiji.ng ✓ 41+ 50Kg Beans for sale in Nigeria ✓ From ₦ 1420 ✓ Verified sellers ✓ Local & imported ✓ Taste the best for less!",
  },
  {
    title: "Beans price increase in Nigeria market - Facebook",
    link: "https://www.facebook.com/example-beans",
    snippet:
      "Nov 30, 2026 ... Bean prices have dropped sharply compared to last year, with a 100kg bag now selling for about N80,000- N120,000 versus N210,000-N240,000 in ...",
  },
  {
    title: "today's beans price list - Facebook",
    link: "https://www.facebook.com/example-beans-2",
    snippet:
      "Dec 7, 2026 ... White beans in Nigerian grain markets are currently ranging from about ₦75,000 to ₦105,000 per bag depending on the market and variety, with ...",
  },
];

const chickenHits: MarketHit[] = [
  {
    title: "Chickens in Nigeria for sale ▷ Prices on Jiji.ng",
    link: "https://jiji.ng/74-chickens",
    snippet: "Matured Broiler Chickens. 3500 Per Kg. Live Birds. 5+ years on Jiji.",
  },
  {
    title: "Current price of chicken in Lagos - Facebook",
    link: "https://www.facebook.com/example-chicken",
    snippet:
      "6 days ago ... Live chicken in Lagos is currently around ₦2,700 per kg for organic birds, though prices vary and some sellers quote ₦2,200 per kg or flat rates ...",
  },
  {
    title: "Chickens in Lagos State for sale ▷ Prices on Jiji.ng",
    link: "https://jiji.ng/lagos/74-chickens",
    snippet:
      "Jiji.ng ✓ 347+ Chickens for sale in Lagos State ✓ From ₦ 238 ✓ Verified sellers ✓ All breeds ✓ Start or expand your livestock!",
  },
];

const mixedUnpriced: MarketHit[] = [
  {
    title: "Current Price of Rice and Beans in Nigeria | TikTok",
    link: "https://www.tiktok.com/example",
    snippet:
      'Feb 12, 2024 ... In a recent market vlog, the prices for these staples were revealed, prompting the question, "What are we supposed to eat?" The price of rice ...',
  },
  {
    title: "Price Of Rice, Oils, Noodles, Beans And Other Food Items In Benin ...",
    link: "https://www.facebook.com/example-noodles",
    snippet:
      "Nov 24, 2026 ... She then gestures to shelves stocked with boxed goods, naming prices: Indomie Instant Noodles (Chicken flavor) at 10,500 naira per carton, Tasty ...",
  },
];

describe("askedFoods", () => {
  it("keeps the trader's order and recognises chicken", () => {
    assert.deepEqual(askedFoods("Price of rice, chicken and beans Lagos market Nigeria"), [
      "rice",
      "chicken",
      "beans",
    ]);
  });

  it("keeps salad in a four-food market question", () => {
    assert.deepEqual(
      askedFoods("Price of beans, rice, salad, chicken. Salad and all Lagos market Nigeria"),
      ["beans", "rice", "salad", "chicken"],
    );
  });
});

describe("nairaFigures", () => {
  it("treats a Jiji From price as a floor and a range as a real quote", () => {
    assert.equal(nairaFigures("From ₦ 1420")[0]?.fromFloor, true);
    assert.equal(nairaFigures("ranging from about ₦75,000 per bag")[0]?.fromFloor, false);
    assert.equal(nairaFigures("Imported Rice - 25kg: N38,000.00")[0]?.amount, 38000);
  });
});

describe("pricesForItem", () => {
  it("reads rice bag prices and ignores the Jiji floor", () => {
    const rows = pricesForItem(riceHits, "rice");
    assert.ok(rows.length > 0);
    assert.equal(rows[0]?.figure.amount, 38000);
    assert.ok(rows.every((row) => row.figure.amount !== 1500));
  });

  it("reads beans from Bean/beans snippets and ignores the Jiji floor", () => {
    const rows = pricesForItem(beansHits, "beans");
    assert.ok(rows.some((row) => row.figure.amount === 80000));
    assert.ok(rows.some((row) => row.figure.amount === 75000 || row.figure.amount === 105000));
    assert.ok(rows.every((row) => row.figure.amount !== 1420));
  });

  it("reads chicken per kg and ignores noodles and the Jiji floor", () => {
    const rows = pricesForItem([...chickenHits, ...mixedUnpriced], "chicken");
    assert.ok(rows.some((row) => row.figure.amount === 3500 || row.figure.amount === 2700));
    assert.ok(rows.every((row) => row.figure.amount !== 238 && row.figure.amount !== 10500));
  });

  it("does not borrow a rice figure for beans on a mixed unpriced page", () => {
    assert.equal(pricesForItem(mixedUnpriced, "beans").length, 0);
    assert.equal(pricesForItem(mixedUnpriced, "rice").length, 0);
  });

  it("reads a lettuce price for salad and ignores seed listings", () => {
    const hits: MarketHit[] = [
      {
        title: "Salad Bowl Lettuce Seeds (1000 Seeds) Price in Nigeria - FarmPays",
        link: "https://example.com/seeds",
        snippet: "2950 - Buy Salad Bowl Lettuce Seeds (1000 Seeds) in Nigeria at ₦2950.00.",
      },
      {
        title: "FRESH SALAD DROP IS LIVE! No more searching around Lagos ...",
        link: "https://example.com/salad",
        snippet:
          "Aug 20, 2026 ... White Mushroom - ₦6,000 Brown Mushroom - ₦6,500 Iceberg Lettuce - ₦7,500 Romaine Lettuce - ₦8,500 Celery - ₦7,500 Cherry ...",
      },
    ];
    const rows = pricesForItem(hits, "salad");
    assert.ok(rows.some((row) => row.figure.amount === 7500));
    assert.ok(rows.every((row) => row.figure.amount !== 2950 && row.figure.amount !== 6000));
  });
});

describe("marketProgram", () => {
  it("draws every asked food, including chicken", () => {
    const program = marketProgram({
      query: "Price of rice, chicken and beans Lagos market Nigeria",
      provider: "search1api",
      endpoint: "/search",
      costUsd: 0.003,
      hits: [...riceHits, ...chickenHits, ...beansHits],
      foodHits: { rice: riceHits, chicken: chickenHits, beans: beansHits },
    });
    assert.match(program, /Kpi\("rice"/);
    assert.match(program, /Kpi\("chicken"/);
    assert.match(program, /Kpi\("beans"/);
    assert.match(program, /rice ₦/);
    assert.match(program, /chicken ₦/);
    assert.match(program, /beans ₦/);
    assert.doesNotMatch(program, /Not found/);
  });

  it("draws salad beside beans, rice, and chicken", () => {
    const saladHits: MarketHit[] = [
      {
        title: "FRESH SALAD DROP IS LIVE!",
        link: "https://example.com/salad",
        snippet: "Iceberg Lettuce - ₦7,500 Romaine Lettuce - ₦8,500",
      },
    ];
    const program = marketProgram({
      query: "Price of beans, rice, salad, chicken Lagos market Nigeria",
      provider: "search1api",
      endpoint: "/search",
      costUsd: 0.004,
      hits: [...beansHits, ...riceHits, ...saladHits, ...chickenHits],
      foodHits: { beans: beansHits, rice: riceHits, salad: saladHits, chicken: chickenHits },
    });
    assert.match(program, /Kpi\("salad"/);
    assert.match(program, /salad ₦/);
    assert.match(program, /Ledger unchanged/);
  });
});

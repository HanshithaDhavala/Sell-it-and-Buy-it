/*
 * Soopy decision engine: "Smart Budget & Shopping Advisor".
 * Pure functions only (no DOM) so every rule can be unit tested.
 */
(function (root) {
  "use strict";

  const U = typeof module !== "undefined" && module.exports ? require("./utils") : root.SC_UTILS;

  const URGENCY = { NEED: "need", SOON: "soon", WANT: "want" };
  const MAX_WAIT_MONTHS = 6; // beyond this, saving up is not realistic -> cheaper option
  const SAFE_SHARE = 0.3; // <= 30% of budget: comfortable
  const STRETCH_SHARE = 0.6; // 30-60%: needs a good reason; > 60%: risky
  const GOOD_DEAL_PCT = 30; // discount that counts as a good deal

  function toNonNegative(value) {
    const n = Number(value);
    return Number.isFinite(n) && n >= 0 ? n : 0;
  }

  function normalizeUrgency(value) {
    return Object.values(URGENCY).includes(value) ? value : URGENCY.WANT;
  }

  /**
   * Decide whether to buy now, wait, or look for something cheaper.
   * @param {{price:number, budget:number, monthlySaving?:number, urgency?:string, discountPct?:number}} ctx
   * @returns {{verdict:'buy'|'wait'|'cheaper'|'need-info', headline:string, reasons:string[], tips:string[], monthsToSave:number|null, share:number|null}}
   */
  function evaluatePurchase(ctx) {
    const price = toNonNegative(ctx && ctx.price);
    const budget = toNonNegative(ctx && ctx.budget);
    const saving = toNonNegative(ctx && ctx.monthlySaving);
    const urgency = normalizeUrgency(ctx && ctx.urgency);
    const discount = toNonNegative(ctx && ctx.discountPct);

    if (budget <= 0) {
      return {
        verdict: "need-info",
        headline: "Tell me your budget first",
        reasons: ["I need to know how much you can spend to give useful advice."],
        tips: ["Set your budget in the Soopy budget panel, e.g. 20000."],
        monthsToSave: null,
        share: null,
      };
    }

    const share = price / budget;
    const reasons = [`This costs ${Math.round(share * 100)}% of your budget (${U.formatINR(price)} of ${U.formatINR(budget)}).`];
    const tips = [];
    if (discount >= GOOD_DEAL_PCT) reasons.push(`It is ${discount}% below its original price, which is a good deal.`);

    // Over budget
    if (price > budget) {
      const gap = price - budget;
      const months = saving > 0 ? Math.ceil(gap / saving) : null;
      reasons.push(`You are ${U.formatINR(gap)} short.`);
      if (urgency !== URGENCY.NEED && months !== null && months <= MAX_WAIT_MONTHS) {
        reasons.push(`Saving ${U.formatINR(saving)} a month closes the gap in about ${months} month${months === 1 ? "" : "s"}.`);
        tips.push("Add it to a wishlist and revisit when the budget allows.");
        return { verdict: "wait", headline: "Wait and save up", reasons, tips, monthsToSave: months, share };
      }
      if (months === null) tips.push("Add a monthly saving amount so I can estimate how long it would take.");
      else reasons.push(`That would take about ${months} months, which is a long time.`);
      tips.push("Look at cheaper alternatives in the same category.");
      return { verdict: "cheaper", headline: "Too expensive right now, try a cheaper option", reasons, tips, monthsToSave: months, share };
    }

    // Within budget
    if (share <= SAFE_SHARE) {
      reasons.push("It fits comfortably, so you will still have most of your budget left.");
      return { verdict: "buy", headline: "Buy now", reasons, tips, monthsToSave: 0, share };
    }

    if (share <= STRETCH_SHARE) {
      if (discount >= GOOD_DEAL_PCT || urgency === URGENCY.NEED) {
        reasons.push(urgency === URGENCY.NEED ? "You need it, and it still fits." : "The discount makes it worth buying now.");
        return { verdict: "buy", headline: "Buy now", reasons, tips, monthsToSave: 0, share };
      }
      reasons.push("It is a big part of your budget and the deal is not exceptional.");
      tips.push("Sleep on it for a few days and compare similar listings first.");
      return { verdict: "wait", headline: "Wait a little", reasons, tips, monthsToSave: 0, share };
    }

    // More than 60% of budget
    if (urgency === URGENCY.NEED) {
      reasons.push("It uses most of your budget, but you need it.");
      tips.push("Cut other spending this month to keep an emergency buffer.");
      return { verdict: "buy", headline: "Buy, but trim other spending", reasons, tips, monthsToSave: 0, share };
    }
    reasons.push("It would use most of your budget for something you can live without for now.");
    tips.push("Check cheaper alternatives or wait for a price drop.");
    return { verdict: "wait", headline: "Wait, this is a stretch", reasons, tips, monthsToSave: 0, share };
  }

  /** Cheapest-value alternatives: same category, within budget, best discount first. */
  function findAlternatives(products, product, budget, limit = 3) {
    const cap = toNonNegative(budget);
    return products
      .filter((p) => p.id !== product.id && p.category === product.category && p.price < product.price && (cap === 0 || p.price <= cap))
      .sort((a, b) => U.discountPercent(b.price, b.originalPrice) - U.discountPercent(a.price, a.originalPrice) || a.price - b.price)
      .slice(0, limit);
  }

  /** Review the cart against the budget and suggest what to drop if it is too much. */
  function adviseCart(cart, budget) {
    const total = cart.reduce((sum, item) => sum + toNonNegative(item.price), 0);
    const cap = toNonNegative(budget);
    if (cart.length === 0) return { status: "empty", total, message: "Your cart is empty." };
    if (cap <= 0) return { status: "need-budget", total, message: `Your cart totals ${U.formatINR(total)}. Set a budget and I will check it.` };
    if (total <= cap) {
      return { status: "ok", total, message: `Your cart (${U.formatINR(total)}) is within your ${U.formatINR(cap)} budget.`, remove: [] };
    }
    // Drop the items with the weakest deals first until the cart fits.
    const ranked = cart
      .map((item, index) => ({ item, index, d: U.discountPercent(item.price, item.originalPrice) }))
      .sort((a, b) => a.d - b.d || b.item.price - a.item.price);
    const remove = [];
    let running = total;
    for (const entry of ranked) {
      if (running <= cap) break;
      remove.push(entry.item.name);
      running -= entry.item.price;
    }
    const fits = running <= cap;
    return {
      status: "over",
      total,
      over: total - cap,
      remove,
      message:
        `Your cart (${U.formatINR(total)}) is ${U.formatINR(total - cap)} over budget. ` +
        (fits ? `Removing ${remove.join(", ")} would bring it within budget.` : "Even removing everything weak, you need a bigger budget."),
    };
  }

  const CATEGORY_WORDS = {
    Electronics: ["phone", "laptop", "headphone", "electronic", "tablet", "ipad", "macbook", "iphone"],
    Fashion: ["jacket", "dress", "shoe", "sneaker", "bag", "fashion", "cloth"],
    Home: ["sofa", "table", "bed", "home", "decor"],
    Books: ["book", "novel", "read"],
    Art: ["art", "painting", "vase"],
    Kids: ["kid", "toy", "lego", "child", "bicycle"],
    Furniture: ["chair", "shelf", "furniture", "desk"],
    Appliances: ["washing", "microwave", "appliance", "fridge"],
    Sports: ["yoga", "dumbbell", "sport", "gym", "fitness"],
    Pets: ["pet", "dog", "cat"],
  };

  const FAQ = [
    ["shipping", "Shipping is arranged directly between buyer and seller. Agree on delivery details in the chat."],
    ["return", "Check the condition carefully before buying and agree on return terms with the seller."],
    ["payment", "Payment is arranged with the seller. Most people use UPI, bank transfer or cash on delivery."],
    ["sell", "Click Sell, add a photo, price and description, and your item is listed."],
    ["trust", "Build trust with honest descriptions and clear communication with the other person."],
    ["quality", "Check the condition label, rating and description, and ask the seller questions in chat."],
  ];

  function detectCategory(text) {
    const lower = text.toLowerCase();
    for (const [category, words] of Object.entries(CATEGORY_WORDS)) {
      if (lower.includes(category.toLowerCase()) || words.some((w) => lower.includes(w))) return category;
    }
    return null;
  }

  /**
   * Work out what the user asked. Returns an intent object the UI can act on.
   * Intents: set-budget, set-saving, recommend, check-cart, faq, help.
   */
  function parseIntent(text) {
    const raw = String(text ?? "").trim();
    const lower = raw.toLowerCase();
    if (!raw) return { type: "help" };

    const amount = U.parseAmount(lower);
    if (/\bsav(e|ing|ings)\b.*(month|per)|per month|monthly/.test(lower) && amount !== null) {
      return { type: "set-saving", amount };
    }
    if (/\bcart\b|\bbasket\b/.test(lower)) return { type: "check-cart" };
    if (/\bbudget\b/.test(lower) && amount !== null && !/under|below|within|less than/.test(lower)) {
      return { type: "set-budget", amount };
    }
    const category = detectCategory(lower);
    if (category || /recommend|suggest|find|show|best|deal|cheap|under|below|within/.test(lower)) {
      return { type: "recommend", category, maxPrice: amount };
    }
    for (const [key, answer] of FAQ) if (lower.includes(key)) return { type: "faq", answer };
    return { type: "help" };
  }

  /** Best-value picks for a category and price cap. */
  function recommend(products, { category, maxPrice, limit = 3 }) {
    return products
      .filter((p) => (!category || p.category === category) && (!maxPrice || p.price <= maxPrice))
      .sort((a, b) => U.discountPercent(b.price, b.originalPrice) - U.discountPercent(a.price, a.originalPrice) || b.rating - a.rating)
      .slice(0, limit);
  }

  /** Is the user asking for a buy/wait verdict ("should I buy...", "is it worth...", "can I afford...")? */
  function isAdviceQuestion(text) {
    return /\b(should i|worth|afford|can i buy|good deal|buy or wait)\b/i.test(String(text ?? ""));
  }

  /** Find the product a message talks about, or null when it is unclear. */
  function matchProduct(products, text) {
    const words = new Set(String(text ?? "").toLowerCase().split(/[^a-z0-9]+/).filter(Boolean));
    let best = null;
    let bestScore = 0;
    let tie = false;
    for (const p of products) {
      const tokens = p.name.toLowerCase().split(/[^a-z0-9]+/).filter((t) => t.length >= 4 || /\d/.test(t));
      if (tokens.length === 0) continue;
      const hits = tokens.filter((t) => words.has(t)).length;
      const score = hits === tokens.length ? hits + 10 : hits; // a full-name match always wins
      if (score > bestScore) { best = p; bestScore = score; tie = false; }
      else if (score === bestScore && score > 0) tie = true;
    }
    return bestScore > 0 && !tie ? best : null;
  }

  const api = { isAdviceQuestion, matchProduct, evaluatePurchase, findAlternatives, adviseCart, parseIntent, recommend, detectCategory, URGENCY, MAX_WAIT_MONTHS };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  else root.SC_ASSISTANT = api;
})(typeof self !== "undefined" ? self : this);

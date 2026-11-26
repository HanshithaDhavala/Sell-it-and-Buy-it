const test = require("node:test");
const assert = require("node:assert/strict");
const A = require("../js/assistant");
const { PRODUCTS } = require("../js/data");

test("needs a budget before advising", () => {
  assert.equal(A.evaluatePurchase({ price: 1000, budget: 0 }).verdict, "need-info");
  assert.equal(A.evaluatePurchase({}).verdict, "need-info");
});

test("cheap item relative to budget -> buy", () => {
  const r = A.evaluatePurchase({ price: 2000, budget: 20000 });
  assert.equal(r.verdict, "buy");
});

test("mid-priced item needs a good deal or a need", () => {
  assert.equal(A.evaluatePurchase({ price: 8000, budget: 20000 }).verdict, "wait");
  assert.equal(A.evaluatePurchase({ price: 8000, budget: 20000, discountPct: 40 }).verdict, "buy");
  assert.equal(A.evaluatePurchase({ price: 8000, budget: 20000, urgency: "need" }).verdict, "buy");
});

test("most of the budget -> wait unless it is a need", () => {
  assert.equal(A.evaluatePurchase({ price: 15000, budget: 20000 }).verdict, "wait");
  const need = A.evaluatePurchase({ price: 15000, budget: 20000, urgency: "need" });
  assert.equal(need.verdict, "buy");
  assert.match(need.headline, /trim/i);
});

test("over budget: wait if savings close the gap quickly", () => {
  const r = A.evaluatePurchase({ price: 25000, budget: 20000, monthlySaving: 2500 });
  assert.equal(r.verdict, "wait");
  assert.equal(r.monthsToSave, 2);
});

test("over budget: cheaper option when gap is too long or urgent", () => {
  assert.equal(A.evaluatePurchase({ price: 90000, budget: 20000, monthlySaving: 1000 }).verdict, "cheaper");
  assert.equal(A.evaluatePurchase({ price: 25000, budget: 20000, monthlySaving: 5000, urgency: "need" }).verdict, "cheaper");
  const noSaving = A.evaluatePurchase({ price: 25000, budget: 20000 });
  assert.equal(noSaving.verdict, "cheaper");
  assert.equal(noSaving.monthsToSave, null);
});

test("bad input never throws and unknown urgency falls back to 'want'", () => {
  const r = A.evaluatePurchase({ price: "abc", budget: -5, urgency: "whatever" });
  assert.equal(r.verdict, "need-info");
  assert.equal(A.evaluatePurchase({ price: 100, budget: 1000, urgency: "zzz" }).verdict, "buy");
});

test("findAlternatives stays in category, under price and budget", () => {
  const phone = PRODUCTS.find((p) => p.name === "iPhone 15 Pro");
  const alts = A.findAlternatives(PRODUCTS, phone, 80000);
  assert.ok(alts.length > 0 && alts.length <= 3);
  for (const p of alts) {
    assert.equal(p.category, "Electronics");
    assert.ok(p.price < phone.price && p.price <= 80000);
    assert.notEqual(p.id, phone.id);
  }
});

test("adviseCart handles every state", () => {
  assert.equal(A.adviseCart([], 1000).status, "empty");
  assert.equal(A.adviseCart([{ price: 500 }], 0).status, "need-budget");
  assert.equal(A.adviseCart([{ name: "A", price: 500 }], 1000).status, "ok");
  const cart = [
    { name: "Big deal", price: 6000, originalPrice: 12000 },
    { name: "No deal", price: 5000, originalPrice: 5000 },
  ];
  const r = A.adviseCart(cart, 7000);
  assert.equal(r.status, "over");
  assert.deepEqual(r.remove, ["No deal"]);
  assert.equal(r.over, 4000);
});

test("parseIntent routes messages", () => {
  assert.deepEqual(A.parseIntent("my budget is 20k"), { type: "set-budget", amount: 20000 });
  assert.deepEqual(A.parseIntent("I can save 2000 per month"), { type: "set-saving", amount: 2000 });
  assert.equal(A.parseIntent("is my cart ok?").type, "check-cart");
  const rec = A.parseIntent("show me a phone under 50000");
  assert.equal(rec.type, "recommend");
  assert.equal(rec.category, "Electronics");
  assert.equal(rec.maxPrice, 50000);
  assert.equal(A.parseIntent("how does shipping work").type, "faq");
  assert.equal(A.parseIntent("").type, "help");
  assert.equal(A.parseIntent("asdf qwer").type, "help");
});

test("recommend respects category and price cap", () => {
  const picks = A.recommend(PRODUCTS, { category: "Books", maxPrice: 500 });
  assert.ok(picks.length > 0);
  assert.ok(picks.every((p) => p.category === "Books" && p.price <= 500));
});

test("isAdviceQuestion and matchProduct", () => {
  assert.equal(A.isAdviceQuestion("Should I buy the iPhone 15 Pro?"), true);
  assert.equal(A.isAdviceQuestion("show me books"), false);
  assert.equal(A.matchProduct(PRODUCTS, "should I buy the iphone 15 pro").name, "iPhone 15 Pro");
  assert.equal(A.matchProduct(PRODUCTS, "is the macbook worth it").name, "MacBook Pro M3");
  assert.equal(A.matchProduct(PRODUCTS, "is it worth it"), null);
  assert.equal(A.matchProduct(PRODUCTS, ""), null);
});

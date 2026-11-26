const test = require("node:test");
const assert = require("node:assert/strict");
const U = require("../js/utils");

test("escapeHtml neutralises markup", () => {
  assert.equal(U.escapeHtml('<img src=x onerror="alert(1)">'), "&lt;img src=x onerror=&quot;alert(1)&quot;&gt;");
  assert.equal(U.escapeHtml(null), "");
  assert.equal(U.escapeHtml("it's & ok"), "it&#39;s &amp; ok");
});

test("safeImageUrl allows https and image data URLs only", () => {
  assert.equal(U.safeImageUrl("https://example.com/a.jpg"), "https://example.com/a.jpg");
  assert.equal(U.safeImageUrl("data:image/png;base64,AAAA"), "data:image/png;base64,AAAA");
  assert.equal(U.safeImageUrl("javascript:alert(1)"), U.FALLBACK_IMAGE);
  assert.equal(U.safeImageUrl("http://insecure.com/a.jpg"), U.FALLBACK_IMAGE);
  assert.equal(U.safeImageUrl("data:text/html;base64,AAAA"), U.FALLBACK_IMAGE);
});

test("parseAmount understands common Indian money formats", () => {
  assert.equal(U.parseAmount("my budget is 20000"), 20000);
  assert.equal(U.parseAmount("₹20,000"), 20000);
  assert.equal(U.parseAmount("under 5k"), 5000);
  assert.equal(U.parseAmount("1.5 lakh"), 150000);
  assert.equal(U.parseAmount("2 crore"), 20000000);
  assert.equal(U.parseAmount("no numbers here"), null);
  assert.equal(U.parseAmount(undefined), null);
});

test("formatINR and discountPercent", () => {
  assert.equal(U.formatINR(125000), "₹1,25,000");
  assert.equal(U.formatINR("abc"), "₹0");
  assert.equal(U.discountPercent(75, 100), 25);
  assert.equal(U.discountPercent(100, 100), 0);
  assert.equal(U.discountPercent(100, null), 0);
});

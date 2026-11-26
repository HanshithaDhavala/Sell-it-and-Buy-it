/* Small, dependency-free helpers shared by the app and the tests. */
(function (root) {
  "use strict";

  const HTML_ESCAPES = { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" };

  /** Escape text so it is safe to place inside HTML (prevents XSS). */
  function escapeHtml(value) {
    return String(value ?? "").replace(/[&<>"']/g, (ch) => HTML_ESCAPES[ch]);
  }

  /** Only allow https images or uploaded data:image URLs; anything else falls back. */
  const FALLBACK_IMAGE =
    "data:image/svg+xml;utf8," +
    encodeURIComponent(
      '<svg xmlns="http://www.w3.org/2000/svg" width="400" height="400"><rect width="100%" height="100%" fill="#e5e7eb"/><text x="50%" y="50%" text-anchor="middle" fill="#6b7280" font-size="24" font-family="sans-serif">No image</text></svg>'
    );

  function safeImageUrl(url) {
    const value = String(url ?? "");
    if (/^https:\/\//i.test(value)) return value;
    if (/^data:image\/(png|jpe?g|gif|webp);base64,[a-z0-9+/=]+$/i.test(value)) return value;
    return FALLBACK_IMAGE;
  }

  /** Format a number as Indian rupees, e.g. 125000 -> "₹1,25,000". */
  function formatINR(amount) {
    const n = Number(amount);
    if (!Number.isFinite(n)) return "₹0";
    return "₹" + Math.round(n).toLocaleString("en-IN");
  }

  /**
   * Pull the first money amount out of free text.
   * Understands "20000", "20,000", "₹5k", "1.5 lakh", "2 crore", "3 l".
   * Returns null when nothing usable is found.
   */
  function parseAmount(text) {
    const match = String(text ?? "")
      .toLowerCase()
      .replace(/,/g, "")
      .match(/(\d+(?:\.\d+)?)\s*(crore|cr|lakhs?|lacs?|lac|k|thousand)?\b/);
    if (!match) return null;
    const base = parseFloat(match[1]);
    const unit = match[2];
    let multiplier = 1;
    if (unit === "k" || unit === "thousand") multiplier = 1e3;
    else if (unit && /^(lakh|lakhs|lac|lacs)$/.test(unit)) multiplier = 1e5;
    else if (unit === "crore" || unit === "cr") multiplier = 1e7;
    const value = base * multiplier;
    return Number.isFinite(value) ? Math.round(value) : null;
  }

  /** Percentage discount between original and current price (0 when unknown). */
  function discountPercent(price, originalPrice) {
    if (!originalPrice || originalPrice <= 0 || price >= originalPrice) return 0;
    return Math.round(((originalPrice - price) / originalPrice) * 100);
  }

  /** Delay a function until the user stops triggering it (used for search). */
  function debounce(fn, ms) {
    let timer;
    return function (...args) {
      clearTimeout(timer);
      timer = setTimeout(() => fn.apply(this, args), ms);
    };
  }

  const api = { escapeHtml, safeImageUrl, formatINR, parseAmount, discountPercent, debounce, FALLBACK_IMAGE };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  else root.SC_UTILS = api;
})(typeof self !== "undefined" ? self : this);

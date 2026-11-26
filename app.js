/* ShopCircle UI. Business rules live in assistant.js / utils.js (unit tested). */
(function () {
  "use strict";

  const U = window.SC_UTILS;
  const A = window.SC_ASSISTANT;
  const { escapeHtml: esc, formatINR, safeImageUrl, discountPercent } = U;

  // ---------- Safe storage (works even if the browser blocks it) ----------
  const store = {
    get(key, fallback) {
      try { const v = localStorage.getItem(key); return v === null ? fallback : JSON.parse(v); } catch { return fallback; }
    },
    set(key, value) { try { localStorage.setItem(key, JSON.stringify(value)); } catch { /* ignore */ } },
  };

  // ---------- State ----------
  const THEMES = ["nature", "rainbow", "water", "bts", "floral", "rough", "summer", "ocean", "forest", "sunset", "galaxy"];
  let products = [...window.SC_DATA.PRODUCTS];
  let cartIds = store.get("sc_cart", []).filter((id) => products.some((p) => p.id === id));
  let profile = Object.assign({ budget: 0, monthlySaving: 0, urgency: "want" }, store.get("sc_profile", {}));
  let currentUser = null;
  let uploadedImages = [];
  let currentChat = null;
  let openProductId = null;
  let lastFocus = null;
  let toastTimer;

  const conversations = [
    { id: 1, name: "Raj - iPhone Seller", lastMessage: "Can we negotiate?" },
    { id: 2, name: "Sarah - Jacket Buyer", lastMessage: "Is it available?" },
    { id: 3, name: "Priya - Book Reader", lastMessage: "Interested in bulk" },
  ];
  const chatMessages = {
    1: [{ sender: "other", text: "Hi, thanks for your interest!" }],
    2: [{ sender: "other", text: "Is it available?" }],
    3: [{ sender: "other", text: "Interested in bulk orders?" }],
  };

  const $ = (id) => document.getElementById(id);
  const cartItems = () => cartIds.map((id) => products.find((p) => p.id === id)).filter(Boolean);

  // ---------- Small UI helpers ----------
  function toast(message) {
    const el = $("toast");
    el.textContent = message;
    el.hidden = false;
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => { el.hidden = true; }, 3000);
  }

  function setTheme(theme) {
    if (!THEMES.includes(theme)) theme = "nature";
    document.body.className = "theme-" + theme;
    store.set("sc_theme", theme);
  }

  function showPage(pageId) {
    document.querySelectorAll(".page").forEach((p) => p.classList.remove("active"));
    $(pageId).classList.add("active");
    document.querySelectorAll(".nav-btn").forEach((b) => {
      if (b.dataset.page === pageId) b.setAttribute("aria-current", "page"); else b.removeAttribute("aria-current");
    });
    if (pageId === "browse") filterProducts();
    if (pageId === "cart") renderCart();
    if (pageId === "chat") loadConversations();
    if (pageId === "home") renderHome();
    window.scrollTo({ top: 0 });
    $("main").focus({ preventScroll: true });
  }

  function updateCartCount() {
    const badge = $("cartCount");
    badge.textContent = cartIds.length;
    badge.hidden = cartIds.length === 0;
  }

  // ---------- Modals (focus trap + Escape) ----------
  function openModal(id) {
    lastFocus = document.activeElement;
    const modal = $(id);
    modal.classList.add("active");
    const target = modal.querySelector("input, button, select, textarea");
    if (target) target.focus();
  }
  function closeModal(id) {
    $(id).classList.remove("active");
    if (lastFocus && document.contains(lastFocus)) lastFocus.focus();
  }
  document.addEventListener("keydown", (e) => {
    const modal = document.querySelector(".modal.active");
    if (e.key === "Escape") {
      if ($("productModal").classList.contains("active")) closeModal("productModal");
      else if ($("soopyChat").classList.contains("open")) toggleSoopy(false);
      $("themeMenu").classList.add("hidden");
      return;
    }
    if (e.key === "Tab" && modal) {
      const focusable = [...modal.querySelectorAll("button, input, select, textarea, a[href]")].filter((el) => !el.disabled && el.offsetParent !== null);
      if (!focusable.length) return;
      const first = focusable[0], last = focusable[focusable.length - 1];
      if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus(); }
      else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
    }
  });

  // ---------- Auth (demo only: no backend, nothing stored) ----------
  function login(name) {
    currentUser = name;
    $("loginModal").classList.remove("active");
    $("signupModal").classList.remove("active");
    showPage("home");
    toast("Welcome, " + name + "!");
  }
  function handleLogin(e) {
    e.preventDefault();
    const user = $("username").value.trim();
    const pass = $("password").value;
    if (!user || !pass) { $("loginError").textContent = "Please enter your username and password."; return; }
    $("loginError").textContent = "";
    $("password").value = "";
    login(user.slice(0, 40));
  }
  function handleSignup(e) {
    e.preventDefault();
    const name = $("signupName").value.trim();
    const email = $("signupEmail").value.trim();
    const pass = $("signupPassword").value;
    const err = $("signupError");
    if (!name) { err.textContent = "Please enter your name."; return; }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) { err.textContent = "Please enter a valid email."; return; }
    if (pass.length < 6) { err.textContent = "Password must be at least 6 characters."; return; }
    err.textContent = "";
    $("signupPassword").value = "";
    login(name);
  }
  function logout() {
    currentUser = null;
    cartIds = [];
    store.set("sc_cart", cartIds);
    updateCartCount();
    openModal("loginModal");
    showPage("home");
  }

  // ---------- Products ----------
  function renderProductCard(p) {
    const savings = discountPercent(p.price, p.originalPrice);
    return `
      <article class="product-card bg-white rounded-xl overflow-hidden border-2 border-gray-100 hover:border-purple-300">
        <button type="button" class="block w-full text-left" data-action="open-product" data-id="${p.id}" aria-label="View details for ${esc(p.name)}">
          <div class="relative">
            <img src="${esc(safeImageUrl(p.image))}" alt="${esc(p.name)}" loading="lazy" width="400" height="400" class="w-full h-40 object-cover">
            ${savings > 0 ? `<span class="absolute top-2 right-2 bg-red-700 text-white px-2 py-1 rounded font-bold text-sm">-${savings}%</span>` : ""}
          </div>
          <div class="p-4 pb-2">
            <h3 class="font-bold text-gray-800 line-clamp-2 mb-2">${esc(p.name)}</h3>
            <p class="text-sm text-gray-700 mb-1"><span aria-hidden="true" class="text-yellow-600">★</span> <span class="font-semibold">${esc(p.rating)}</span> <span class="text-xs text-gray-600">(${esc(p.reviews)} reviews)</span></p>
            <p class="text-sm text-gray-600 mb-2">${esc(p.location || "India")}</p>
            <p class="flex items-baseline gap-2"><span class="text-xl font-bold text-purple-700">${formatINR(p.price)}</span>
              ${p.originalPrice ? `<span class="text-xs text-gray-500 line-through">${formatINR(p.originalPrice)}</span>` : ""}</p>
          </div>
        </button>
        <div class="px-4 pb-4">
          <button type="button" data-action="add-to-cart" data-id="${p.id}" class="w-full bg-gradient-to-r from-purple-700 to-pink-700 text-white py-2 rounded-lg font-bold hover:shadow-lg">Add to Cart</button>
        </div>
      </article>`;
  }

  function renderHome() {
    $("featuredProducts").innerHTML = products.slice(0, 8).map(renderProductCard).join("");
  }

  function filterProducts() {
    const search = $("searchInput").value.trim().toLowerCase();
    const category = $("categoryFilter").value;
    const condition = $("conditionFilter").value;
    const price = $("priceFilter").value;
    const list = products.filter((p) => {
      const text = (p.name + " " + p.description).toLowerCase();
      if (search && !text.includes(search)) return false;
      if (category && p.category !== category) return false;
      if (condition && p.condition !== condition) return false;
      if (price === "0-1000" && p.price > 1000) return false;
      if (price === "1000-10000" && (p.price < 1000 || p.price > 10000)) return false;
      if (price === "10000+" && p.price <= 10000) return false;
      return true;
    });
    $("productsGrid").innerHTML = list.length
      ? list.map(renderProductCard).join("")
      : '<p class="col-span-full text-center text-white text-lg hero-text">No products match your filters.</p>';
    $("resultCount").textContent = `${list.length} product${list.length === 1 ? "" : "s"} found`;
  }

  // ---------- Smart advice UI ----------
  function adviceHtml(result) {
    const list = (items) => items.length ? `<ul class="list-disc ml-5 mt-1 text-sm">${items.map((t) => `<li>${esc(t)}</li>`).join("")}</ul>` : "";
    return `<div class="verdict verdict-${esc(result.verdict)}">
      <p class="font-bold">${esc(result.headline)}</p>${list(result.reasons)}${list(result.tips)}</div>`;
  }

  function productAdvice(p) {
    return A.evaluatePurchase({
      price: p.price, budget: profile.budget, monthlySaving: profile.monthlySaving,
      urgency: profile.urgency, discountPct: discountPercent(p.price, p.originalPrice),
    });
  }

  /** Cheaper options within budget; if none fit, show the closest cheaper ones instead. */
  function alternativesFor(p) {
    const within = A.findAlternatives(products, p, profile.budget);
    return within.length ? within : A.findAlternatives(products, p, 0);
  }

  function miniCards(list) {
    return list.map((p) => `<button type="button" class="mini-card" data-action="open-product" data-id="${p.id}">
      <img src="${esc(safeImageUrl(p.image))}" alt="" loading="lazy" width="44" height="44">
      <span class="text-xs text-gray-800"><strong class="block">${esc(p.name)}</strong>${formatINR(p.price)}${discountPercent(p.price, p.originalPrice) ? ` · ${discountPercent(p.price, p.originalPrice)}% off` : ""}</span></button>`).join("");
  }

  function openProduct(id) {
    const p = products.find((x) => x.id === id);
    if (!p) return;
    openProductId = id;
    const savings = discountPercent(p.price, p.originalPrice);
    const result = productAdvice(p);
    const alts = result.verdict === "cheaper" || result.verdict === "wait" ? alternativesFor(p) : [];
    $("productDetails").innerHTML = `
      <div class="grid grid-cols-1 md:grid-cols-2 gap-8">
        <div>
          <img src="${esc(safeImageUrl(p.image))}" alt="${esc(p.name)}" class="w-full rounded-lg mb-4">
          <button type="button" data-action="add-to-cart" data-id="${p.id}" class="w-full bg-gradient-to-r from-purple-700 to-pink-700 text-white py-3 rounded-lg font-bold hover:shadow-lg mb-3">Add to Cart</button>
          <button type="button" data-action="contact-seller" class="w-full border-2 border-purple-700 text-purple-700 py-3 rounded-lg font-bold hover:bg-purple-50"><i class="fas fa-comments" aria-hidden="true"></i> Contact Seller</button>
        </div>
        <div>
          <h2 id="productTitle" class="text-3xl font-bold text-gray-800 mb-3">${esc(p.name)}</h2>
          <p class="mb-4 text-gray-700"><span class="text-yellow-600" aria-hidden="true">★</span> ${esc(p.rating)} (${esc(p.reviews)} reviews)</p>
          <div class="bg-purple-50 p-4 rounded-lg mb-4 border-2 border-purple-200">
            <p class="text-4xl font-bold text-purple-700">${formatINR(p.price)}</p>
            ${p.originalPrice ? `<p class="text-gray-600 line-through">${formatINR(p.originalPrice)}</p><p class="text-green-800 font-bold">Save ${savings}%</p>` : ""}
          </div>
          <div class="mb-4" aria-live="polite">
            <p class="font-bold text-gray-800 mb-1">🤖 Soopy says</p>
            ${adviceHtml(result)}
            ${profile.budget > 0 ? "" : '<button type="button" data-action="open-soopy" class="mt-2 text-purple-700 underline font-semibold text-sm">Set my budget</button>'}
            ${alts.length ? `<p class="text-sm font-semibold mt-3 text-gray-800">Cheaper options:</p>${miniCards(alts)}` : ""}
          </div>
          <dl class="space-y-2 text-gray-800">
            <div class="flex justify-between p-3 bg-gray-50 rounded-lg"><dt>Condition:</dt><dd class="font-bold">${esc(p.condition)}</dd></div>
            <div class="flex justify-between p-3 bg-gray-50 rounded-lg"><dt>Seller:</dt><dd class="font-bold">${esc(p.seller)}</dd></div>
            <div class="flex justify-between p-3 bg-gray-50 rounded-lg"><dt>Category:</dt><dd class="font-bold">${esc(p.category)}</dd></div>
          </dl>
          <p class="bg-blue-50 p-4 rounded-lg border-2 border-blue-200 mt-4 text-sm text-gray-800">${esc(p.description)}</p>
        </div>
      </div>`;
    if (!$("productModal").classList.contains("active")) openModal("productModal");
  }

  // ---------- Cart ----------
  function addToCart(id) {
    const p = products.find((x) => x.id === id);
    if (!p) return;
    if (cartIds.includes(id)) { toast(p.name + " is already in your cart."); return; }
    cartIds.push(id);
    store.set("sc_cart", cartIds);
    updateCartCount();
    toast("✅ " + p.name + " added to cart");
  }
  function removeFromCart(id) {
    cartIds = cartIds.filter((x) => x !== id);
    store.set("sc_cart", cartIds);
    updateCartCount();
    renderCart();
  }
  function renderCart() {
    const el = $("cartContent");
    const items = cartItems();
    if (!items.length) {
      el.innerHTML = `<div class="text-center py-16"><i class="fas fa-shopping-cart text-6xl text-gray-400 mb-4" aria-hidden="true"></i>
        <p class="text-xl text-gray-700 mb-6">Your cart is empty</p>
        <button type="button" data-action="show-page" data-page="browse" class="bg-gradient-to-r from-purple-700 to-pink-700 text-white px-8 py-3 rounded-lg font-bold">Start Shopping</button></div>`;
      return;
    }
    const advice = A.adviseCart(items, profile.budget);
    const total = advice.total;
    const verdict = advice.status === "over" ? "cheaper" : advice.status === "ok" ? "buy" : "need-info";
    el.innerHTML = `<div class="grid grid-cols-1 lg:grid-cols-3 gap-8">
      <ul class="lg:col-span-2 space-y-4">${items.map((item) => `
        <li class="bg-white rounded-xl border-2 border-purple-200 p-4 flex gap-4 items-center">
          <img src="${esc(safeImageUrl(item.image))}" alt="${esc(item.name)}" class="w-24 h-24 object-cover rounded-lg">
          <div class="flex-1"><h2 class="font-bold text-gray-800 text-lg">${esc(item.name)}</h2>
            <p class="text-sm text-gray-600">${esc(item.seller)}</p>
            <p class="text-2xl font-bold text-purple-700">${formatINR(item.price)}</p></div>
          <button type="button" data-action="remove-from-cart" data-id="${item.id}" class="text-gray-600 hover:text-red-700 text-2xl px-2" aria-label="Remove ${esc(item.name)} from cart">✕</button>
        </li>`).join("")}</ul>
      <div class="bg-white rounded-xl border-2 border-purple-200 p-6 h-fit">
        <h2 class="text-xl font-bold text-gray-800 mb-4">Order Summary</h2>
        <p class="flex justify-between font-bold text-lg text-gray-900 border-b-2 border-gray-200 pb-3 mb-4"><span>Total:</span><span>${formatINR(total)}</span></p>
        <div class="verdict verdict-${verdict} mb-4 text-sm"><p class="font-bold">🤖 Soopy</p><p>${esc(advice.message)}</p></div>
        <button type="button" data-action="checkout" class="w-full bg-gradient-to-r from-purple-700 to-pink-700 text-white py-3 rounded-lg font-bold hover:shadow-lg mb-3">Checkout</button>
        <button type="button" data-action="show-page" data-page="browse" class="w-full border-2 border-purple-700 text-purple-700 py-3 rounded-lg font-bold hover:bg-purple-50">Continue Shopping</button>
      </div></div>`;
  }
  function checkout() {
    if (!cartIds.length) return;
    cartIds = [];
    store.set("sc_cart", cartIds);
    updateCartCount();
    renderCart();
    toast("🎉 Demo checkout complete. No payment was taken.");
  }

  // ---------- Selling ----------
  function handleImageUpload(e) {
    const files = [...e.target.files].slice(0, 5);
    const preview = $("imagePreview");
    const err = $("sellError");
    preview.innerHTML = "";
    uploadedImages = [];
    err.textContent = "";
    files.forEach((file) => {
      if (!/^image\/(png|jpeg|webp|gif)$/.test(file.type)) { err.textContent = "Only PNG, JPG, WEBP or GIF images are allowed."; return; }
      if (file.size > 2 * 1024 * 1024) { err.textContent = file.name + " is larger than 2 MB."; return; }
      const reader = new FileReader();
      reader.onload = (ev) => {
        uploadedImages.push(ev.target.result);
        const img = document.createElement("img");
        img.src = ev.target.result;
        img.alt = "Preview of " + file.name;
        img.className = "w-full h-24 object-cover rounded-lg border-2 border-purple-200";
        preview.appendChild(img);
      };
      reader.readAsDataURL(file);
    });
  }
  function handleSell(e) {
    e.preventDefault();
    const err = $("sellError");
    const name = $("itemName").value.trim();
    const category = $("itemCategory").value;
    const condition = $("itemCondition").value;
    const location = $("itemLocation").value.trim();
    const description = $("itemDescription").value.trim();
    const price = parseInt($("askingPrice").value, 10);
    const orig = parseInt($("originalPrice").value, 10);
    if (!uploadedImages.length) { err.textContent = "Please upload at least one image."; return; }
    if (!name || !category || !condition || !location || !description) { err.textContent = "Please fill in all required fields."; return; }
    if (!Number.isFinite(price) || price <= 0) { err.textContent = "Enter a valid asking price."; return; }
    err.textContent = "";
    products.unshift({
      id: Math.max(0, ...products.map((p) => p.id)) + 1, name, category, condition, price,
      originalPrice: Number.isFinite(orig) && orig > price ? orig : null,
      image: uploadedImages[0], seller: currentUser || "You", rating: 5, reviews: 0, description, location,
    });
    e.target.reset();
    uploadedImages = [];
    $("imagePreview").innerHTML = "";
    toast("🎉 Item listed! Find it in Browse.");
    showPage("browse");
  }

  // ---------- Seller chat ----------
  function loadConversations() {
    $("conversationsList").innerHTML = conversations.map((c) => `
      <button type="button" data-action="select-chat" data-id="${c.id}" class="block w-full text-left p-3 rounded-lg hover:bg-purple-100 ${currentChat === c.id ? "bg-purple-100" : ""}">
        <span class="block font-semibold text-gray-800">${esc(c.name)}</span>
        <span class="block text-xs text-gray-600 line-clamp-1">${esc(c.lastMessage)}</span></button>`).join("");
  }
  function selectChat(id) {
    currentChat = id;
    const c = conversations.find((x) => x.id === id);
    if (!c) return;
    $("chatHeader").innerHTML = `<p class="font-bold text-lg text-gray-800">${esc(c.name)}</p>`;
    $("chatForm").classList.remove("hidden");
    loadConversations();
    loadChatMessages();
    $("messageInput").focus();
  }
  function loadChatMessages() {
    const area = $("chatMessages");
    area.innerHTML = (chatMessages[currentChat] || []).map((m) =>
      `<div class="chat-bubble ${m.sender === "user" ? "user" : "ai"}">${esc(m.text)}</div>`).join("");
    area.scrollTop = area.scrollHeight;
  }
  function sendMessage(e) {
    e.preventDefault();
    const input = $("messageInput");
    const text = input.value.trim();
    if (!text || currentChat === null) return;
    chatMessages[currentChat].push({ sender: "user", text });
    const conv = conversations.find((c) => c.id === currentChat);
    if (conv) conv.lastMessage = text;
    input.value = "";
    loadChatMessages();
    loadConversations();
  }

  // ---------- Soopy ----------
  function toggleSoopy(force) {
    const panel = $("soopyChat");
    const open = typeof force === "boolean" ? force : !panel.classList.contains("open");
    panel.classList.toggle("open", open);
    $("soopyToggle").hidden = open;
    $("soopyToggle").setAttribute("aria-expanded", String(open));
    if (open) {
      $("profBudget").value = profile.budget || "";
      $("profSaving").value = profile.monthlySaving || "";
      $("profUrgency").value = profile.urgency;
      if (!$("soopyMessages").children.length) {
        addSoopy("Hi! I'm Soopy 👋 Tell me your budget and I'll say whether to buy now, wait, or pick something cheaper. Try: \"my budget is 20000\" or \"should I buy the MacBook?\"", "ai");
      }
      $("soopyInput").focus();
    } else {
      $("soopyToggle").focus();
    }
  }

  function addSoopy(text, sender, extraHtml) {
    const box = $("soopyMessages");
    const bubble = document.createElement("div");
    bubble.className = "chat-bubble " + sender;
    bubble.textContent = text;
    if (extraHtml) {
      const extra = document.createElement("div");
      extra.innerHTML = extraHtml; // built only from escaped values
      bubble.appendChild(extra);
    }
    box.appendChild(bubble);
    box.scrollTop = box.scrollHeight;
  }

  function saveProfile(patch, silent) {
    profile = Object.assign({}, profile, patch);
    store.set("sc_profile", profile);
    $("profBudget").value = profile.budget || "";
    $("profSaving").value = profile.monthlySaving || "";
    $("profUrgency").value = profile.urgency;
    if (!silent) toast("Budget saved");
    if ($("productModal").classList.contains("active") && openProductId) openProduct(openProductId);
    if ($("cart").classList.contains("active")) renderCart();
  }

  function soopyReply(text) {
    const intent = A.parseIntent(text);
    if (A.isAdviceQuestion(text)) {
      const p = A.matchProduct(products, text) || (openProductId && /\b(this|it)\b/i.test(text) ? products.find((x) => x.id === openProductId) : null);
      if (p) {
        const r = productAdvice(p);
        addSoopy(`${p.name} (${formatINR(p.price)}): ${r.headline}.`, "ai", adviceHtml(r) + (r.verdict === "cheaper" || r.verdict === "wait" ? miniCards(alternativesFor(p)) : ""));
        return;
      }
    }
    switch (intent.type) {
      case "set-budget":
        saveProfile({ budget: intent.amount }, true);
        addSoopy(`Got it, budget set to ${formatINR(intent.amount)}. Ask me about any product, or tell me how much you can save per month.`, "ai");
        break;
      case "set-saving":
        saveProfile({ monthlySaving: intent.amount }, true);
        addSoopy(`Noted, you can save ${formatINR(intent.amount)} a month. I'll use that to tell you how long to wait for pricier items.`, "ai");
        break;
      case "check-cart": {
        const a = A.adviseCart(cartItems(), profile.budget);
        addSoopy(a.message, "ai");
        break;
      }
      case "recommend": {
        const cap = intent.maxPrice || (profile.budget > 0 ? profile.budget : null);
        const picks = A.recommend(products, { category: intent.category, maxPrice: cap });
        if (picks.length) addSoopy(`Best-value picks${intent.category ? " in " + intent.category : ""}${cap ? " up to " + formatINR(cap) : ""}:`, "ai", miniCards(picks));
        else addSoopy("I couldn't find anything in that range. Try a higher price or another category.", "ai");
        break;
      }
      case "faq":
        addSoopy(intent.answer, "ai");
        break;
      default:
        addSoopy("I can: set your budget (\"budget 20000\"), check your cart, find deals (\"phones under 50k\"), or judge a product (\"should I buy the sofa set?\").", "ai");
    }
  }

  function sendToSoopy(text) {
    const clean = String(text).trim();
    if (!clean) return;
    addSoopy(clean, "user");
    setTimeout(() => soopyReply(clean), 300);
  }

  // ---------- Events (one delegated listener, no inline handlers) ----------
  const actions = {
    "show-page": (el) => showPage(el.dataset.page),
    "filter-category": (el) => { $("categoryFilter").value = el.dataset.category; showPage("browse"); },
    "set-theme": (el) => setTheme(el.dataset.theme),
    "toggle-themes": (el) => {
      const menu = $("themeMenu");
      menu.classList.toggle("hidden");
      el.setAttribute("aria-expanded", String(!menu.classList.contains("hidden")));
    },
    "open-product": (el) => openProduct(Number(el.dataset.id)),
    "close-product": () => { openProductId = null; closeModal("productModal"); },
    "add-to-cart": (el) => addToCart(Number(el.dataset.id)),
    "remove-from-cart": (el) => removeFromCart(Number(el.dataset.id)),
    "checkout": checkout,
    "contact-seller": () => { closeModal("productModal"); openProductId = null; showPage("chat"); selectChat(1); },
    "select-chat": (el) => selectChat(Number(el.dataset.id)),
    "toggle-soopy": () => toggleSoopy(),
    "open-soopy": () => { if (openProductId) { closeModal("productModal"); } toggleSoopy(true); },
    "soopy-quick": (el) => sendToSoopy(el.dataset.text),
    "show-signup": () => { $("loginModal").classList.remove("active"); openModal("signupModal"); },
    "show-login": () => { $("signupModal").classList.remove("active"); openModal("loginModal"); },
    "logout": logout,
  };

  document.addEventListener("click", (e) => {
    const el = e.target.closest("[data-action]");
    if (el && actions[el.dataset.action]) actions[el.dataset.action](el);
    else if (!e.target.closest("#themeMenu, #themeToggle")) $("themeMenu").classList.add("hidden");
    if (e.target.id === "productModal") { openProductId = null; closeModal("productModal"); }
  });

  function init() {
    setTheme(store.get("sc_theme", "nature"));
    document.querySelector('[data-form="login"]').addEventListener("submit", handleLogin);
    document.querySelector('[data-form="signup"]').addEventListener("submit", handleSignup);
    $("sellForm").addEventListener("submit", handleSell);
    $("productImages").addEventListener("change", handleImageUpload);
    $("chatForm").addEventListener("submit", sendMessage);
    $("soopyForm").addEventListener("submit", (e) => {
      e.preventDefault();
      const input = $("soopyInput");
      sendToSoopy(input.value);
      input.value = "";
    });
    $("profileForm").addEventListener("submit", (e) => {
      e.preventDefault();
      const num = (id) => { const n = Number($(id).value); return Number.isFinite(n) && n >= 0 ? Math.round(n) : 0; };
      saveProfile({ budget: num("profBudget"), monthlySaving: num("profSaving"), urgency: $("profUrgency").value });
      addSoopy(profile.budget > 0 ? `Saved. Budget ${formatINR(profile.budget)}.` : "Please enter a budget above 0.", "ai");
    });
    const onFilter = U.debounce(filterProducts, 150);
    $("searchInput").addEventListener("input", onFilter);
    ["categoryFilter", "conditionFilter", "priceFilter"].forEach((id) => $(id).addEventListener("change", filterProducts));
    updateCartCount();
    renderHome();
    $("username").focus();
  }

  document.addEventListener("DOMContentLoaded", init);
})();

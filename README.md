# ShopCircle: Smart Marketplace with Soopy, a Budget-Aware Shopping Assistant

Live demo: https://marketplace-ultimate.vercel.app/

ShopCircle is a buy-and-sell marketplace for pre-loved items (browse, filter, sell, chat with sellers, cart, 11 themes).
Its smart assistant, **Soopy**, looks at the shopper's *context* (budget, monthly savings, how badly they need the item, the deal on offer, what is already in the cart) and answers the question every shopper has: **buy now, wait, or pick something cheaper?**

## Chosen vertical

**Smart Budget & Shopping Advisor.** The persona is a shopper with a limited budget who wants a clear, explained decision instead of a list of products.

## Approach and logic

All decision rules live in [`js/assistant.js`](js/assistant.js) as pure functions (no DOM), so they are easy to read and unit test. The UI in `js/app.js` only displays their results.

`evaluatePurchase({ price, budget, monthlySaving, urgency, discountPct })`:

| Situation | Verdict |
|---|---|
| No budget set | Asks for a budget first |
| Price is within 30% of budget | **Buy now** |
| 30-60% of budget, and (discount >= 30% or you need it) | **Buy now** |
| 30-60% of budget, otherwise | **Wait a little** (compare listings, sleep on it) |
| More than 60% of budget, and you must have it | **Buy, but trim other spending** |
| More than 60% of budget, otherwise | **Wait, this is a stretch** |
| Over budget, savings close the gap in 6 months or less (and not urgent) | **Wait and save up** (shows months needed) |
| Over budget, gap too long, urgent, or no savings entered | **Cheaper option** (shows alternatives) |

Every verdict comes with the reasons behind it, so the user can see *why*.

Other smart behaviour:
- `findAlternatives`: same-category products that cost less, within budget, best discount first (falls back to the closest cheaper ones if nothing fits).
- `adviseCart`: checks the cart total against the budget and names which weakest-deal items to remove to fit.
- `parseIntent`: understands plain messages such as "my budget is 20k", "I can save 2000 per month", "phones under 50k", "is my cart ok?", "should I buy the MacBook?" (handles `k`, `lakh`, `crore`, commas, ₹).
- Advice appears in three places: the Soopy chat, a "Soopy says" box on every product page, and the cart summary.

## How it works

1. Log in (demo sign-in, nothing is stored or sent anywhere).
2. Open Soopy (bottom-right robot), enter your budget, monthly savings and urgency. These are saved in your browser's localStorage only.
3. Open any product to see Soopy's verdict, or ask in chat: *"Should I buy the iPhone 15 Pro?"*
4. Add items to the cart and Soopy tells you whether the total fits your budget.

## Project structure

```
index.html          page markup (semantic, accessible)
css/styles.css      themes and component styles
js/utils.js         escaping, URL safety, money parsing/formatting, debounce
js/data.js          sample catalogue (26 products)
js/assistant.js     Soopy decision engine (pure functions)
js/app.js           UI wiring, rendering, events
tests/              unit tests (Node built-in test runner, no dependencies)
.github/workflows/  CI that runs the tests on every push
```

## Run it

No build step. Open `index.html` in a browser, or serve the folder:

```bash
npx serve .
```

## Tests

Requires Node 18+. No packages to install.

```bash
npm test
```

16 tests cover every verdict branch, bad input, alternatives, cart advice, intent parsing, product matching, HTML escaping, image URL safety and money parsing.

## Security

- All user-supplied text is HTML-escaped before rendering (`escapeHtml`); Soopy and chat messages are inserted as text.
- Image URLs are restricted to `https:` or uploaded `data:image/...` (`safeImageUrl`); uploads are limited to 5 images, 2 MB each, PNG/JPG/WEBP/GIF.
- No inline event handlers (one delegated listener), so a strict Content-Security-Policy can be added easily.
- Form inputs are validated (email format, password length, price range, field lengths).
- Passwords are never stored or logged and the field is cleared after submit.
- Storage access is wrapped in try/catch.

## Accessibility

Skip link, semantic landmarks and headings, labelled form fields, visible focus outlines, `aria-live` regions for Soopy, toasts and results, keyboard-operable product cards, modals with focus trap and Escape to close, `aria-current` navigation, alt text on images, high-contrast button colours, and `prefers-reduced-motion` support.

## Efficiency

Lazy-loaded images, debounced search, transitions limited to specific properties (not `all`), no framework or build tooling, and a small repository (well under 1 MB).

## Assumptions and limitations

- This is a front-end demo: login, checkout and seller chat are simulated, with no backend or real payments.
- Products and prices are sample data; new listings last until the page is refreshed.
- Soopy is rule-based and explainable by design (no external AI API or keys needed), which keeps it fast, private and testable.
- Budget thresholds (30% / 60% / 6 months / 30% discount) are named constants in `assistant.js` and can be tuned.
- Tailwind and Font Awesome load from public CDNs, so an internet connection is needed for styling and icons.

## License

MIT

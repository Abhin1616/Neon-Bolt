<div align="center">

# Neon Bolt

**A fictional energy-drink brand, built as a full-stack portfolio project.**
A 3D scroll-driven storefront with a real checkout behind it.

[**Live site → neonbolt.vercel.app**](https://neonbolt.vercel.app) &nbsp;·&nbsp; Stripe runs in test mode: use card `4242 4242 4242 4242`

![Neon Bolt hero](docs/screens/hero.jpg)

</div>

## What it is

Neon Bolt is a made-up brand with four flavors. You scroll through a 3D can that changes flavor, rotates through the ingredients, and ends in an order form that takes a real (test) payment through Stripe. The frontend is about motion and feel. The backend is about getting the money and stock logic right.

<table>
  <tr>
    <td width="50%"><img src="docs/screens/ingredients.jpg" alt="Ingredients section"></td>
    <td width="50%"><img src="docs/screens/order.jpg" alt="Order section"></td>
  </tr>
</table>

<p align="center"><img src="docs/screens/mobile.jpg" alt="Mobile layout" width="260"></p>

## Frontend

- **3D can and cooler** rendered with three.js (React Three Fiber). The can is one model with four label variants and swaps flavor live.
- **Scroll storytelling** with GSAP ScrollTrigger and Lenis smooth scroll: the hero is pinned, the can travels between sections, and the ingredients section is a pinned sequence.
- **Mobile pass**, not a shrunk desktop: a smaller can, tappable 2x2 flavor cards, a menu sheet, and shorter pinned sections, and the footer's canvas effect is skipped on touch devices.
- **Checkout flow that survives the Back button**: leaving for Stripe and coming back restores your cart and flavor and lands you on the order section, with a clear message if the payment didn't go through.

## Backend

Express and Prisma on Postgres (Supabase), deployed on Vercel as one project with the site. The interesting part is what the server refuses to trust:

| Problem | How it is handled |
| --- | --- |
| Someone edits the price in the browser | Prices, shipping and the 4-can offer are computed on the server only. |
| Two people buy the last can at once | Stock is decremented in a single atomic update. If it runs out after checkout, the order is refunded automatically. |
| Order spam | 5 paid orders per hour per person, counted by guest cookie **and** hashed IP, so clearing cookies doesn't reset it. Postgres advisory locks make the check hold even when many requests arrive at once. |
| Stripe sends the same webhook twice | Every event is recorded; duplicates are ignored. |
| Fake "payment succeeded" calls | Webhook signatures are verified on the raw request body. |
| Payment arrives for a cancelled order, or with the wrong amount | The first is refunded; the second is flagged `review` for a human. |
| Someone hammers the API | A per-IP rate limit on every `/api` request. |

The 21 integration tests run the real app against a real Postgres with Stripe faked. They include 8 simultaneous checkouts from one IP and the last-can race. Removing the locks makes the concurrency tests fail.

## Stack

| | |
| --- | --- |
| Frontend | React 19, TypeScript, Vite, three.js / React Three Fiber, GSAP, Lenis |
| Backend | Express 5, Prisma, PostgreSQL (Supabase), Stripe Checkout, Zod, Helmet |
| Hosting | Vercel (static site and one serverless function) |

## Run it locally

```bash
# 1. API (needs a Postgres URL and Stripe test keys in server/.env)
cd server && npm install && npx prisma migrate deploy && npm run db:seed && npm run dev

# 2. Site (proxies /api to the server)
cd client && npm install && npm run dev
```

Full setup (Supabase, Stripe webhook, Vercel settings, optional hardening) is in [docs/SETUP.md](docs/SETUP.md). Tests: `cd server && npm test` against a throwaway Postgres, never a real database.

## Known limits

- Payments are test mode only. Going live would need a proper security review first.
- The API rate limit is counted in memory per serverless instance, so it slows abuse rather than stopping it exactly. The order limits are exact.
- Neon Bolt is fictional: no real product, no real shipping.

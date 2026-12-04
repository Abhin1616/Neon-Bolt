# Neon Bolt - Project Brief

*Condensed from the original brief and updated with newer implementation ideas discussed on December 2, 2026.*

## Project

**Neon Bolt** is a fictional energy drink brand and a front-end portfolio website. The goal is a distinctive, realistic-feeling product experience that demonstrates visual design, 3D, animation, and front-end development.

The product is fictional. Any nutrition numbers, ingredients, or claims shown in concept artwork are placeholders, not verified product facts.

## Goals and boundaries

- Make the site feel like a polished brand experience, not a generic shop template.
- Make the can shown on the site match the label design shown on the product.
- Keep the 3D experience light enough for an 8 GB RAM laptop with Intel integrated graphics and for mobile devices.
- Keep the brand, logo, artwork, and layout original. Do not copy a real energy drink brand.
- No live payments, real sales, shipping, or product fulfillment are planned.
- A test-only order flow using a database and Stripe sandbox is being considered for full-stack learning. It is not a finalized requirement.

## Brand direction

- **Name:** Neon Bolt (chosen).
- **Logo:** Not designed yet. Direction: a heavy, tightly spaced wordmark with a bolt that replaces or cuts through a letter, plus a standalone bolt icon.
- **Tone:** Bold, sharp, energetic, and believable. Avoid cute or quirky naming, generic AI-looking graphics, and unnecessary copy.
- **Design language:** Large confident typography, layered graphic artwork, motion streaks, texture or grain, strong contrast, and restrained use of a third accent color.
- Use one display typeface and one clean supporting typeface.
- Avoid generic card grids.

## Flavors and color system

The flavor list and palettes are drafts. Grape is the only palette the user has clearly liked so far; the others may change. Each flavor should have its own can colors and matching page background, while the logo and layout remain consistent.

| Flavor | Base | Deep | Support | Pop |
|---|---|---|---|---|
| Grape | #5B2BD9 | #2A0F7A | #F4EEFF | #FFC93C |
| Mango | #FF5F00 | #A32A00 | #FFF3E0 | #C6FF00 |
| Fruit Punch | #E3103F | #6E001C | #FFEDEF | #FFD60A |
| Blue Razz | #0A3DFF | #040F57 | #E6F0FF | #FF2E4D |
| Green Apple | #0FB84A | #05481F | #F0FFD9 | #FF3D81 |

Use a near-black base and one neon accent for darker scenes, such as the ingredients section and footer.

## Can and label

The can should be a convincing 3D product render, not a flat illustration or lifestyle photo.

- Use one realistic can GLB for all flavors when the can shape is the same.
- Use one correctly UV-fitted wrap image per flavor and switch the label texture in the website. Keep the metal, lid, and other can parts separate from the printed label.
- Inspect the GLB's UV layout and label material before assuming a normal rectangular image will line up.
- The wrap should include front artwork and back details such as nutrition facts, ingredients, caffeine warning, barcode, and small legal text.
- AI may help create artwork or textures, but add exact logo text and small label copy as real editable text or vector artwork.
- Use aluminum-like metal, a studio environment reflection, a soft shadow, and a slightly glossy printed label. Condensation can wait until later.
- A high-quality render is the target; do not describe it as a photograph.

### Existing can demo note

A separate demo folder contains one GLB with four embedded label materials and four wrapper PNGs. The demo JavaScript currently switches between the embedded materials; it does not load the PNGs in its wrappers folder. Treat that folder as a reference, not as the actual app. In the actual project, preserve its existing app files and integrate the can and wrapper assets deliberately. If using the PNGs for runtime flavor changes, wire them to the label material and confirm they match the UV layout.

## Website experience

1. **Hero:** Large can, prominent Neon Bolt wordmark, short confident tagline, persistent navigation, and a scroll cue.
2. **Flavor sequence:** A signature transition where the current can exits left and the next can enters from the right. The flavor, page background, headline accent, and label change together.
3. **Ingredients:** A darker, dramatic section. Possible treatment: an X-ray-like can reveal, liquid or ingredient callouts, then the package colors return. Content and numbers remain illustrative until finalized.
4. **Additional sections:** Not decided. Candidates include oversized stats, a can lineup, a "mix any three" pack builder, and a ticker strip. Add only sections that strengthen the experience.
5. **Footer:** A distinctive color panel with a large wordmark and a small set of links.

Motion should connect the sections and keep the can feeling like the same product throughout. The can should support both turning around its vertical axis and tilting; do not lock its base pivot so it can only spin upright.

## Technical direction

- Start with **Vite + React** and **Three.js**; React Three Fiber is optional.
- Use a single 3D scene and canvas, load the can once, and swap textures instead of loading a separate model for every flavor.
- **GSAP + ScrollTrigger** are optional tools for deliberate scroll-linked animations. Add them only where needed.
- **Lenis** is optional for smooth scrolling. Do not combine it with Locomotive Scroll.
- Keep pixel ratio around 1.5 or lower, use lightweight effects, and plan mobile interactions from the start. Touch must work without hover.
- Respect reduced-motion settings and provide a sensible fallback if the 3D scene cannot run.
- Deploy the portfolio site on Vercel or Netlify. Include a README with screenshots and what was learned.

## Full-stack experiment under consideration

The user is exploring a small full-stack order flow to learn SQL and show backend work on a resume. This is not approval to take real payments.

- Possible stack: PostgreSQL (for example, hosted through Supabase), with the site deployed on Vercel.
- If included, Stripe should use sandbox/test keys only. No real payments or fulfillment.
- A visitor may start a temporary guest session without Google or email sign-in. The idea is to allow up to five orders per active guest session and remove the guest's app database records on logout or after about one hour of inactivity.
- Rate-limit checkout starts as well as completed orders. Creating a Checkout session can create Stripe test data even if the visitor abandons it. A session-only cap can be restarted by creating another guest session, so add broader abuse controls if the demo is public.
- Deleting app database rows does not erase Stripe's separate test records. Let completed test records remain; expire abandoned Checkout sessions when appropriate.
- Decide later whether the project benefits enough from this feature to justify the extra backend work. If not, use a simulated checkout.

## Build order

1. Finalize the logo and visual system.
2. Create the wrap artwork and check it against the can's UV layout.
3. Set up one realistic can model, lighting, and working rotation/tilt controls.
4. Build the hero and flavor transition.
5. Build the ingredients scene.
6. Choose any additional sections, then finish the footer.
7. Polish mobile layout, performance, accessibility, README, and deployment.
8. Decide whether to add the test-only full-stack order flow.

## Still open

- Final flavor list and color palettes.
- Logo design.
- Which optional sections to include.
- How closely to follow reference-site elements such as a floating nav, stats, or pack builder.
- Whether to include the temporary guest order flow and, if so, its exact limit and expiry behavior.

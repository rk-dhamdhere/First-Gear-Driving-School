## SCOPE

This work is frontend presentation only. Only edit files under `src/` and `public/`, and only for markup, class names, styles, layout, and visible copy.

Never change:

- `src/lib/api.ts`
- `src/lib/permissions.ts`
- `src/types`
- `src/mocks` data shapes or field names
- hooks
- route paths
- route guards
- form field names
- API function names or signatures
- state stores
- `package.json` dependencies
- config files
- `.env` files
- any folder outside `src/` and `public/` (for example, backend, api, server, or supabase)

Do not delete a component or file unless a search shows nothing imports it, and list each deletion.

If a styling change needs a logic or data change, stop and ask first.

## PROTECTED

The home page is finished and must not change.

Never edit or delete:

- `src/app/HomePage.tsx`
- `src/features/public/home/**`, including the hero and car scroll animation
- `src/lib/motion.ts`
- `public/hero-car/**`
- Any asset or style used only by the protected home page, hero, or car scroll animation
- `src/styles/tokens.css`: do not overwrite it; only add new tokens and never change existing token values

Before editing or deleting any shared component (Button, Eyebrow, Card, Carousel, Ribbon, etc.), make a narrowly scoped, import-only search to identify files under the protected paths that use it. If a protected file uses it, keep its existing props and default look unchanged; put new styling behind a new variant or a new component instead.

Exclude the protected paths from all other scans, searches, and clean-up, including banned-word and style checks.

## DESIGN SYSTEM

These rules apply to future changes within the allowed scope. The SCOPE and PROTECTED rules still take precedence. Existing tokens in `src/styles/tokens.css` are immutable; use the additive `--w1-*` tokens for these values.

### TOKENS

- Colors: ink `#18181A`, ink-2 `#55555A`, ink-3 `#8A8A8F`, line `#E3E1DA`, canvas `#F3F2EE`, surface `#FFFFFF`, accent yellow `#FFDD00`, success `#1E7A4C`, warning `#B26A00`, danger `#C62828`, info `#1F5FBF`.
- Font: Overpass, weights 400 and 700 only.
- Type scale: 12, 13, 14, 16, 18, 24, 32, 48, 64px.
- Radius: 8px controls, 12px panels, none elsewhere.
- Spacing scale: 4, 8, 12, 16, 24, 32, 48, 72, 112px.
- Shadows: none, except popovers and drawers (`0 8px 24px rgba(0, 0, 0, 0.08)`).
- Motion: 120ms color changes; 600ms ease-out reveal on the public home only. This does not authorize changes to protected home files.
- Control height: 36px in the ERP, 44px on the public site.

### LAYOUT

- Public pages: 1200px container, 12-column grid, 24px gutters, 112px section padding.
- ERP: 232px sidebar, 56px top bar, 24px content padding, 1440px maximum content width.
- Never center-stack content blocks on inner pages.

### STYLE

- Use flat panels with a 1px line border.
- Yellow is only for the primary CTA, active navigation, and selected states; black buttons are the default.
- Statuses use a 6px dot and text, never filled pills.
- Tabs use an underline style. Table numbers are tabular and right-aligned.
- Use sentence case everywhere.
- No gradients, glow, glassmorphism, emoji, decorative shapes, illustrations, icon-in-circle chips, rows of three identical feature cards, centered hero blocks inside pages, or hover scale.
- Use icons only when meaningful; size 16px with a 1.5px stroke.

### CONTENT

- Use only facts from the blueprint (packages, durations, prices, rules, and counts). Never invent numbers, testimonials, ratings, logos, or claims.
- Put a visible TODO for missing facts in `src/content/*.ts`.
- Use realistic Pune names, +91 phone numbers, ₹ with Indian grouping, and totals that agree across tables and charts.
- Banned words and phrases: journey, seamless, effortless, unlock, empower, elevate, tailored, “built around you”, “Welcome back”.

### STATES AND SELF-CHECK

- Every screen has loading, empty (with a next action), error (with retry), and permission-denied states.
- Before finishing each task, check that changed, unprotected surfaces align to the grid, spacing uses only the scale, no banned patterns remain, and copy has no filler.
- Keep all scans and checks out of protected paths, except the narrowly scoped shared-component import check required by PROTECTED.

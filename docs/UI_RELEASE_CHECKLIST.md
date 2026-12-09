# UI release checklist

Use before any page or component change goes to production (plan item 25). Tick each line or write why it does not apply.

## Reuse
- [ ] Checked `src/components/common/` and `src/lib/` for an existing part before writing a new one (NetworkBenefits, RevealPhone, Breadcrumbs and cards in `components/landing/LandingViews.tsx`, NetworkMatchBlock).
- [ ] Colours, spacing and radii come from Tailwind config or `globals.css` tokens; no new one-off inline styles.

## Mobile first
- [ ] Checked at 360 px wide first, then `sm:` / `md:` / `lg:`.
- [ ] Every tap target is at least 44 px (`min-h-11`).
- [ ] No horizontal scroll; long words and 10-language text wrap.
- [ ] Sticky bars do not cover the main button or the mobile bottom nav.

## Languages
- [ ] All visible text uses `t("...")`; new keys exist in all 10 locales (en, hi, mr, ta, bn, ml, kn, te, ar, si) in the same commit.
- [ ] Arabic checked in right-to-left: use logical properties (`ms-`, `me-`, `text-start`) or `rtl:` variants.
- [ ] Brand names stay untranslated ("EasyHeals").

## States and access
- [ ] Loading, empty and error states are shown.
- [ ] Focus is visible, buttons have labels, images have alt text, colour is not the only signal.
- [ ] Auth-required actions open the sign-in window in place; they never fail silently.
- [ ] Unreleased features sit behind `<FeatureGate flag="...">`.

## SEO and speed
- [ ] Public pages export `generateMetadata()` through `src/lib/seo.ts` and have a canonical address.
- [ ] Indexable text is server-rendered; typed-search pages stay `noindex`.
- [ ] Images use `<Image>`; no blocking AI call in the render path.
- [ ] Lists show at most 100 records with a "Load more" button.

## Patients and safety
- [ ] No hospital or doctor contact shown for network providers; non-network phone stays behind a tap.
- [ ] Medical wording is indicative, makes no promise of discounts or guaranteed slots, and never hides emergency information.
- [ ] No raw patient data in logs.

## Before release
- [ ] `npm run typecheck`, `npm run lint`, `npm run test` pass.
- [ ] Looked at the real page on a phone-size window.
- [ ] Owner approved the push.

# Self-hosted fonts

These files are served from EasyHeals itself, so a build never needs to reach Google Fonts
(that request kept failing production builds). They come from the Fontsource packages
(`@fontsource` and `@fontsource-variable`), which repackage the original Google Fonts.

All are licensed under the SIL Open Font License 1.1, which allows self-hosting and use on
websites: Bricolage Grotesque, DM Sans, DM Serif Display, and the Noto Sans family.

Used by `src/app/layout.tsx` through `next/font/local`. To change a font, replace the file and
keep the CSS variable names there.

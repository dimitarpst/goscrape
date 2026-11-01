# DESIGN-EXTRACT-goscrape

Extracted from the code at commit `eb0dcd9` (branch `redesign` = `main`). Read-only; nothing was changed. Values are quoted from the files named. Tailwind v4 spacing unit is 4px, so `p-5` = 20px etc.; the theme overrides the radius scale (see §4).

## 1. App

- **Name:** goscrape. Private price comparison for Kaleoz sellers (Mobile Legends diamonds, PGR rainbow cards).
- **Platforms:** web, phone-first, responsive to desktop (`lg` ≥ 1024px gets a two-pane, window-height layout).
- **UI framework:** React 19.2 + Vite 8 + TypeScript 6, Tailwind CSS 4.3 (`@theme inline` tokens in `client/src/index.css`), Base UI (`@base-ui/react`) for button/dialog/input primitives, `class-variance-authority` for button variants, `lucide-react` icons, `sonner` toasts. Backend is Node/Express; it also renders the sign-in email HTML (`emailAccess.js`).

## 2. Colors

All colours are a Material 3 dark tonal scheme generated from one amber seed `#E2B66B` with `@material/material-color-utilities` (comment in `client/src/index.css:5`). Dark only; there is no light theme and no toggle.

### Tokens (`client/src/index.css`, `:root`, lines 93–110)

| Token | Hex | Material role | Used for |
|---|---|---|---|
| `--surface` | `#17130b` | surface | page background (`--color-background`) |
| `--surface-container-low` | `#201b13` | surfaceContainerLow | defined, not used |
| `--surface-container` | `#241f17` | surfaceContainer | cards (`--color-surface`), hero chip, composer, popover/menu |
| `--surface-container-high` | `#2f2921` | surfaceContainerHigh | dialogs, thumbnails, skeletons, sign-in input (`--color-surface-high`) |
| `--surface-container-highest` | `#3a342b` | surfaceContainerHighest | hero brand tile (`--color-surface-highest`) |
| `--on-surface` | `#ece1d4` | onSurface | text primary (`--color-foreground`) |
| `--on-surface-variant` | `#d2c5b4` | onSurfaceVariant | text secondary (`--color-muted-foreground`) |
| `--outline` | `#9a8f80` | outline | tertiary text, chevrons, placeholders, table headers (`--color-quiet`) |
| `--outline-variant` | `#4e4539` | outlineVariant | every border (`--color-line`, `--color-border`, `--color-input`) |
| `--primary` | `#efbf6d` | primary | accent: wordmark "go", primary button, text buttons, best price, cheaper change, focus ring |
| `--on-primary` | `#422c00` | onPrimary | text on the primary button |
| `--primary-container` | `#5f4100` | primaryContainer | defined (`--color-primary-container`), not used |
| `--on-primary-container` | `#ffdeaa` | onPrimaryContainer | defined, not used |
| `--secondary-container` | `#54442a` | secondaryContainer | tonal buttons, letter avatars, user chat bubble (`--color-tonal`) |
| `--on-secondary-container` | `#f8dfbb` | onSecondaryContainer | text on those (`--color-tonal-foreground`) |
| `--inverse-surface` | `#ece1d4` | inverseSurface | selected pill fill, toast background (`--color-inverse`) |
| `--inverse-on-surface` | `#353027` | inverseOnSurface | text on selected pill and toast |
| `--error` | `#ffb4ab` | error | invalid input ring, delete text, "pricier" change, error lines |

State layers (Material style, not tokens): hover `bg-foreground/8` (8% of `#ece1d4`) on rows, outlined/quiet buttons, tiles, chips; `bg-primary/8` on text buttons; `bg-error/8` on danger buttons; primary button hover `color-mix(in oklab, var(--primary), var(--on-primary) 8%)`; tonal hover `color-mix(in oklab, var(--secondary-container), var(--on-secondary-container) 8%)` (`client/src/components/ui/button.tsx`). Selected chat row `bg-foreground/5` (`AskPage.tsx`). Dialog backdrop `bg-black/50`.

### Hardcoded colours

| Where | Hex | Role |
|---|---|---|
| `client/index.html:10` `<meta name="theme-color">` | `#12141a` | browser chrome tint (stale, see §9) |
| `client/public/site.webmanifest` | `#17130b` | background_color and theme_color |
| `client/public/favicon.svg` | `#efbf6d` tile, `#2a1d05` mark | app icon |
| `client/src/components/Hero.tsx:45`, `SignInPage.tsx:45`, `AuthPage.tsx:64` | `rgba(0,0,0,0.45)` | hero tile shadow |
| `client/src/components/ui/sonner.tsx:12` | `rgba(0,0,0,0.5)` | toast shadow |
| `emailAccess.js:88–98` (sign-in email) | `#17130b` body, `#241f17` card, `#ece1d4` text, `#efbf6d` button and "go", `#422c00` button text, `#d2c5b4` secondary, `#9a8f80` small print | email mirrors the tokens by hand |

Semantic: cheaper = `--primary`, pricier = `--error`, unchanged = `--on-surface-variant` (`ChangesPage.tsx`). Success colour: not defined. Warning colour: not defined.

## 3. Typography

- **Roboto** 400 / 500 / 700 from Google Fonts (`client/index.html`, `family=Roboto:wght@400;500;700`). `--font-sans: "Roboto", ui-sans-serif, system-ui, sans-serif`. Only 400, 500 (`font-medium`) and 700 (`font-bold`) are used.
- **Go Typeface Heavy**, the govrse brand face, lowercase a–z only (28 glyphs, units/em 1000, x-height 540, cap 702). Files: `client/public/fonts/GoTypeface-Heavy.woff2` (2.3 KB, served) and `GoTypeface-Heavy.ttf` (6.8 KB, fallback source). Declared in `client/src/index.css` as `@font-face { font-family: "Go Typeface"; font-weight: 400; font-display: swap }`, exposed as `--font-brand` (`font-brand`). Used only by the wordmark.
- **Mono:** `--font-mono: ui-monospace, "Cascadia Mono", Consolas, monospace`, defined, not used.
- Numbers use `font-variant-numeric: tabular-nums` (`.tabular`) on prices, quantities and the hero title.

Scale actually used (Tailwind v4 defaults unless a `leading-*` overrides):

| Style | Size / line | Weight | Used for (file) |
|---|---|---|---|
| Wordmark | `text-[2rem]` 32px / `leading-none` | Go Typeface | brand (`Wordmark.tsx`) |
| Hero title | `text-4xl` 36px / `leading-10` 40px, `tracking-[-0.01em]` | 700 | seller name, best pack, change %, "Hello", "Sign in", "You're in" (`Hero.tsx`, `SignInPage.tsx`, `AuthPage.tsx`) |
| Hero status | `text-2xl` 24px / `leading-8` 32px | 500 | price per diamond, "Which game?", "Cheaper than before" (`Hero.tsx`) |
| Screen title | `text-2xl` 24px / `leading-8` | 400 | top bar title (`ScreenTopBar.tsx`), dialog title (`ui/dialog.tsx`) |
| Card title | `text-lg` 18px / `leading-7` 28px, `lg:text-xl` 20px | 500 | "Sellers", "Prices" (`Group.tsx`) |
| Row headline | `text-base` 16px / `leading-6` 24px, `lg:text-lg` 18px / `leading-7` | 500 for the number, 400 for the unit | pack size, price you pay (`PriceList.tsx`, `PriceMatrix.tsx`, `ChangesPage.tsx`) |
| Hero chip value | `text-lg` 18px / `leading-7` | 500 | "3 sellers" (`Hero.tsx`) |
| Body / row label | `text-base` 16px / `leading-6` | 400 | rows, tile names (`Row.tsx`, `SellerTiles.tsx`), chat text, dialog options |
| Secondary | `text-sm` 14px / `leading-5` 20px | 400 | small print under rows, hero line, tile notes, chip label text-base |
| Labels | `text-sm` 14px | 500 | pills, chips, small buttons, "Cheapest at" seller column |
| Small print | `text-xs` 12px / `leading-4` 16px | 400 | per-diamond under the price on phones, tile meta, `uppercase tracking-wide` column headers in `PriceList.tsx` / `PriceMatrix.tsx` / `ChangesPage.tsx` |
| Buttons | `lg` and `default` 16px, `sm` 14px | 500 | `ui/button.tsx` |
| Email | 28px/700 wordmark, 26/32 700 title, 16/24 body, 17px/600 button, 13/20 small | Roboto, Helvetica, Arial | `emailAccess.js` |

Letter spacing: `-0.01em` on hero titles only; the wordmark has none. Line heights are Tailwind defaults otherwise.

## 4. Spacing & layout

- **Screen shell** (`client/src/components/Screen.tsx`): container `max-w-[96rem]` (1536px), side padding `px-4` 16px, `sm:px-6` 24px, `lg:px-8` 32px. From `lg`: CSS grid `22rem` (352px) pane + `minmax(0,1fr)` content, column gap `gap-x-12` 48px; from `xl`: pane `24rem` (384px), gap `gap-x-16` 64px. Both columns `h-svh` with `py-8` 32px; the page does not scroll, cards do (`Group scroll`: `lg:min-h-0 lg:flex-1 lg:overflow-y-auto`). Below `lg`: one column `max-w-lg` (512px), centred, page scrolls.
- **Card** (`Group.tsx`): padding `p-5` 20px, radius `rounded-3xl` 28px, title row `pb-3` 12px, body pulled out `-mx-2` 8px so rows reach the card edge. Vertical gap between cards on desktop `gap-4` 16px (Screen main), on phone `mt-4` 16px / `mt-8` 32px.
- **Row** (`Row.tsx`, `PriceList.tsx`): `px-3 py-2.5` 12/10px, `lg:py-3` 12px, inner gap `gap-3` 12px, `lg:gap-4` 16px, radius `rounded-2xl` 24px (hover shape). Fixed columns on desktop: pack `lg:w-44` 176px, price `lg:w-44` 176px, Then/Now/Change `w-28` 112px each (`ChangesPage.tsx`), matrix first column `13rem` 208px with seller columns `minmax(0,1fr)` (`PriceMatrix.tsx`).
- **Pane rhythm:** wordmark → pills `mt-7` 28px → hero `mt-10` 40px (phone) / `lg:mt-auto` → button `mt-8` 32px → footer links `mt-auto pt-8`. Top bar height `h-14` 56px, back button `size-12` 48px pulled `-ml-3` 12px.
- **Hero** (`Hero.tsx`): tile `size-28` 112px, radius `rounded-[29px]` (= 112 × 0.26, gobrick's ratio), icon inside `size-16` 64px, shadow `0 18px 40px rgba(0,0,0,0.45)`; stack gap `gap-5` 20px; chip `px-5 py-3` 20/12px `rounded-2xl` 24px.
- **Fixed sizes:** primary button `h-14` 56px `px-7`; default button `h-12` 48px `px-6`; small button and pills `h-10` 40px `px-4`; icon buttons `size-12` / `size-10`; input `h-12` 48px `rounded-2xl` 24px `px-4` (`ui/input.tsx`), sign-in input `h-14`; thumbnails `size-10` 40px, `lg:size-12` 48px, `rounded-xl` 20px (`Thumb.tsx`); avatars `size-8` 32px (rows), `size-9` 36px (price list seller column), `size-14`/`lg:size-16` 56/64px (tiles), `size-7` 28px (old seller chips); seller tiles `grid-cols-[repeat(auto-fit,minmax(9.5rem,1fr))]` (152px) phone, `minmax(13rem,1fr)` (208px) desktop, `px-3 py-4` / `lg:py-6`; inline add field `w-72` 288px `h-10`; dialog `max-w-sm` 384px, `p-6` 24px, `rounded-3xl` 28px, `max-h-[calc(100svh-2rem)]`; chat composer `rounded-3xl p-1.5 pl-2`, textarea `min-h-10 max-h-32`; sign-in page `max-w-sm` `px-6 pt-12 pb-10`.
- **Radius scale** (`index.css @theme`): `sm` 8, `md` 12, `lg` 16, `xl` 20, `2xl` 24, `3xl` 28, `4xl` 32px. Per component: cards and dialogs 28; rows, hero chip, inputs, skeleton tiles 24; thumbnails 20; skeleton bars 16; dialog option rows 12; everything pill-shaped `rounded-full` (buttons, pills, chips, avatars, spinner); user chat bubble `rounded-3xl rounded-br-md`; favicon tile `rx=230` of 1024 (22.5%).
- **Borders:** 1px `--outline-variant` on unselected pills, outlined buttons, "+ Add seller" chip, suggestion chips, the inline add field (error ring swaps to `--error`). Cards, rows and dialogs have no border.
- **Shadows:** only the hero tile and the toast (values above). No elevation elsewhere; separation is by tone.
- **Focus:** global `:focus-visible { outline: 2px solid var(--primary); outline-offset: 2px }` (`index.css`); the input additionally uses `focus-visible:ring-2 ring-primary` (see §9).

## 5. Components

| Component | File | Look | States |
|---|---|---|---|
| Button | `client/src/components/ui/button.tsx` | pill; `primary` `#efbf6d`/`#422c00`; `tonal` `#54442a`/`#f8dfbb`; `outline` 1px `#4e4539` transparent; `text` primary-coloured transparent; `quiet` muted transparent; `danger` error-coloured transparent; sizes lg 56 / default 48 / sm 40 / icon 48 / icon-sm 40; 500 weight; icons 20px (16px in sm) | hover = 8% state layer (see §2); `disabled:opacity-40`; no pressed style |
| Pills (game / filter) | `Pills.tsx` | `h-10 px-4 text-sm font-medium rounded-full border`; unselected `border-line` transparent; selected `bg-inverse text-inverse-foreground border-inverse` (ink on paper) | `aria-pressed`; hover `bg-foreground/8`; `disabled:opacity-40`; colour transition 200ms |
| Inline add chip | `InlineAdd.tsx` | outlined pill `h-10 pl-3 pr-4 text-sm` muted text with 16px `Plus`; becomes a `w-72` outlined field with ✕; Enter saves, Esc closes | busy shows spinner; invalid = `border-error`; error line `text-sm text-error` under it |
| Seller tile | `SellerTiles.tsx` | avatar 56/64 + name 16/18 500 + value 14/16 (primary when `highlight`) + note 12/14 muted + meta 12 quiet; `rounded-2xl` hover `bg-foreground/8` | highlight (best seller) only |
| Avatar | `Avatar.tsx` | first letter, circle, `bg-tonal text-tonal-foreground`, 14px 500 (sizes overridden per use) | none |
| Thumb | `Thumb.tsx` | 40/48px `rounded-xl bg-surface-high`, listing image `object-cover`, falls back to the currency icon | none |
| Card (Group) | `Group.tsx` | `rounded-3xl bg-surface p-5`, title 18/20 500 inside, optional action at right, `animate-enter` on mount, optional internal scroll | `scroll` |
| Row | `Row.tsx` | thumb/avatar, label 16 + detail 14 muted, optional middle column (lg only), value 16 500 tabular + valueDetail 14, trailing chevron (`ChevronRight` 20px quiet) or `ArrowUpRight` for external links | hover `bg-foreground/8`; `disabled:opacity-40` |
| Price list / matrix | `PriceList.tsx`, `PriceMatrix.tsx` | rows as above with `uppercase text-xs tracking-wide text-quiet` column headers on lg; matrix header sticky `bg-surface`; best price `text-primary`; per-unit small print | `stale` (55% opacity) while refreshing |
| Hero | `Hero.tsx` | brand tile + title 36/700 + status 24/500 (primary / error / muted) + line 14 + chip (`bg-surface rounded-2xl`) | `busy` spinner 24px before the title; `loading` = three skeleton bars; text re-enters with `animate-enter` when it changes |
| Hero chip | `Hero.tsx` | `rounded-2xl bg-surface px-5 py-3`, value 18/500 + label 16 muted | none |
| Screen top bar | `ScreenTopBar.tsx` | 56px row, 48px round back button with `ArrowLeft` 24px stroke 1.75, title 24px | hover `bg-surface` on the back button |
| Dialog / option picker | `ui/dialog.tsx`, `OptionDialog.tsx` | `rounded-3xl bg-surface-high p-6`, title 24px, options as rows 16/14 with `Check` 20px primary on the chosen one, trailing `Trash2` → two-step "Delete" danger button, Cancel text button; backdrop `bg-black/50`; `animate-pop` | selected, confirming delete, `busy` disables |
| Skeleton | `Skeleton.tsx` | `animate-pulse bg-surface-high rounded-lg`; row shape 40px tile + 112/176px bars; tile shape 56/64px circle + bars | none |
| Spinner | `Spinner.tsx` | `Loader2` 20px stroke 2 `animate-spin text-muted-foreground` | none |
| Toast | `ui/sonner.tsx` | `rounded-2xl bg-inverse text-inverse-foreground px-4 py-3 text-sm`, shadow `0 8px 24px rgba(0,0,0,0.5)`, bottom-centre; description at 80% opacity | none |
| Input | `ui/input.tsx` | `h-12 rounded-2xl bg-surface px-4 text-base`, placeholder quiet | focus ring 2px primary; invalid ring error; `disabled:opacity-40` |
| Turnstile | `Turnstile.tsx` | Cloudflare widget, `theme: "dark"`, `size: "flexible"`, `min-h-16` | only when a site key exists |
| Chat | `pages/AskPage.tsx`, `components/chat/ChatMessageContent.tsx` | user bubble `bg-tonal text-tonal-foreground rounded-3xl rounded-br-md px-4 py-2.5`; assistant plain text; suggestion chips outlined `rounded-full px-4 py-2.5 text-sm`; composer `rounded-3xl bg-surface` with mic (quiet / primary while listening) and 40px primary send button | listening, loading ("Thinking…" + spinner) |
| Nav | none | no header, sidebar or tab bar; text buttons "Sellers · Ask · Sign out" at the pane bottom (`HomePage.tsx`) and back arrows elsewhere | |
| Toggle | none | not defined | |

## 6. Logo

- **Full wordmark:** `client/src/components/Wordmark.tsx`. Not an image: the text "g" + "scrape" set in `font-brand` (Go Typeface) at `text-[2rem]`, lowercase, `inline-flex items-baseline`, with the "o" replaced by an inline SVG. Used on Home (pane top), the sign-in screen, the arrival screen; the sign-in email draws "go"+"scrape" as plain text instead (§9).
- **Minified "go" mark / app icon:** `client/public/favicon.svg` (1024 viewBox, built from the font's "g" outline plus the same disc), rendered to `client/public/apple-touch-icon.png` (180px), `client/public/icon-512.png` (manifest), `client/public/favicon.ico` (16/32/48). Linked in `client/index.html` (`icon` svg + ico, `apple-touch-icon`, `manifest`). The "go" mark is not used inside the UI; small spaces show the full wordmark.
- **What makes the "o" unique:** a solid disc with a cut gem knocked out of it (`fill-rule="evenodd"`), the gem being goscrape's subject. Geometry matches the font's own "o" exactly: disc 552 units in diameter on a 576-unit advance, sitting on the baseline (`viewBox="0 0 576 552"`, rendered at `h-[0.552em] w-[0.576em]`); gem path `M210 138h156l91 93-169 183-169-183 91-93Z`. In the favicon the disc is centred at (900, 270) in font units next to the "g" glyph, scaled 800/1164 into the 1024 tile.
- **Colours:** dark theme only. "g" and the disc `--primary` `#efbf6d`; "scrape" `--on-surface` `#ece1d4`. App icon: tile `#efbf6d`, mark `#2a1d05` (hardcoded). Email: "go" `#efbf6d`, "scrape" `#ece1d4`. Light-theme colours: not defined.
- **Rules in the code:** always lowercase (`lowercase` class); the "o" is sized from the font metrics, not eyeballed; the icon has no padding rule beyond the 800/1164 fit; minimum size: not defined; "never stretch / never recolour": not defined in code.
- **Icon set elsewhere:** `lucide-react`, mostly `strokeWidth={1.75}` (`ArrowLeft`, `ChevronRight`, `ArrowUpRight`, `Trash2`, `History`, `Mic`, `MicOff`, `Gem`) and `2` (`Plus`, `X`, `Check`, `ArrowUp`, `Loader2`); sizes 16, 20, 24px. Currency art: `client/public/currencies/ml-diamond.png`, `pgr-rainbow-card.png` (`CurrencyIcon.tsx`, sizes 16/20/24/40/64).

## 7. Motion

Defined in `client/src/index.css` `@theme`:

- `animate-enter`: `enter 220ms cubic-bezier(0.4, 0, 0.2, 1) both`, opacity 0→1 and `translateY(4px)`→0. Applied to every card on mount (`Group.tsx`), hero text when it changes (keyed, `Hero.tsx`), the hero chip, each screen on route change (`App.tsx` Gate, keyed by pathname), and the arrival/error states on the auth screen.
- `animate-pop`: `pop 160ms` same easing, opacity 0→1 and `scale(0.96)`→1, on dialogs; dialog backdrop `enter 150ms ease-out`.
- Hover/colour transitions: `transition-colors duration-150` on buttons, rows, tiles, chips; `duration-200` on pills.
- `.stale`: opacity `0.55`, `transition: opacity 200ms ease`, for lists kept on screen while new data loads.
- Skeleton `animate-pulse` (Tailwind default, 2s), spinner `animate-spin`.
- Arrival: "You're in" holds 1400ms before Home (`AuthPage.tsx`).
- `@media (prefers-reduced-motion: reduce)` turns off `enter`, `pop` and `pulse`.
- Page transitions beyond the fade: none. Press/ripple: none.

## 8. Voice

Sentence case everywhere; the brand is always lowercase "goscrape". Short labels (1–3 words), one-line helper text that says the next step, "…" for anything in progress, "·" as the separator, no exclamation marks, second person, contractions. Numbers: `1,050 diamonds`, `€15.08`, `€0.0144 per diamond`, `3.4% cheaper than Mooncell`, dates `30 Oct, 20:44`, relative `2 h ago`, `yesterday`.

Examples from the code:
- "Pick one to see who sells it cheapest. You can switch any time."
- "Type your email and we'll send you a link. No password."
- "That's a few emails already. Check your inbox, or try again in a while."
- "Scrape Elitedias twice to see what changed."
- "wins 10 of 10 packs"

## 9. Inconsistencies

1. `client/index.html` `theme-color` is `#12141a` (the earlier navy) while the background token and manifest are `#17130b`. Keep `#17130b`.
2. The sign-in email (`emailAccess.js`) draws the wordmark as plain text "go"+"scrape" without the gem "o", and its button is 17px/600 against the app's 16px/500. Keep the app's wordmark; embed `favicon.svg`'s "go" as an image or accept plain text but match 16px/500.
3. Favicon mark colour `#2a1d05` is hardcoded and differs from `--on-primary` `#422c00`, the only other dark-on-gold colour. Keep `#2a1d05` for the icon (more contrast at 16px) but define it as a token, or switch the icon to `#422c00`.
4. Two focus styles: the global 2px primary `outline` and the input's `ring-2 ring-primary`; on the input both can show. Keep the outline, drop the ring.
5. The hero brand tile markup is copied into `SignInPage.tsx` and `AuthPage.tsx` instead of using `Hero.tsx`. Keep one component.
6. Secondary text uses `text-muted-foreground` (`#d2c5b4`) in some places and `text-quiet` (`#9a8f80`) in others for the same role, e.g. tile `note` vs `meta`, hero line vs "Updated" small print. Keep `muted-foreground` for anything you need to read and `quiet` only for chevrons, placeholders and column headers.
7. Avatar sizes vary (28, 32, 36, 56, 64px) across chips, rows, the price list seller column and tiles. Keep 32 in rows and 64 in tiles, drop 28 and 36.
8. Icon stroke widths: 1.75 for most lucide icons, 2 for `Plus`, `X`, `Check`, `ArrowUp`, `Loader2`. Keep 1.75 everywhere except the 16px `Plus`/`X`, which need 2 to stay visible.
9. Unused tokens: `--surface-container-low`, `--primary-container`, `--on-primary-container`, `--font-mono`, and the shadcn aliases `--color-card`, `--color-popover`, `--color-muted`, `--color-accent`, `--color-secondary`, `--color-destructive` only exist for the shared primitives. Keep the Material ones, remove the aliases once the primitives are rewritten.
10. Column headers (`PriceList`, `PriceMatrix`, `ChangesPage`) are the only uppercase text in the app (`text-xs uppercase tracking-wide`); gobrick and gocast have no uppercase. Keep, but as a documented exception for table headers only.

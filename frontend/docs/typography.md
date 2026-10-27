# Shared Typography

The website uses DM Sans for both interface text and headings. It is the only
font declared in `src/styles/typography-tokens.css`, with `font-display: swap`
and `system-ui, sans-serif` fallbacks. Outfit, Inter and San Francisco trials
are no longer active; there are no monospace declarations.

## Confirmed Design

DM Sans and the smaller headings are the confirmed system typography. The
temporary comparison controls and undo button have been removed. Old locally
saved font and heading-size trials no longer affect the interface.

Dedicated `--font-size-heading-*` tokens keep heading sizes isolated from
legacy size tokens also used by numeric data and form controls. Body text,
tables, metric numbers, data weights, colours and tabular numerals are unchanged.

| Role | Font | Size | Weight |
| --- | --- | --- | --- |
| Page title | DM Sans | 26px, 22px on small screens | 600 |
| Section heading | DM Sans | 18px, 17px on small screens | 600 |
| Subsection heading | DM Sans | 16px | 600 |
| Body and chat messages | DM Sans | 15px, 16px on small screens | 400 |
| Secondary text | DM Sans | 13px | 400 |
| Action button labels | DM Sans | Existing control sizes, 12-14px | 400 |
| Navigation | DM Sans | 14px | 500 |
| Issue card titles | DM Sans | 15px | 600 |
| Compact table data | DM Sans | 13px | 450 in light mode, 400 in dark mode |
| Compact table headers | DM Sans | 13px | 500 |
| Labels and status badges | DM Sans | 12px | 400-500 |
| Dates and card details | DM Sans | 13px | 400 |

Issue-card titles remain at 15px.

Action labels use `--weight-button`, which resolves to regular 400 to match the
Issues-page "Report for resident" button. Shared command bindings include page
actions, form submissions, save/cancel commands, notifications and collection
actions. Older dashboard and Parcel Trace overrides use the same token. This
does not change selected tabs, navigation, avatars, headings, field labels,
status badges, or table data. The Parcels-page registration action is labelled
"Register"; other registration titles and dashboard copy remain unchanged.

Dense operational tables use a slightly fuller variable-font weight in light
mode so data does not look thin, without making names or units bold. Primary
values use the same theme foreground; status colours remain semantic. Existing
table row geometry is retained. Mobile form inputs use 16px. Miniature login-preview illustrations have two
explicit 8-9px preview tokens; these are not the application's reading scale.
Large metric and login display roles also have named tokens.

Typography values are shared CSS variables, not page-local pixel sizes or
ad-hoc weights. Role bindings in `src/styles/typography.css` load last so older
page selectors cannot override the global body and primary heading roles.
Use `--type-page`, `--type-section`, `--type-subsection`, `--type-body`, and
`--type-secondary`, or the corresponding size/weight/family tokens for compact
components. Font sizes change only at fixed breakpoints, not with viewport width.

Tracking numbers, issue references, unit codes, dates, clocks, and countdowns use
DM Sans with `font-variant-numeric: tabular-nums`. This aligns digits and keeps
timers steady without adding a third font. Letters remain proportional.

## Intentional Output Fonts

Password-reset emails keep Arial with Helvetica/sans-serif fallbacks because
email clients cannot reliably load web fonts. Generated PDF reports keep the
built-in Helvetica family, including its bold face. These output-specific fonts
are intentional fallbacks, not website typography inconsistencies.

## Regression Checks

`tests/typography.test.js` prevents extra font faces, old aliases, Inter,
monospace, raw type sizes, and ad-hoc weights from returning to the stylesheets.
`tests/typography-assertions.mjs` verifies loaded fonts, visible text families,
page-title roles, tabular digits, and page overflow in mocked browser workflows.

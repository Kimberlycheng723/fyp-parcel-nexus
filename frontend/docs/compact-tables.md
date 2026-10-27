# Compact Tables

The chosen Accounts table is the shared table style across the application.
Rules live in `src/styles/compact-tables.css`, using existing workspace theme
variables and the bundled DM Sans font.

- Add `system-compact-table` to the semantic table and `compact-table-frame` to
  its border/scroll container. Opt in explicitly; do not restyle unrelated grids.
- Headers are 13px medium-weight text in a 44px row. Keep functional sorting
  arrows and selection checkboxes, without decorative heading icons.
- Body text is 13px with a slightly fuller 450 weight in light mode and regular
  400 weight in dark mode, in a minimum 60px row. Preserve semantic status
  colours; metadata is 13px. Photos and long content may increase height.
- Desktop cells use 12px vertical and 16px horizontal padding. Specific columns
  can use tighter padding when needed to keep their content readable.
- Rows have horizontal dividers reaching the frame edges, without vertical lines.
- Actions use labelled icon buttons with tooltips and visible keyboard focus.
- Pagination uses `compact-table-footer`. For a sibling footer, also use
  `compact-table-detached-footer` and `compact-table-has-footer` on the frame.
  Despite the class name, sibling footers join the table with no visual gap.
- Keep page-specific column widths, sort handlers, role permissions, and query
  parameters. Existing mobile card/list transformations stay responsive.
- `compact-data-page` provides the centered 1240px content limit on standalone
  table pages while the sidebar is expanded. With the desktop sidebar collapsed,
  table pages and their page headings fill the workspace, matching the board's
  horizontal edges. Mobile layouts remain unchanged. Do not constrain full-width
  boards or dashboard chart layouts.

Browser checks use `tests/compact-table-assertions.mjs`; the source coverage test
ensures every existing table surface opts in to this treatment.

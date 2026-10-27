# Staff Issue Views

> Current handler and status behavior is defined in [Forward-only issue workflow](forward-issue-workflow.md), confirmed 26 October 2026. Older invitation and drag/drop descriptions below are historical; the board is now read-only for dragging and all status changes use confirmations.

Admin and Guard routes share `StaffIssuesWorkspace` in `AdminDisputesPage.jsx`.
Both roles use the same board, grouped compact list, filters, pagination, and
realtime queue refresh. `staffCanMoveDispute` retains role-specific transitions:
Guards need accepted handler membership; active Admins can act without joining.

`components/StaffIssueCard.jsx` is the shared board and dashboard priority card.
It also supplies the handler avatars, hover/focus tooltips, inactivity alert,
and message indicators used by the list. Card styling lives in
`styles/admin-issue-cards.css`; dashboard cards keep the board's 232px width.

Admin and Guard open the same docked detail panel, including from dashboard
cards, list rows and notification links. Presentation is shared, while actions
remain role-specific. Render the detail component outside the workspace section.
Dashboard priority cards open the panel locally without navigating to Issues.
Closing restores the dashboard and card focus; status, note and message changes
refresh the dashboard data. View all still navigates to the Issues page.

The Admin detail panel docks flush against the viewport's top, right and bottom
edges, without rounded floating corners. It is up to 860px wide, retaining at
least 48px of backdrop on tablet/desktop and filling the width on small screens.
Its body scrolls independently
between the header/tabs and footer actions. A primary click that starts and ends
on the backdrop closes it; clicks and selection drags starting inside do not.
Escape and the top-right X remain available, and focus returns to the opener.
There is no duplicate Close button in the footer.
Both roles share the panel dimensions, focus trap, outside dismissal and focus restoration.
On desktop, the left information column and right tab content scroll independently.
Switching or reselecting a tab never scrolls the left column or the outer detail
body. Each right-side tab retains its scroll position. On small screens the
columns stack, with a stable-height independently scrolling discussion area.
The tabs label their content without repeating Resident chat, Internal Notes or
Activity History as another heading. Handler search uses a single subtle border
on focus, without nested blue/grey outlines.

Board cards reserve 74px for the three metadata rows, so missing parcel room,
unit or reported values cannot collapse their base height. The inactivity badge
adds its own 34px row above the category. Dashboard cards keep their existing
equal-height layout and last-update row. Board and dashboard horizontal scrollers
use neutral-grey keyboard focus outlines, retaining a visible focus indicator.

Issue list rows open details when clicked anywhere outside an interactive control.
The category and chevron buttons retain native keyboard access. Handler avatars
keep their hover/focus names; selecting row text does not open the detail panel.
Disabled/loading rows cannot open. Row clicks focus the category button first so
dismissing details returns keyboard focus to the corresponding record.

The fixed footer keeps Handled by, overlapping avatars and names on one line on
the left, with status actions on the right; it stacks the handler control above
status actions on small screens. Long names truncate with a full-name tooltip;
the handler dropdown lists every name in full. Section headings
are plain text with muted icons and subtle separators, without lavender bands.

The Admin detail header pairs the category or Other summary with its status and
keeps Date Reported and Last Activity together. Issue Description, Attachments
and Parcel Details occupy the left column. Resident chat, Internal Notes
and Activity History tabs share the right column; the two columns stack on small screens.
Previous Guard responses and Admin notes remain accessible in Internal Notes.
The footer identifies the handling staff as Handled by. The resident-message
composer reads Write a message to the resident, with an icon-only Send action inside the input.
Blank parcel-room rows and the Category property are omitted, including for Other issues. Drafts survive tab switches, and hidden
resident messages are not marked read.

The handler dropdown manages equal handlers separately from workflow status.
Any active staff member may self-assign on any nonclosed stage. Guards can invite
Guards; Admins can invite Guards or Admins, after confirmation. Accepted and
pending members share five slots. The plus button is disabled at capacity, while
the dropdown remains usable to leave, accept an existing invitation or cancel
one the viewer sent. Only the sender can cancel, including for Admins. Nobody
can remove another handler. Leaving asks for an optional reason. Accepted avatars
follow join order; pending members display a clock and Invited, waiting.

Pending invitations appear separately on the dashboard with Accept and Decline
(optional reason). Closed issues and inactive recipients invalidate invitations.
There is no time expiration. Assigning, inviting, accepting, declining, leaving
and mentioning never change status. My Issues includes accepted membership in
every nonclosed stage, ordered by oldest meaningful activity. Inactivity starts
at seven full days, with no notification. Views/read receipts do not reset it.

Change Status follows the server workflow. Accepted Guards can start Guard Review,
go back to New, escalate or close in New/Guard Reviewing. Active Admins may also
start Admin Review on Escalated issues, move backward to the previous review
stage, and close Admin Reviewing issues. Neither role closes Escalated directly.
Only Admins reopen Closed issues. Close Issue opens a required resolution-note
confirmation dialog; Cancel discards that note. The final note is shown in issue
details and the public resident conversation, with one marked response per
closure cycle. Board drops to Closed open the same confirmation dialog.

## Chat Layout

Resident chat and Internal Notes each fill the right discussion panel. Messages
scroll above a bottom-aligned composer; the left information column is unaffected.
Empty conversations show a small paired-chat illustration and a scoped empty
message. Inputs start at two lines, expand up to 180px, then scroll internally.
The send icon sits inside the bottom-right of both inputs. No character counter
is displayed. Limits remain 2000 characters for both message scopes, not a word limit.

Internal Notes retain keyboard-accessible mentions, coloured mention text and
the reminder Tag a staff member to notify them. Sent notes show mentions inline
only, without repeating recipients in a Mentioned row. The picker opens above the
composer to avoid being clipped at the panel bottom. Mentioned staff are notified
without assignment. Drafts and chat scroll positions survive tab switches.
New messages follow the conversation when at its end; reading older messages is
not interrupted. Closed issues retain the chat history without an editable input.
Both roles share this layout and the existing DM Sans type scale.

Dashboard responses include summary, parcel room, accepted handlers, message
counts, viewer-specific mentions and resident reply state. Shared SQL fragments
keep these indicators aligned with board/list cards.

Checks: final-issue-handlers.browser.mjs covers current permissions, handler
actions, closing/reopening, dashboard invitations, empty chats, expanding inputs,
in-input send icons, hidden counters, mentions and draft retention across Admin/Guard desktop/mobile
light/dark cases. staff-issue-cards.browser.mjs covers shared dashboard cards,
local detail opening/dismissal, refresh and keyboard focus.

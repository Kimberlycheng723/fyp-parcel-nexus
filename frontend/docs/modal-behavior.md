# Shared Modal Behaviour

All custom modal surfaces use `ModalBackdrop`, including Settings, accounts,
parcel editing/deletion, courier registration, issue details and confirmations,
resident issue editing/deletion, logout, and dashboard reports.

- Backdrop colour comes from `--modal-overlay-background`, matching Settings.
- Escape or a click outside dismisses the topmost modal only.
- A drag starting inside a modal does not dismiss it when released outside.
- Closing never submits the form or confirms the destructive action.
- Nested popups may consume Escape first, keeping their parent modal open.
- Existing in-progress save/upload protections are preserved.
- Mobile Settings remains full screen, with its existing Back navigation.

Native `<dialog>` surfaces use the same backdrop. The application installs shared
outside-click handling that dispatches the dialog's `cancel` event, matching native
Escape behaviour and preserving each component's cleanup and busy checks. Native
opening order determines which overlapping dialog is dismissed.

New custom modals should use `ModalBackdrop` with `onClose`, contain a labelled
`dialog` or `alertdialog`, and pass `disabled` during non-interruptible operations.
New native dialogs should handle `onCancel` to clear their owning React state
(or use native `close` handling when kept mounted).

Browser coverage: modal-dismissal, modal-overlays, Accounts, Personal Settings,
parcel-table-layout, and forward-issue-workflow.

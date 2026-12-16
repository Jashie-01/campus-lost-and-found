# Changelog

Notable changes to this project are recorded here.

## [Unreleased]

### Added
- Added a staff-only Appointments page and optional Google Calendar service-account sync for referral appointments, including item and claimant names, examiner/lab details, reschedule updates, cancellation cleanup, and retryable sync errors.
- Added office directions, contact details, a readable Philippine-time appointment, and a My Activities button to referral appointment emails.
- Added staff-managed external examination referrals when at least two claims are pending, regardless of score tie, including all pending claimants, app case IDs, one examiner/lab reference, notices, appointment and item-handoff tracking, examiner findings, and staff-controlled claim decisions.
- Added category-specific private verification answers to item reports and staff item edits, matching claimant prompts, and an “Other / not listed” category.
- Added per-question reporter/claimant comparison in staff review with a backward-compatible private-details fallback for existing items.
- Added an “Other / not listed” location with required per-item details, searchable display, and no automatic additions to the shared location choices.
- Added password visibility toggles to the login and registration forms.
- Added a Confirm Password field and validation to account registration.
- Made student-reported found items appear in Found Items immediately while keeping them unclaimable until staff receive them.
- Added category creation by name, alongside existing category selection; standard ownership questions are assigned automatically.
- Added a Profile page for all roles to update their name, email, and ID number.
- Added authenticated profile and password update endpoints; password changes verify the current password.
- Added a cropped, transparent magnifying-glass favicon across the site.
- Switched transactional claim email delivery from Resend to Brevo.

### Changed
- Replaced the synthetic fingerprint demonstration with external referral tracking. The app no longer generates comparison results or asks claimants to complete simulated scans.
- Renamed the student/faculty page title and navigation label from “My claims” to “My Activities.”
- Enabled browser-native validation prompts for required fields on report, edit, login, and registration forms; moved report/edit submission feedback beside the submit button.
- Changed staff workspace pages to a white, yellow, and near-black palette following a 60:30:10 balance, with a bright-yellow header, black logo, filled black Log out button with white text, and copyright-only footer; user-facing pages retain the blue theme and full footer.
- Changed student and faculty Log out buttons to a filled yellow style with black text.
- Moved the staff Public view navigation link before Claims.
- Applied the staff yellow theme to Public view for staff accounts; students and faculty keep the blue theme.
- Added page-specific skeleton loading to authenticated app pages until authentication and initial page setup/data loading are ready.
- Improved phone layouts by making the authenticated navigation an explicit collapsible flex menu and letting user headers and claim cards shrink on narrow screens.
- Moved the mobile navigation toggle beside Log out, removed its border, and improved icon contrast for both themes.
- Added an HTML claim-approval email with an “Open My Activities” CTA and plain-text link fallback; uses Render’s public URL when `APP_URL` is unset.
- Kept Manage and Edit actions on one row in the staff Items table.
- Moved the shared external-review workflow to item details; claim review links there while retaining claimant-specific decision controls.
- Styled the item page’s “Back to found items” link as a text-width button with a `#245B8F` border and text.
- Styled the claim review’s “Back to claims” link as a compact button with a `#245B8F` border.
- Restored the default categories on startup when a database already has users but is missing category rows.

### Fixed
- Fixed the staff Log item page initialization so Category and Where was it found? options load.

### UI updates (chronological)
1. Restyled the shared Log out button as a compact yellow primary action with navy text.
2. Redesigned the login page as a responsive, PSU-branded split screen and added Student, Faculty, and Staff sample-account quick-fill buttons.
3. Rebuilt the System Architecture page with system layers, claim lifecycle flows, deployment details, planned work, and a dark/light theme toggle.
4. Redesigned registration to match the login experience while preserving its fields and validation, with responsive role and ID choices.
5. Rebuilt the comparison page around verified item-search, claim-review, and pickup workflows, using archived product screenshots instead of unsupported prototype claims.
6. Added an archived-before/current-after login comparison and an explanation of the visible design changes; documented that the original prototype was not preserved.

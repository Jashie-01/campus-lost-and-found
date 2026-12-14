# Changelog

Notable changes to this project are recorded here.

## [Unreleased]

### Added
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
- Renamed the student/faculty “My claims” page to “My Activities.”
- Enabled browser-native validation prompts for required fields on report, edit, login, and registration forms; moved report/edit submission feedback beside the submit button.
- Changed staff workspace pages to a white, yellow, and near-black palette following a 60:30:10 balance, with a bright-yellow header, black logo, filled black Log out button with white text, and copyright-only footer; user-facing pages retain the blue theme and full footer.
- Changed student and faculty Log out buttons to a filled yellow style with black text.
- Moved the staff Public view navigation link before Claims.
- Added an HTML claim-approval email with an “Open My Activities” CTA and plain-text link fallback; uses Render’s public URL when `APP_URL` is unset.
- Kept Manage and Edit actions on one row in the staff Items table.
- Restyled the shared Log out button with a `#E4B900` border and text.
- Styled the item page’s “Back to found items” link as a text-width button with a `#245B8F` border and text.
- Styled the claim review’s “Back to claims” link as a compact button with a `#245B8F` border.
- Restored the default categories on startup when a database already has users but is missing category rows.

### Fixed
- Fixed the staff Log item page initialization so Category and Where was it found? options load.

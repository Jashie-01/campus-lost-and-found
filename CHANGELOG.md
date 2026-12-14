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
- Kept Manage and Edit actions on one row in the staff Items table.
- Restyled the shared Log out button with a `#E4B900` border and text.
- Styled the item page’s “Back to found items” link as a text-width button with a `#245B8F` border and text.
- Styled the claim review’s “Back to claims” link as a compact button with a `#245B8F` border.
- Restored the default categories on startup when a database already has users but is missing category rows.

### Fixed
- Fixed the staff Log item page initialization so Category and Where was it found? options load.

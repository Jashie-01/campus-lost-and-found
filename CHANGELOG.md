# Changelog

Notable changes to this project are recorded here.

## [Unreleased]

### Added
- Added password visibility toggles to the login and registration forms.
- Added a Confirm Password field and validation to account registration.
- Made student-reported found items appear in Found Items immediately while keeping them unclaimable until staff receive them.
- Added category creation by name, alongside existing category selection; standard ownership questions are assigned automatically.

### Changed
- Renamed the student/faculty “My claims” page to “My Activities.”
- Changed the shared Log out button background to `#FECD06`.
- Styled the item page’s “Back to found items” link as a full-width button with a `#245B8F` border.
- Restored the default categories on startup when a database already has users but is missing category rows.
# FindIt – Campus Lost & Found System

A web app where students report lost and found items, get suggested matches and claim what is theirs. CS342 Software Engineering course project.

Built around the German Jordanian University: each report has a campus (Mushaqar or Jabal Amman), a building, a spot and, an optional room.

**Status:** Phase 3 of 6. Students can register, report lost and found items with a photo, edit or delete their own, and search all reports. Matches and claims come next.

## Stack

Node.js, Express 5, MySQL/MariaDB (XAMPP), EJS, bcrypt, express-session (stored in MySQL), multer, sharp (removes location data from photos), Jest and Supertest.

The interface uses Atkinson Hyperlegible Next, included under the SIL Open Font License (`src/public/fonts/LICENSE.txt`).

## Setup

1. Start MySQL from the XAMPP Control Panel.
2. `npm install`
3. Copy `.env.example` to `.env` and fill it in, including `SESSION_SECRET` and `ADMIN_PASSWORD`.
4. Copy `.env` to `.env.test` and change `DB_NAME` to `findit_test`.
5. `npm run db:setup` (run it again after pulling changes: it upgrades an existing database)
6. `npm run dev`, then open http://localhost:3000

`npm run db:setup -- --reset` deletes both databases and creates them again.

`npm run db:demo` loads demo items into the dev database. Their photos are private and not part of this repository, so the command only works where `seed-data/whatsapp/` exists.

## Admin area

An admin logs in through the same form as a student and gets an **Admin** link in the navbar. The first admin is created by `npm run db:setup` from `ADMIN_EMAIL` and `ADMIN_PASSWORD`. Every page under `/admin` is for admins only (a student gets 403) and every action needs a CSRF token.

- **Overview:** counts of users, items (lost and found, open, claimed, returned), claims waiting, suspicious reports waiting and items returned this month, plus the latest admin actions.
- **Users:** search by name or email, disable or enable a student. A disabled student is logged out at once and cannot log in. An admin cannot disable themselves or another admin.
- **Items:** search and filter (type, status, category, hidden or with a pending report), hide or unhide, delete (also removes the item photo and all claim proof photos), or override the status. Setting a claimed item back to Open rejects its approved claim.
- **Reports:** each suspicious report with its item and reason. Only admins see who reported. Dismiss it, or hide the item (which closes every waiting report on that item).
- **Log:** every admin change is written to `admin_actions` in the same transaction as the change.

| Overview | Items |
|---|---|
| ![Admin overview](docs/screenshots/admin-dashboard-desktop.png) | ![Manage items](docs/screenshots/admin-items-desktop.png) |
| **Users** | **Reports** |
| ![Manage users](docs/screenshots/admin-users-desktop.png) | ![Suspicious reports](docs/screenshots/admin-reports-desktop.png) |

`npm run screenshots` logs in as the demo admin, tries every admin action and rewrites these pictures (phone versions are in `docs/screenshots/` too).

## Tests

Run `npm test` (after `npm run db:setup`).

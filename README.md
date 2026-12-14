# FindIt – Campus Lost & Found System

A web app where students report lost and found items, get suggested matches and claim what is theirs. CS342 Software Engineering course project.

Built around the German Jordanian University: each report has a campus (Mushaqar or Jabal Amman), a building, a spot and, on the main campus, an optional room.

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

## Tests

Run `npm test` (after `npm run db:setup`).

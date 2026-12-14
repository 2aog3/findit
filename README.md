# FindIt – Campus Lost & Found System

A web app where students report lost and found items, get suggested matches and claim what is theirs. CS342 Software Engineering course project.

**Status:** Phase 2 of 6. Students can register, log in and log out. Item reports come next.

## Stack

Node.js, Express 5, MySQL/MariaDB (XAMPP), EJS, bcrypt, express-session (stored in MySQL), Jest and Supertest.

## Setup

1. Start MySQL from the XAMPP Control Panel.
2. `npm install`
3. Copy `.env.example` to `.env` and fill it in, including `SESSION_SECRET` and `ADMIN_PASSWORD`.
4. Copy `.env` to `.env.test` and change `DB_NAME` to `findit_test`.
5. `npm run db:setup`
6. `npm run dev`, then open http://localhost:3000

`npm run db:setup -- --reset` deletes both databases and creates them again.

## Tests

Run `npm test` (after `npm run db:setup`).

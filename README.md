# FindIt – Campus Lost & Found

[![tests](https://github.com/2aog3/findit/actions/workflows/tests.yml/badge.svg)](https://github.com/2aog3/findit/actions/workflows/tests.yml)

A web app where students at the German Jordanian University (GJU) report lost and found items, get suggested matches, claim what is theirs with proof, and follow each item until it is handed back. Admins moderate users, items and reports.

CS342 Software Engineering course project, and a portfolio project.

![FindIt home page: two luggage-tag buttons to report a lost or found item, and the recently found and recently lost items](docs/screenshots/home-desktop.png)

> The screenshots in this README use made-up items drawn for the purpose. No real student data is in this repository.

## Why FindIt exists

During exam week, I left my iPad on a bench on campus and ran to make it to my exam on time. Getting it back took a long time: I posted in the university WhatsApp group, then scrolled through hundreds of messages about lost chargers, keys and water bottles, hoping the right person would see the right message.

FindIt is the app I wish I'd had that day: one place to report a lost or found item, search properly, and get matched automatically, instead of relying on luck and a busy group chat.

Lesson learned: the exam mattered. So did the iPad. 🙂

## The problem

Today, lost and found at GJU lives in a WhatsApp group. Every post is a photo and a line of text, and a new post buries the old one. There is no search and no way to see whether an item is still waiting or already returned. People post phone numbers and photos of their ID cards in front of hundreds of members, and anyone can answer "that's mine".

## How FindIt solves it

| In the group chat | In FindIt |
|---|---|
| Posts scroll away | Every report is kept, with a status: open, claimed, returned |
| Scrolling to look | Search by keyword, type, category, color, campus, building, date and status |
| You guess who owns it | Suggested matches with a score and the reasons for it |
| "That's mine" in public | A claim with private proof that only the finder, the claimant and admins can read |
| Phone numbers in public | Contact details are shared only after the finder approves a claim, and only with that claimant |
| Nobody moderates | Admins can hide an item, disable an account and review reports |

Places are real GJU places: a campus (Main Campus in Mushaqar, or Jabal Amman), a building, a spot such as "Corridor" or "Cafeteria", and an optional room such as `H202` or `SI202`. The form checks that the room fits the building.

## Features

### Students

- **Register and log in.** Registration is limited to `@gju.edu.jo` addresses. Sessions are stored in MySQL and expire after 30 idle minutes, 8 hours at most.
- **Report a lost or found item** with category, color, place, date, description and an optional photo.
- **Browse and search** all open items, with filters and pages.
- **Suggested matches** on each open item, scored out of 100 (category, color, building, room, date). Only matches of 60 or more are shown, each with its reasons.
- **Claim a found item** by describing proof, with an optional private photo and, if you reported it as lost, a link to your own lost report. The finder approves or rejects. Approving one claim rejects the others in the same transaction.
- **Track status:** open, then claimed, then returned when the finder confirms the handover, which also closes the linked lost report. If you find your lost item yourself, close its report with "I got it back".
- **Contact after approval.** The finder and the approved claimant see each other's email and, if they added one on their Profile page, a "Chat on WhatsApp" link with a ready message in English or Arabic.
- **Notifications** for new claims, decisions and matches, with an unread count in the navbar.
- **Report a problem** with a reason. While an item is open, anyone but its owner can flag it as suspicious. Once it is claimed, only the approved claimant can report a problem with the handover. A returned item cannot be reported.
- **Home page** with "Recently found" (items with photos first) and "Recently lost".
- **Arabic titles and names** show correctly, with a self-hosted Arabic font.
- **Privacy page** saying what is stored, who sees it and how to have it deleted.
- **Profile page** to edit first and last name, add an optional WhatsApp number, change the password and turn on two-factor login.

| Browse and filter | Suggested matches |
|---|---|
| ![Browse items](docs/screenshots/browse-filters-desktop.png) | ![Suggested matches with a score](docs/screenshots/item-matches-desktop.png) |
| **Report an item** | **Claim with proof** |
| ![Report form](docs/screenshots/report-form-desktop.png) | ![Claim form](docs/screenshots/claim-form-desktop.png) |
| **Finder reviews claims** | **Contact after approval** |
| ![Finder reviews claims](docs/screenshots/claims-finder-desktop.png) | ![Contact details and WhatsApp link after approval](docs/screenshots/contact-whatsapp-desktop.png) |
| **My items** | **Notifications** |
| ![My items](docs/screenshots/my-items-desktop.png) | ![Notifications](docs/screenshots/notifications-desktop.png) |

Every page also has a phone layout: see `docs/screenshots/*-phone.png`.

### Admins

An admin logs in through the same form and gets an **Admin** link. Every page under `/admin` is for admins only (a student gets 403) and every action needs a CSRF token.

- **Overview:** users, items (lost and found, open, claimed, returned), claims waiting, reports waiting and items returned this month, plus the latest admin actions.
- **Users:** search, disable or enable a student. A disabled student is logged out at once. An admin cannot disable themselves or another admin. For a student who lost both the phone and the recovery codes, an admin can reset two-factor login (after ticking a confirmation box): the student is logged out everywhere, it is written to the security log, and it is never possible on an admin account.
- **Items:** search and filter (including hidden items and items with a pending report), hide or unhide, delete (this also removes the item photo and every claim proof photo), or override the status. Setting a claimed item back to Open rejects its approved claim.
- **Reports:** suspicious items and handover problems, each with its reason. Only admins see who reported. A suspicious report is dismissed, or the item is hidden. A handover problem is marked as handled, with a link to manage the item (hiding it would cut the claimant off from the finder).
- **Action log:** every admin change is written to `admin_actions` in the same transaction as the change.
- **Security log:** logins, failed logins, lockouts, two-factor and password changes.

| Overview | Items |
|---|---|
| ![Admin overview](docs/screenshots/admin-dashboard-desktop.png) | ![Manage items](docs/screenshots/admin-items-desktop.png) |
| **Users** | **Reports** |
| ![Manage users](docs/screenshots/admin-users-desktop.png) | ![Suspicious reports](docs/screenshots/admin-reports-desktop.png) |

## Tech stack

| Part | Choice |
|---|---|
| Server | Node.js, Express 5 |
| Database | MySQL (MariaDB in XAMPP) through `mysql2/promise`, parameterized queries only |
| Pages | EJS templates and plain CSS: no frontend framework, no build step |
| Accounts | `bcrypt`, `express-session` stored with `express-mysql-session`, `express-rate-limit`, `otpauth` and `qrcode` (two-factor), `helmet`, `zod` |
| Photos | `multer` for uploads, `sharp` to re-encode them |
| Input | `libphonenumber-js` for WhatsApp numbers, `flatpickr` for the date picker |
| Tests | Jest and Supertest, plus a Playwright walkthrough that makes the screenshots |
| Font | Atkinson Hyperlegible Next, self-hosted under the SIL Open Font License (`src/public/fonts/LICENSE.txt`) |

## Architecture

The code is layered, and each layer has one job:

```
route  →  middleware  →  controller  →  model / service  →  MySQL
URL       login, admin,    reads the      all SQL is in       InnoDB,
only      CSRF, upload     request,       models/; services   utf8mb4
                           renders or     hold the rules
                           redirects      (matching, photos,
                                          notifications, admin)
```

- No SQL outside `models/`, and no `req` or `res` inside models or services, so the rules can be tested without a browser.
- Every form is POST, redirect, GET, with a flash message.
- One error handler renders the 404, 403 and 500 pages.

A claim, step by step: the claimant submits `POST /items/:id/claims`. The route checks the login, reads the upload and checks the CSRF token. The controller validates the proof and the optional photo. The claim model saves it, the notification service tells the finder (best effort: a failure is logged, never shown), and the user is redirected to the item page. The finder's approval (`POST /claims/:id/approve`) runs in one transaction: approve this claim, reject the other pending ones, set the item to `claimed`.

```
findit/
├── database/        schema.sql, setup and migrate scripts, demo data loader
├── docs/            diagrams and screenshots
├── src/
│   ├── config/      env, DB pool, session, upload rules, fixed lists, matching weights
│   ├── routes/      URL → controller
│   ├── controllers/ read the request, call models and services
│   ├── models/      all SQL, one file per table
│   ├── services/    matching score, photos, notifications, admin changes and log
│   ├── middleware/  requireLogin, requireAdmin, CSRF, errors
│   ├── validators/  input checks, one per form
│   ├── views/       EJS pages and partials
│   └── public/      CSS, small scripts, fonts
├── scripts/         Playwright walkthrough that makes the screenshots
└── tests/           unit and integration tests
```

Tables: `users`, `items`, `claims`, `notifications`, `reports`, `admin_actions`, and `sessions` (used by the session store).

## Diagrams

### Use case diagram

![Use case diagram](docs/diagrams/use-case-diagram.png)

What students and admins can do; an admin can also do everything a student can.

### Context diagram (level 0)

![Context diagram](docs/diagrams/dfd-level-0-context.png)

The data FindIt exchanges with students, admins and the breached-password service.

### Level 1 data flow diagram

![Level 1 DFD](docs/diagrams/dfd-level-1.png)

The eight processes inside FindIt and the data stores they use.

The editable draw.io sources are [use-case-diagram.drawio](docs/diagrams/use-case-diagram.drawio) and [dfd.drawio](docs/diagrams/dfd.drawio) (both data flow diagrams).

The processes are written out in [pseudocode](docs/pseudocode.md), with a table linking each one to its use cases and data stores.

## Security and privacy

The full checklist is in [docs/security-audit.md](docs/security-audit.md) and the reasoning (assets, attackers, STRIDE threats) in [docs/threat-model.md](docs/threat-model.md). Vulnerabilities can be reported privately: see [SECURITY.md](SECURITY.md).

- **Passwords** are hashed with bcrypt and never logged. They need 10 or more characters, may not be a common password or the email, and are checked against known breaches (Have I Been Pwned, k-anonymity: only the first 5 characters of a hash are sent; if the service is down the check is skipped and logged).
- **Login protection:** 5 wrong passwords lock that account for 15 minutes, on top of a per-address limit. A wrong password, an unknown email and a locked account all show the same message, so nobody can tell which emails exist.
- **Two-factor login** (authenticator app, TOTP): optional for students, required for admins. Turning it on needs the password, and an admin should do it right after deployment. Each code works once, there are ten one-time recovery codes (stored hashed), and turning it off needs the password and a code. New recovery codes can be copied or downloaded as a text file (made in the browser; the server keeps only hashes), replaced only after a code from the app or a recovery code, and you are warned when 3 or fewer are left.
- **Sessions:** a new id at login, password change and two-factor changes; 30 minutes idle and 8 hours at most; `httpOnly`, `sameSite=lax`, `Secure` over HTTPS. Changing the password logs out every other device.
- **Security log** for admins (`/admin/security`): logins, failures, lockouts, two-factor and password changes, admin actions on accounts. Passwords and codes are never written to it.
- **CSRF token** on every POST form. **Rate limits** on login, registration, codes, password changes, claims, reports, uploads and search.
- **SQL injection:** parameterized queries only, sort and filter columns are whitelisted, and input goes through Zod schemas. The app connects as a MySQL user that cannot drop or alter tables.
- **XSS and headers:** EJS escapes all user data. A strict Content-Security-Policy (own origin only, no inline code), frame denial, `nosniff`, a referrer policy, a locked-down `Permissions-Policy`, and cross-origin policies. An OWASP ZAP scan runs in CI.
- **Admin access:** every `/admin` route is checked by a test (visitors are sent to log in, students get 403). The app refuses to start with a weak `SESSION_SECRET`, and in production with the database `root` user.
- **Ownership is checked** on every edit, claim decision and status change, not only at login.
- **Uploads:** JPEG, PNG or WebP only (checked from the first bytes of the file, not the name), 2 MB at most, server-generated file names. A small file with huge dimensions (an image bomb) is refused: at most 10,000 pixels on a side and 50 million in total, with a 10 second processing limit. Every photo is re-encoded with `sharp` to WebP, at most 1600px with a smaller thumbnail for cards, which drops EXIF and GPS data.
- **Photos are not static files.** `GET /items/:id/photo` applies the item's visibility rules, and a claim's proof photo is served only to the claimant, the finder and admins.
- **Contact details** (email and phone) are read from the database only for an approved claim. A pending or rejected claimant never sees them, and an item page shows a reporter's name, never an email.
- **No identity documents:** the app never asks for student ID numbers, and the proof form tells students not to upload photos of ID cards.
- **Moderation:** hidden items return 404 to everyone except their owner and admins; disabled users are logged out on their next request.
- **Supply chain:** `npm audit`, gitleaks and CodeQL in CI, Dependabot, GitHub secret scanning with push protection.

| Two-factor setup | Admin security log |
|---|---|
| ![Two-factor setup](docs/screenshots/two-factor-setup-desktop.png) | ![Security log](docs/screenshots/admin-security-log-desktop.png) |

Known limit: the `@gju.edu.jo` rule checks the text of the address, not that the person owns it, and registration says when an address is taken. Email verification would close both (see the future improvements).

## Testing

```bash
npm test
```

Run them after [Setup](#setup), which creates the test database. There are 916 tests in 33 suites (Jest and Supertest), including the failure and permission cases: ownership, hidden items, CSRF, upload rejection, invalid status changes, admin access and every admin action. Unit tests cover the matching score and the validators without a database. Integration tests run against a separate `findit_test` database and never touch `findit`.

```bash
npm run screenshots
```

starts the app on the test database with made-up items and random passwords, walks through every student and admin flow as the demo accounts with Playwright (checking the result of each step against the database), follows every link for each role, checks contrast and sideways scrolling at 320px and rewrites `docs/screenshots/`. Run `npx playwright install chromium` once before the first time.

## Setup

You need Node.js and MySQL or MariaDB (XAMPP is enough).

npm install may report moderate vulnerabilities; they are all in development tools, and npm audit --omit=dev reports 0.

1. Start MySQL from the XAMPP Control Panel.
2. Get the code and install it (if you have the project as a zip, unzip it and run only `npm install` in its folder):
   ```bash
   git clone https://github.com/2aog3/findit.git
   cd findit
   npm install
   ```
3. Copy `.env.example` to `.env` and fill it in:
   - `SESSION_SECRET`: at least 32 random characters. Make one with `node -e "console.log(require('crypto').randomBytes(48).toString('hex'))"`. The app will not start with a short or placeholder secret.
   - `DB_USER` and `DB_PASSWORD`: a limited database user that `npm run db:setup` creates for you (the example uses `findit_app`). Choose any password. The app never connects as `root`.
   - `DB_ADMIN_USER` and `DB_ADMIN_PASSWORD`: the database server's own admin, used only by `db:setup` to create the databases, tables and that limited user. In XAMPP this is `root` with no password.
   - `ADMIN_EMAIL` and `ADMIN_PASSWORD` (12 or more characters): the admin account of the site.
   - `CONTACT_EMAIL` (optional): shown on the Privacy page for deletion requests. Empty points to this repository.
   - `APP_URL` (optional): the site's public address, needed only for the preview picture of shared links.
4. Copy `.env` to `.env.test` and change `DB_NAME` to `findit_test`.
5. Create the databases, the limited user and the admin: `npm run db:setup` (run it again after pulling changes: it also upgrades an older database). The limited user can only read and write rows (`SELECT`, `INSERT`, `UPDATE`, `DELETE`) in the two FindIt databases. It cannot create or drop tables, grant rights or see other databases, so a bug in the app cannot wipe the database.
6. `npm start`, then open http://localhost:3000. Use `npm run dev` instead to restart automatically while editing code. The admin is asked to set up two-factor login at the first log in.

`npm run db:setup -- --reset` drops both databases and creates them again.

**Maintenance.**

- `npm run delete-user -- name@gju.edu.jo` shows what an account holds; add `--yes` to delete the account, its items, claims and photos for good. Admin accounts are refused.
- `npm run photos:orphans` lists files in `uploads/` that no item or claim uses. It deletes nothing.
- `npm run photos:optimize` converts photos saved by an older version to WebP with thumbnails. It first copies the originals to `uploads-backup/` (not in git); delete that folder once you are happy, because it still holds them.

**Run with Docker.** If you prefer not to install MySQL, Docker runs the app and its own MariaDB 10.11 together:

1. Copy `.env.example` to `.env` and set `DB_PASSWORD`, `DB_ADMIN_PASSWORD` (the password the database container gets for its `root`), `SESSION_SECRET` (32 or more random characters) and `ADMIN_PASSWORD` (12 or more characters).
2. `docker compose up --build`
3. Open http://localhost:3000 and log in as `ADMIN_EMAIL`. The admin must set up two-factor login first.

When the database reports healthy, a one-off `setup` container runs `db:setup` (tables, the limited database user, the admin) and exits; only it is given the database root password and the admin password. The app container then starts. The site is published on `127.0.0.1` only, so other computers cannot reach it over plain HTTP; for real hosting put an HTTPS proxy in front. The app runs as a non-root user on a read-only filesystem (only the uploads volume and `/tmp` can be written), with a health check on `/healthz`. Each container is limited to 512 MB of memory and one CPU. The database and the uploaded photos live in the named volumes `findit-db` and `findit-uploads`, so they survive `docker compose down` (add `--volumes` to delete them). `.dockerignore` keeps `.env`, `seed-data/`, `uploads/` and `node_modules/` out of the image. Behind an HTTPS proxy set `SECURE_COOKIES=true` and `TRUST_PROXY=1` in `.env`; on plain `http://localhost` they stay off, because a Secure cookie would never come back.

**Demo data.** `npm run db:demo` fills the dev database with about 200 lost and found reports, rewritten from a real campus group chat without names, numbers or quotes, with their real photos. The chat export and the photos are private and are not in this repository, so the command works only where `seed-data/` exists. Without it, `npm run screenshots` still gives you a complete demo on the test database. The demo accounts are:

- `demo1@findit.local` to `demo5@findit.local` (students)
- `demo.admin@findit.local` (admin)

Their passwords are the ones you set as `DEMO_STUDENT_PASSWORD` and `DEMO_ADMIN_PASSWORD` in `.env`. The demo admin, like any admin, is asked to set up two-factor login on the first log in.

## Future improvements

- **A "Delete my account" button** on the Profile page. Today deletion is a request by email, carried out with `npm run delete-user`.
- **Email verification link on registration.** Email a one-time token and activate the account only after the link is clicked. This would close the gap in the `@gju.edu.jo` rule.
- **Full Arabic and English site with a right-to-left layout.** Today only the WhatsApp message has both languages. A full version needs translated pages, a language switch saved per user, and RTL styles.

## Author

Ahmad Abuzaid, CS342 Software Engineering, German Jordanian University.

## License

MIT, see [LICENSE](LICENSE).

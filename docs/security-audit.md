# Security audit

A checklist of the controls in FindIt, where each lives, and how it is tested. The attackers and threats behind them are in [threat-model.md](threat-model.md). Status: **done**, **partial** (with the reason) or **needs the host** (the app cannot do it alone).

| # | Check | Status | Where and how it is checked |
|---|---|---|---|
| 1 | API keys | done | There are no third-party API keys. The one outside call, the breached-password range lookup, sends no key and no password. |
| 2 | Environment variables | done | Secrets live only in `.env` (git-ignored). `src/config/env.js` stops the app at start-up if a value is missing, or if `SESSION_SECRET` is under 32 characters or a placeholder; in production it also refuses the database `root` user and an empty password. `tests/unit/env.test.js`, `tests/integration/production.test.js`. |
| 3 | Keys committed to git | done | `.env` is ignored. gitleaks scans every push in CI; GitHub secret scanning and push protection are on. The history was rewritten once to remove personal data. |
| 4 | Admin routes | done | `router.use(requireAdmin)` on `/admin`, `authorize()` per permission (`config/permissions.js`). `tests/integration/access.test.js` lists every admin route: visitor 302 to login, student 403. |
| 5 | Authentication | done | bcrypt cost 12, 10 character minimum, common and breached passwords refused, account lockout, generic login error, session renewed at login, two-factor (TOTP, required for admins). `tests/integration/account-security.test.js`, `auth.test.js`. |
| 6 | User permissions | done | Ownership checked for every edit, claim decision and status change; contact details and proof only for the parties; hidden items are a 404. Tests per feature. |
| 7 | Input sanitizing | done | Zod schemas (`src/validators`) with explicit field rules; `validate()` middleware for params and queries. `tests/unit/schema.test.js`, `*.validator.test.js`. |
| 8 | XSS | done | `<%= %>` everywhere for user data, `<%- %>` only for includes; CSP with no inline code and no external origins. `tests/integration/headers.test.js`; a Playwright run showed no CSP violations. |
| 9 | SQL injection | done | Parameterized queries only, SQL only in `models/`, whitelisted sort and filter columns. |
| 10 | Database rules | done | Foreign keys, unique keys, `NOT NULL`, strict mode on each connection. The app uses the limited user `findit_app` (SELECT, INSERT, UPDATE, DELETE, temporary tables), created by `db:setup`. `tests/integration/db-user.test.js`. *Note:* on XAMPP the empty `test` database is visible to every user. |
| 11 | Rate limiting | done | `src/config/rate-limit.js`: per-route limits, a site-wide limit and one for photos, keys per user or address, plus the per-account lockout. `tests/integration/rate-limits.test.js`. |
| 12 | Spend cap | not applicable | No paid API or service is used. The Docker and CI setup use free tiers only. |
| 13 | File uploads | done | JPEG, PNG, WebP checked from the first bytes, 2 MB, server-generated names, re-encoded (drops EXIF), served only by routes that check visibility. |
| 14 | CSRF | done | Token on every POST form, `verifyCsrf` per route, multipart forms check it after multer. |
| 15 | CORS | done | Not enabled: no cross-origin access is allowed, and no API is used by other sites. |
| 16 | HTTPS | needs the host | The app sends `Secure` cookies, HSTS and `upgrade-insecure-requests` when `SECURE_COOKIES` is on (the default in production) and trusts one proxy (`TRUST_PROXY`). The TLS certificate must come from the host or a proxy. |
| 17 | Security headers | done | helmet: CSP, `X-Frame-Options`, `nosniff`, `Referrer-Policy`, cross-origin policies (`CORP` and `COEP`), plus a `Permissions-Policy`. The OWASP ZAP baseline scan runs in CI. |
| 18 | Secure cookies | done | `httpOnly`, `sameSite=lax`, `Secure` over HTTPS, 30-minute idle and 8-hour absolute limits. `tests/integration/auth.test.js`, `production.test.js`. |
| 19 | Debug mode | done | No debug routes. Errors go through one handler that shows plain pages and never a stack trace (it is only written to the server log). |
| 20 | Production settings | done | `NODE_ENV=production` turns on the strict checks above; the Docker image is built with production packages only, runs as a non-root user, and has a health check (`/healthz`). |

## Also in place

- **Security log** (`/admin/security`): failed and successful logins, lockouts, two-factor and password changes, admin account actions. No passwords or codes.
- **Account security for students:** change password (needs the current one, ends other sessions) and optional two-factor on the Profile page.
- **Supply chain:** `npm audit` in CI (fails on production dependencies), CodeQL, Dependabot (npm, Actions, Docker), `SECURITY.md` with private reporting.
- **Branch protection on `master`:** the checks test, audit, secrets, docker and zap are required for pull requests, and force-push and deletion are blocked. The repository owner can still push directly (a solo project); this is a deliberate choice.
- **Docker:** Dockerfile and Compose with MariaDB 10.11; CI builds and starts it.

## CodeQL

CodeQL runs on every push (`.github/workflows/codeql.yml`). Its first run raised one real gap, fixed: photo routes were outside the site-wide rate limit on purpose (a page of pictures would use it up), so they now have their own, generous limit. The other alerts were dismissed with a reason in GitHub: SHA-1 for the breached-password lookup (the API needs it; it is not used to store passwords), random-named photo files flagged as "temporary", the admin `back` address (only accepted if it is an admin list page), and static files and the health check without a limit (cheap, no private data).

## OWASP ZAP baseline

Runs in CI against the app started with Docker Compose (`.github/workflows/tests.yml`, job `zap`, rules in `.zap/rules.tsv`). The first run found real gaps, which were fixed: a missing `Permissions-Policy` and `Cross-Origin-Embedder-Policy`. Four alerts are ignored on purpose:

| Rule | Why accepted |
|---|---|
| 10027 Suspicious comments | False positive: the word "from" in our own comments in a public script. |
| 10049 Non-storable content | Pages are not meant to be stored by shared caches. |
| 10111 Authentication request identified | Information only: it found the login form. |
| 10112 Session management response identified | Information only: it saw the session cookie. |

The scan is unauthenticated, so it covers the public pages; the logged-in and admin pages are covered by the integration tests.

## Code review, December 2026

A review of the whole codebase (application, database scripts, Docker and workflows), by reading the code.

| # | Severity | Finding | Status |
|---|---|---|---|
| 1 | Medium | The owner of an item an admin had hidden could still approve a claim and so get the claimant's email and number. | Fixed: `claimModel.approve` refuses hidden items and the button is gone. `claims.test.js`. |
| 2 | Medium | Two-factor could be turned on without the password, so anyone at an unlocked session could lock the owner out. | Fixed: setup needs the password. `account-security.test.js`. |
| 3 | Medium | Registration does not check that a person owns the `@gju.edu.jo` address. | Accepted limit: needs an email verification link (see the README). |
| 4 | Low | An admin without two-factor could still fetch item and proof photos. A stolen admin password is enough until the admin has enrolled. | Photos fixed (403 until enrolled). The second part is accepted: enrol right after deployment. `account-security.test.js`. |
| 5 | Low | The password alone could replace the recovery codes, which can then turn two-factor off. | Fixed: a code from the app or a recovery code is required. |
| 6 | Low | An email such as `a?bcc=...@gju.edu.jo` added hidden recipients to the contact link. | Fixed: only letters, digits and `. _ + -` before the `@`. `auth.validator.test.js`. |
| 7 | Low | The Docker app container held the database root password and the admin password. | Fixed: a one-off `setup` service gets them. Checked by the CI `docker` job. |
| 8 | Low | Docker published plain HTTP on every network interface. | Fixed: bound to `127.0.0.1`. Checked by the CI `docker` job. |

While fixing 4: an error on a photo address crashed the error page for a logged-in user (outside production this showed a stack trace). Fixed.

The admin reset of a student's two-factor login (for a lost phone and lost codes) was added afterwards. It needs a confirmation, ends the student's sessions, is written to both logs and refuses admin accounts. The admin must make sure it is really the student asking: afterwards the password alone logs in.

## Known limits

- Registration reveals whether an email is already registered, and the `@gju.edu.jo` rule checks text only. Email verification would close both (see the README).
- The 2FA secrets are encrypted with a key derived from `SESSION_SECRET`: changing it makes saved secrets unreadable, and those users need their recovery codes.
- The breached-password check fails open (the registration still works) when the service cannot be reached, and logs it.
- Moderate Dependabot alerts exist in Jest and nodemon (`minimatch`, `glob`). These are development tools and are not in the production install or the Docker image (`npm audit --omit=dev` reports none).
- A migration run needs a fresh or already upgraded database; `db:setup` handles both.

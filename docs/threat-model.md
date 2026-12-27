# Threat model (STRIDE)

What FindIt protects, who might attack it, where the trust boundaries are, and what stops each threat. It is written for the size of this project: a campus site with a few thousand possible users and no payments. The checklist of controls is in [security-audit.md](security-audit.md).

## Assets

| Asset | Why it matters |
|---|---|
| Accounts (email, password hash, optional WhatsApp number) | A taken account lets someone claim items or read contact details as that student. The admin account controls everyone's data. |
| Claim proof (text and optional photo) | It is what proves an item is yours. Anyone who sees it can copy it and claim the item. |
| Contact details shared after an approved claim | Email and phone of two students. |
| Item data and photos | Photos can show private things, so the file's hidden data (EXIF, GPS) is removed. |
| Sessions | Whoever holds a session cookie is that user. |
| Two-factor secrets and recovery codes | They protect the accounts that matter most. |
| The database and the server | Everything above lives there. |

## Actors

| Actor | Trust |
|---|---|
| Visitor | None. Sees only the landing page, register and log in. |
| Student | Logged in. Trusted with their own data only. May be dishonest (a fake claimant) or careless (a weak password). |
| Admin | Trusted with moderation, but a stolen admin account is the worst case, so admins must use two-factor login. |
| Attacker | Anyone on the internet: guesses passwords, replays leaked passwords, sends crafted input, tricks a logged-in user's browser. |
| Hosting operator | Runs the server. Outside this application's control. |

## Trust boundaries and data flow

```mermaid
flowchart LR
  B[Browser] -->|"HTTPS (boundary 1)"| P[Reverse proxy / host]
  P --> A[Express app]
  A -->|"SQL, limited user (boundary 2)"| D[(MySQL: users, items, claims, notifications, reports, admin_actions, security_events, sessions)]
  A -->|"files (boundary 3)"| U[(uploads folder)]
  A -->|"first 5 hash characters (boundary 4)"| H[Breached-password API]
  Admin[Admin browser] --> P
```

1. **Browser to server.** Everything from the browser is untrusted: forms, cookies, headers, file uploads. HTTPS is needed here; the app can run behind a proxy (`TRUST_PROXY`, `SECURE_COOKIES`).
2. **App to database.** The app uses a limited MySQL user (no DROP, ALTER, GRANT). Only `db:setup` uses the admin account.
3. **App to disk.** Photos are written under server-generated names and are served only by routes that check who may see them.
4. **App to the breach list.** Only the first 5 characters of a SHA-1 hash leave the server; the password never does.

## Threats and protections

### Spoofing (pretending to be someone)

| Threat | Protection |
|---|---|
| Guessing or replaying passwords | bcrypt (cost 12), 10 character minimum, common and breached passwords refused, a lock for 15 minutes after 5 wrong tries on one account, and a limit per address. |
| Finding which emails have accounts | The login error is the same for an unknown email, a wrong password and a locked account, and the unknown email still pays the bcrypt time. *Accepted:* registration says "That email is already registered." until email verification exists. |
| A stolen password | Optional two-factor login for students, required for admins. Codes work once. Ten one-time recovery codes are stored hashed. |
| Stealing or fixing a session | `httpOnly`, `sameSite=lax`, `Secure` over HTTPS. The session id is renewed at login, password change and two-factor changes. Idle timeout 30 minutes, hard limit 8 hours. A password change ends every other session. |
| Registering with someone else's address | *Not covered yet:* the `@gju.edu.jo` rule checks text only. Email verification is the planned fix. |

### Tampering (changing what is not yours)

| Threat | Protection |
|---|---|
| Editing or deciding on another user's item or claim | Ownership is checked in the controller for every edit, claim decision and status change. Tests cover each case. |
| A forged request from another site (CSRF) | A token on every POST form, checked per route; `sameSite=lax`; a CSP `form-action 'self'`. |
| SQL injection | Parameterized queries only; sort and filter columns come from whitelists; input goes through Zod schemas first. |
| A student reaching admin actions | `requireAdmin` on the whole `/admin` router and `authorize(permission)` checks; a test lists every admin route and expects 302 for visitors and 403 for students. |
| A bad file upload | Type checked from the first bytes, 2 MB limit, memory only until the request is valid, re-encoded with `sharp`, server-generated names. |

### Repudiation (denying an action)

| Threat | Protection |
|---|---|
| An admin denies hiding or deleting something | `admin_actions` is written in the same transaction as the change. |
| Unknown account takeover attempts | `security_events` records logins, failures, lockouts, two-factor and password changes and admin account actions, with the address. Admins read it under `/admin/security`. Passwords and codes are never written. |

### Information disclosure

| Threat | Protection |
|---|---|
| Reading claim proof or a private photo | Served only to the claimant, the finder and admins. A hidden item is a 404. |
| Contact details leaking | Selected from the database only for an approved claim. Item pages show a name, never an email. |
| Cross-site scripting stealing sessions or data | EJS escapes everything; a CSP allows only our own scripts and styles, with no inline code; `httpOnly` cookie. |
| Photo metadata (GPS) | Removed by re-encoding. |
| Errors that reveal internals | One error handler renders plain pages and never shows a stack trace; the details go to the server log only. |
| Secrets in the repository | `.env` is ignored; gitleaks runs in CI and on every push (secret scanning with push protection is on). 2FA secrets are encrypted in the database. |
| Clickjacking and sniffing | `X-Frame-Options: DENY`, `frame-ancestors 'none'`, `nosniff`, `Referrer-Policy`, a locked-down `Permissions-Policy`. |

### Denial of service

| Threat | Protection |
|---|---|
| Brute force and floods on one route | Rate limits per route (login, register, two-factor, password, claims, reports, uploads, search) and a general site limit, per user or per address. |
| Large uploads or bodies | 2 MB photo limit; form bodies are limited to Express's default of 100 KB. |
| Locking someone else out on purpose | *Accepted trade-off:* five wrong passwords lock the account for 15 minutes. It is short and not permanent, and the per-address limit slows the attacker. Admins see it in the log. |
| Volume floods from many addresses | *Not covered:* needs a CDN or proxy in front. |

### Elevation of privilege

| Threat | Protection |
|---|---|
| Registering as an admin | Registration always creates a student; the admin comes from `db:setup`. |
| A stolen admin password | Two-factor is required: until it is on, an admin can reach only the setup page and log out. An admin cannot turn it off. |
| A disabled user keeps working | `loadUser` checks `is_active` on every request and ends the session. |
| The app being used to damage the database | The app's MySQL user cannot drop, alter or grant. |
| Vulnerable packages | `npm audit` and CodeQL in CI, Dependabot updates, a lockfile, pinned base image. |

## Residual risks (known and accepted)

- No email verification, so an address can be registered by someone who does not own it.
- Registration shows whether an email is taken.
- The 2FA secret key is derived from `SESSION_SECRET`: changing the session secret makes saved two-factor secrets unreadable. Keep it stable, and back it up with the database.
- No protection against a large distributed flood.
- The app does not run HTTPS itself; it needs a proxy or host that does.
- Dependabot reports moderate issues in test and development tools (Jest, nodemon). They are not installed in production or in the Docker image.

# Security policy

FindIt is a university course project, but it handles student accounts, so security reports are welcome.

## Reporting a vulnerability

Please **do not open a public issue** for a security problem.

Use GitHub's private reporting instead: open the repository's **Security** tab and choose **Report a vulnerability**. Include what you found, how to reproduce it, and what an attacker could do with it.

You can expect a first answer within a week. Please give a reasonable time to fix the problem before you share it with anyone.

## What is in scope

The code in this repository: login and sessions, two-factor login, access control, file uploads, the admin area, and the Docker setup.

Not in scope: attacks that need physical access to a computer, social engineering, denial of service by sending huge amounts of traffic, and problems in a deployment someone else made from this code (for example a missing HTTPS proxy).

## Supported versions

Only the latest commit on `master` is supported.

## Where to read more

- [`docs/security-audit.md`](docs/security-audit.md): what is checked and how
- [`docs/threat-model.md`](docs/threat-model.md): assets, attackers and the protections for each threat

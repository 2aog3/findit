const crypto = require('crypto');
const { settings } = require('../config/security');

const API = 'https://api.pwnedpasswords.com/range/';
const TIMEOUT_MS = 3000;

// Asks Have I Been Pwned whether a password appears in a known breach. k-anonymity: only the first
// 5 characters of the SHA-1 hash leave the server; the answer is a list of hash endings, and the
// comparison happens here. Returns how many times it was seen, or null when the check could not be
// made. A down API must not stop anyone from registering, so the caller treats null as "fine"
// (fail open); the failure is logged.
async function timesPwned(password) {
  if (!settings.checkBreachedPasswords) return 0;

  const hash = crypto.createHash('sha1').update(password).digest('hex').toUpperCase();
  const prefix = hash.slice(0, 5);
  const suffix = hash.slice(5);
  try {
    const response = await fetch(API + prefix, {
      // padding hides how many hashes share the prefix; the User-Agent is generic on purpose
      headers: { 'Add-Padding': 'true', 'User-Agent': 'findit-password-check' },
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    for (const line of (await response.text()).split('\n')) {
      const [candidate, count] = line.trim().split(':');
      if (candidate === suffix) return Number(count) || 0;
    }
    return 0;
  } catch (error) {
    console.error(`Breached-password check skipped: ${error.message}`);
    return null;
  }
}

const BREACHED_MESSAGE = 'That password has appeared in a known data breach. Choose a different one.';

// '' when fine (or when the check could not run), otherwise the message to show.
async function breachedPasswordError(password) {
  return (await timesPwned(password)) > 0 ? BREACHED_MESSAGE : '';
}

module.exports = { timesPwned, breachedPasswordError, BREACHED_MESSAGE };

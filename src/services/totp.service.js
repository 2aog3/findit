const crypto = require('crypto');
const bcrypt = require('bcrypt');
const OTPAuth = require('otpauth');
const QRCode = require('qrcode');
const env = require('../config/env');

const ISSUER = 'FindIt';
const RECOVERY_CODE_COUNT = 10;
const RECOVERY_COST = 10;

// encrypted so a database copy can't make codes. The key comes from SESSION_SECRET,
// so changing it means everyone sets up 2FA again.
const key = () => crypto.createHash('sha256').update(`totp-secret-key:${env.sessionSecret}`).digest();

function encryptSecret(base32) {
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', key(), iv);
  const data = Buffer.concat([cipher.update(base32, 'utf8'), cipher.final()]);
  return [iv, cipher.getAuthTag(), data].map((part) => part.toString('base64')).join('.');
}

function decryptSecret(stored) {
  const [iv, tag, data] = stored.split('.').map((part) => Buffer.from(part, 'base64'));
  const decipher = crypto.createDecipheriv('aes-256-gcm', key(), iv);
  decipher.setAuthTag(tag);
  return Buffer.concat([decipher.update(data), decipher.final()]).toString('utf8');
}

const totpFor = (base32, email) => new OTPAuth.TOTP({
  issuer: ISSUER, label: email, algorithm: 'SHA1', digits: 6, period: 30, secret: OTPAuth.Secret.fromBase32(base32),
});

async function newSetup(email) {
  const base32 = new OTPAuth.Secret({ size: 20 }).base32;
  const uri = totpFor(base32, email).toString();
  return { secret: base32, qr: await QRCode.toDataURL(uri, { margin: 1, width: 220 }) };
}

async function newSetupFrom(base32, email) {
  return QRCode.toDataURL(totpFor(base32, email).toString(), { margin: 1, width: 220 });
}

// each code works once, so an overheard one can't be replayed
function checkCode(base32, code, lastCounter = null, now = Date.now()) {
  if (!/^\d{6}$/.test(code)) return null;
  const totp = totpFor(base32, 'check');
  const delta = totp.validate({ token: code, timestamp: now, window: 1, afterCounter: lastCounter === null ? undefined : Number(lastCounter) });
  return delta === null ? null : totp.counter({ timestamp: now }) + delta;
}

const normalizeCode = (value) => String(value || '').replace(/[\s-]/g, '');

// about 50 bits each; only the hashes are stored
function newRecoveryCodes() {
  const alphabet = 'abcdefghjkmnpqrstuvwxyz23456789';
  return Array.from({ length: RECOVERY_CODE_COUNT }, () => {
    const raw = Array.from(crypto.randomBytes(10), (byte) => alphabet[byte % alphabet.length]).join('');
    return `${raw.slice(0, 4)}-${raw.slice(4, 8)}-${raw.slice(8)}`;
  });
}

const hashRecoveryCode = (code) => bcrypt.hash(normalizeCode(code).toLowerCase(), RECOVERY_COST);
const recoveryCodeMatches = (code, hash) => bcrypt.compare(normalizeCode(code).toLowerCase(), hash);

module.exports = {
  encryptSecret, decryptSecret, newSetup, newSetupFrom, checkCode, newRecoveryCodes, hashRecoveryCode, recoveryCodeMatches, normalizeCode, RECOVERY_CODE_COUNT,
};

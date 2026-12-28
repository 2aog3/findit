const helmet = require('helmet');
const env = require('../config/env');

// only our own files (no CDN or inline code); data: is for the date picker's icons
const directives = {
  defaultSrc: ["'self'"],
  scriptSrc: ["'self'"],
  styleSrc: ["'self'"],
  imgSrc: ["'self'", 'data:'],
  fontSrc: ["'self'"],
  connectSrc: ["'self'"],
  formAction: ["'self'"],
  baseUri: ["'self'"],
  objectSrc: ["'none'"],
  frameAncestors: ["'none'"],
};
if (env.secureCookies) directives.upgradeInsecureRequests = [];

// unused browser features, switched off
const PERMISSIONS_POLICY = ['camera', 'microphone', 'geolocation', 'payment', 'usb', 'bluetooth', 'accelerometer', 'gyroscope', 'magnetometer']
  .map((feature) => `${feature}=()`).join(', ');

const baseHeaders = helmet({
  contentSecurityPolicy: { useDefaults: false, directives },
  // clickjacking; X-Frame-Options covers old browsers
  frameguard: { action: 'deny' },
  referrerPolicy: { policy: 'strict-origin-when-cross-origin' },
  // only over HTTPS: a wrong HSTS is hard to undo
  strictTransportSecurity: env.secureCookies ? { maxAge: 15552000, includeSubDomains: true } : false,
  crossOriginResourcePolicy: { policy: 'same-origin' },
  crossOriginEmbedderPolicy: { policy: 'require-corp' },
});

module.exports = (req, res, next) => {
  res.setHeader('Permissions-Policy', PERMISSIONS_POLICY);
  baseHeaders(req, res, next);
};

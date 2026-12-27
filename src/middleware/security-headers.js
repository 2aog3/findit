const helmet = require('helmet');
const env = require('../config/env');

// Pages load only our own scripts, styles, fonts and images (no CDN, no inline code or style=""),
// so everything is 'self'. data: images are for the date picker's icons.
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
// upgrades http:// subresources; only safe behind HTTPS
if (env.secureCookies) directives.upgradeInsecureRequests = [];

module.exports = helmet({
  contentSecurityPolicy: { useDefaults: false, directives },
  // no framing (clickjacking); the CSP frame-ancestors says the same, X-Frame-Options is for old browsers
  frameguard: { action: 'deny' },
  referrerPolicy: { policy: 'strict-origin-when-cross-origin' },
  // HSTS in production only: over http://localhost it is ignored, and a wrong one is hard to undo
  strictTransportSecurity: env.secureCookies ? { maxAge: 15552000, includeSubDomains: true } : false,
  // photos are fetched only by our own pages
  crossOriginResourcePolicy: { policy: 'same-origin' },
});

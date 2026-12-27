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

// The site uses none of these browser features, so they are switched off for it and for anything it loads.
const PERMISSIONS_POLICY = ['camera', 'microphone', 'geolocation', 'payment', 'usb', 'bluetooth', 'accelerometer', 'gyroscope', 'magnetometer']
  .map((feature) => `${feature}=()`).join(', ');

const baseHeaders = helmet({
  contentSecurityPolicy: { useDefaults: false, directives },
  // no framing (clickjacking); the CSP frame-ancestors says the same, X-Frame-Options is for old browsers
  frameguard: { action: 'deny' },
  referrerPolicy: { policy: 'strict-origin-when-cross-origin' },
  // HSTS in production only: over http://localhost it is ignored, and a wrong one is hard to undo
  strictTransportSecurity: env.secureCookies ? { maxAge: 15552000, includeSubDomains: true } : false,
  // photos are fetched only by our own pages
  crossOriginResourcePolicy: { policy: 'same-origin' },
  // the page may only embed resources that allow it; ours are all same-origin
  crossOriginEmbedderPolicy: { policy: 'require-corp' },
});

module.exports = (req, res, next) => {
  res.setHeader('Permissions-Policy', PERMISSIONS_POLICY);
  baseHeaders(req, res, next);
};

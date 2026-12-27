const helmet = require('helmet');
const env = require('../config/env');

// The pages load only their own scripts, styles, fonts and images (no CDN, no inline code,
// no style="" attributes), so every source is 'self'. A photo is served by our own route.
// `data:` images are allowed for the small inline icons of the date picker.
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
// Turns http:// subresource links into https://. Only useful (and only safe) behind HTTPS.
if (env.isProduction) directives.upgradeInsecureRequests = [];

module.exports = helmet({
  contentSecurityPolicy: { useDefaults: false, directives },
  // Nobody may show this site inside a frame (clickjacking). The CSP above says the same
  // with frame-ancestors; X-Frame-Options is for older browsers.
  frameguard: { action: 'deny' },
  referrerPolicy: { policy: 'strict-origin-when-cross-origin' },
  // X-Content-Type-Options: nosniff is on by default.
  // HSTS tells browsers to use HTTPS only. Sent in production only: over plain http://
  // localhost it would be ignored, and a wrong one is hard to undo.
  strictTransportSecurity: env.isProduction ? { maxAge: 15552000, includeSubDomains: true } : false,
  // Helmet's default of "same-origin" would also block nothing we use, but photos are only
  // ever fetched by our own pages, so be explicit.
  crossOriginResourcePolicy: { policy: 'same-origin' },
});

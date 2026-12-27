const { promisify } = require('util');

// Starts a logged-in session. A new session id each time (session fixation: an id planted before
// login is useless), and the same call is used when something changes who the session may be
// (password change, two-factor on or off), so an old id never survives a change of privilege.
async function startSession(req, user, sessionVersion = user.session_version) {
  const keep = req.session.flash;
  await promisify(req.session.regenerate.bind(req.session))();
  req.session.userId = user.id;
  req.session.sessionVersion = sessionVersion;
  req.session.startedAt = Date.now();
  if (keep) req.session.flash = keep;
}

const saveSession = (req) => promisify(req.session.save.bind(req.session))();

module.exports = { startSession, saveSession };

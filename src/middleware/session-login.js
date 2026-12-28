const { promisify } = require('util');

// new session id on every change of privilege (login, password, 2FA), so a planted or old id is useless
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

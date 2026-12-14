// A message that survives one redirect.
// Set with req.flash({ success, errors, old }); views read it as "flash".
function flash(req, res, next) {
  req.flash = (data) => {
    req.session.flash = data;
  };

  // Only a page view shows the message, so only a GET uses it up.
  if (req.method === 'GET' && req.session.flash) {
    res.locals.flash = req.session.flash;
    delete req.session.flash;
  }
  next();
}

module.exports = flash;

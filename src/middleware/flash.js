// A message that survives one redirect: req.flash({ success, errors, old }), read in views as "flash".
function flash(req, res, next) {
  req.flash = (data) => {
    req.session.flash = data;
  };

  // only a GET shows it, so only a GET uses it up
  if (req.method === 'GET' && req.session.flash) {
    res.locals.flash = req.session.flash;
    delete req.session.flash;
  }
  next();
}

module.exports = flash;

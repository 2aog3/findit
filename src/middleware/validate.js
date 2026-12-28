const notFoundError = () => Object.assign(new Error('Not found'), { status: 404 });

// bad param is a 404, bad filter falls back via .catch(). Clean values go on req.valid because
// req.query is read-only in Express 5.
function validate({ params, query } = {}) {
  return (req, res, next) => {
    req.valid = {};
    if (params) {
      const result = params.safeParse(req.params);
      if (!result.success) return next(notFoundError());
      req.valid.params = result.data;
    }
    if (query) {
      const result = query.safeParse(req.query);
      if (!result.success) return next(notFoundError());
      req.valid.query = result.data;
    }
    return next();
  };
}

module.exports = { validate, notFoundError };

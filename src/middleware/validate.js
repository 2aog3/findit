const notFoundError = () => Object.assign(new Error('Not found'), { status: 404 });

// Checks params and query with Zod before the controller. A bad param is a 404; query schemas use
// .catch(), so a bad filter falls back to its default. Clean values go on req.valid (req.query is read-only in Express 5).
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

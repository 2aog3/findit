const notFoundError = () => Object.assign(new Error('Not found'), { status: 404 });

// Checks the address with Zod schemas, before the controller runs.
//   params: a bad value means the page does not exist, so it is a 404.
//   query:  schemas use .catch(), so a bad filter is replaced by its default, never refused.
// Express 5 makes req.query read-only, so the clean values go on req.valid instead.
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

const { requireLogin, authorize } = require('../../src/middleware/auth');
const requireAdmin = authorize('admin:access');

function run(middleware, user) {
  const req = { user, flash: jest.fn() };
  const res = { redirect: jest.fn() };
  const next = jest.fn();
  middleware(req, res, next);
  return { res, next };
}

describe('requireLogin', () => {
  test('sends a visitor to the login page', () => {
    const { res, next } = run(requireLogin);

    expect(res.redirect).toHaveBeenCalledWith('/login');
    expect(next).not.toHaveBeenCalled();
  });

  test('lets a user through', () => {
    expect(run(requireLogin, { role: 'student' }).next).toHaveBeenCalledWith();
  });
});

describe('requireAdmin', () => {
  test('sends a visitor to the login page', () => {
    expect(run(requireAdmin).res.redirect).toHaveBeenCalledWith('/login');
  });

  test('gives a student a 403', () => {
    const { next } = run(requireAdmin, { role: 'student' });

    expect(next).toHaveBeenCalledWith(expect.objectContaining({ status: 403 }));
  });

  test('lets an admin through', () => {
    expect(run(requireAdmin, { role: 'admin' }).next).toHaveBeenCalledWith();
  });
});

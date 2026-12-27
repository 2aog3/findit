const { can, PERMISSIONS } = require('../../src/config/permissions');
const { authorize } = require('../../src/middleware/auth');

const student = { role: 'student' };
const admin = { role: 'admin' };

describe('can', () => {
  test('a visitor can do nothing', () => {
    Object.values(PERMISSIONS).flat().forEach((permission) => expect(can(undefined, permission)).toBe(false));
  });

  test('a student has the member permissions but nothing of the admin area', () => {
    expect(can(student, 'item:create')).toBe(true);
    expect(can(student, 'claim:decide')).toBe(true);
    ['admin:access', 'item:see-hidden', 'item:return-any', 'claim:view-any-proof'].forEach((permission) => {
      expect(can(student, permission)).toBe(false);
    });
  });

  test('an admin has every permission a student has, and more', () => {
    PERMISSIONS.student.forEach((permission) => expect(can(admin, permission)).toBe(true));
    expect(can(admin, 'admin:access')).toBe(true);
  });

  test('an unknown role, or a made-up permission, is refused', () => {
    expect(can({ role: 'teacher' }, 'item:browse')).toBe(false);
    expect(can({ role: '__proto__' }, 'item:browse')).toBe(false);
    expect(can(admin, 'item:destroy-everything')).toBe(false);
  });
});

describe('authorize', () => {
  const run = (permission, user) => {
    const req = { user, flash: jest.fn() };
    const res = { redirect: jest.fn() };
    const next = jest.fn();
    authorize(permission)(req, res, next);
    return { res, next };
  };

  test('sends a visitor to the login page', () => {
    expect(run('item:browse').res.redirect).toHaveBeenCalledWith('/login');
  });

  test('gives a user without the permission a 403', () => {
    expect(run('admin:access', student).next).toHaveBeenCalledWith(expect.objectContaining({ status: 403 }));
  });

  test('lets a user with the permission through', () => {
    expect(run('admin:access', admin).next).toHaveBeenCalledWith();
  });
});

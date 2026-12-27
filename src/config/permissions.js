// Who may do what. Routes ask for a permission, not a role, so this file shows what each account can do.
// Whether a student may act on THIS item (is it theirs, is it open) is checked in middleware/item.js.

const MEMBER = [
  'item:browse', // search, view, my items
  'item:create',
  'item:edit', // own items, while open
  'claim:create',
  'claim:decide', // on items they found
  'report:create', // flag as suspicious
  'notification:read',
  'profile:edit',
];

const PERMISSIONS = {
  student: MEMBER,
  admin: [
    ...MEMBER,
    'admin:access', // all of /admin
    'item:see-hidden',
    'item:return-any',
    'claim:view-any-proof',
  ],
};

// user is req.user, or undefined for a visitor; an unknown role gets nothing
function can(user, permission) {
  if (!user) return false;
  return Object.hasOwn(PERMISSIONS, user.role) && PERMISSIONS[user.role].includes(permission);
}

module.exports = { PERMISSIONS, can };

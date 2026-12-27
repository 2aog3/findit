// Who may do what. Routes ask for a permission, never for a role name, so this file is the
// one place to read to see what each kind of account can do.
//
// A permission says WHAT kind of action it is. Whether a student may do it to THIS item
// (is it theirs? is it still open?) is a separate check in middleware/item.js.

// What every logged-in account can do.
const MEMBER = [
  'item:browse', // search, view, "my items"
  'item:create',
  'item:edit', // change or delete: only their own, and only while open
  'claim:create',
  'claim:decide', // approve or reject: only on items they found
  'report:create', // flag an item as suspicious
  'notification:read',
  'profile:edit',
];

const PERMISSIONS = {
  student: MEMBER,
  admin: [
    ...MEMBER,
    'admin:access', // everything under /admin
    'item:see-hidden',
    'item:return-any', // mark any claimed item as returned
    'claim:view-any-proof',
  ],
};

// `user` is req.user, or undefined for a visitor. An unknown role gets nothing.
function can(user, permission) {
  if (!user) return false;
  return Object.hasOwn(PERMISSIONS, user.role) && PERMISSIONS[user.role].includes(permission);
}

module.exports = { PERMISSIONS, can };

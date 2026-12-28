// routes ask for a permission, not a role; whether it's *their* item is checked in middleware/item.js

const MEMBER = [
  'item:browse',
  'item:create',
  'item:edit',
  'claim:create',
  'claim:decide',
  'report:create',
  'notification:read',
  'profile:edit',
];

const PERMISSIONS = {
  student: MEMBER,
  admin: [
    ...MEMBER,
    'admin:access',
    'item:see-hidden',
    'item:return-any',
    'claim:view-any-proof',
  ],
};

function can(user, permission) {
  if (!user) return false;
  return Object.hasOwn(PERMISSIONS, user.role) && PERMISSIONS[user.role].includes(permission);
}

module.exports = { PERMISSIONS, can };

// Removing a whole account (database/delete-user.js). Most rows go with the user through foreign keys; the
// functions here handle what would be left behind. `db` is the transaction's connection.
const { fullNameSql } = require('./name-sql');

async function findByEmail(email, db) {
  const [rows] = await db.execute(
    `SELECT id, role, email, ${fullNameSql('users')} AS name FROM users WHERE email = ? FOR UPDATE`,
    [email],
  );
  return rows[0] || null;
}

// every file that belongs to this account: item photos, their claim proofs, and this user's own proofs
async function findFiles(userId, db) {
  const [rows] = await db.execute(
    `SELECT photo_path AS file FROM items WHERE user_id = ? AND photo_path IS NOT NULL
     UNION ALL
     SELECT claims.proof_photo_path FROM claims JOIN items ON items.id = claims.item_id
     WHERE (items.user_id = ? OR claims.claimant_id = ?) AND claims.proof_photo_path IS NOT NULL`,
    [userId, userId, userId],
  );
  return rows.map((row) => row.file);
}

async function counts(userId, db) {
  const [[row]] = await db.execute(
    `SELECT (SELECT COUNT(*) FROM items WHERE user_id = ?) AS items,
            (SELECT COUNT(*) FROM claims WHERE claimant_id = ?) AS claims,
            (SELECT COUNT(*) FROM reports WHERE reporter_id = ?) AS reports,
            (SELECT COUNT(*) FROM notifications WHERE user_id = ?) AS notifications`,
    [userId, userId, userId, userId],
  );
  return row;
}

async function remove(user, db) {
  // other people's items this account had an approved claim on are open again
  await db.execute(
    `UPDATE items SET status = 'open' WHERE status = 'claimed' AND user_id <> ? AND id IN
     (SELECT item_id FROM claims WHERE claimant_id = ? AND status = 'approved')`,
    [user.id, user.id],
  );
  // other people's notifications that name this person or their items
  await db.execute(
    `UPDATE notifications SET message = 'A deleted account claimed your found item.'
     WHERE type = 'new_claim' AND LEFT(message, CHAR_LENGTH(?)) = ?
       AND item_id IN (SELECT item_id FROM claims WHERE claimant_id = ?)`,
    [`${user.name} claimed`, `${user.name} claimed`, user.id],
  );
  await db.execute('DELETE FROM notifications WHERE item_id IN (SELECT id FROM items WHERE user_id = ?)', [user.id]);
  // the admin log keeps what was done, without the name or email
  await db.execute(
    `UPDATE admin_actions SET summary = CONCAT('Action on a deleted account (', action, ')')
     WHERE target_type = 'user' AND target_id = ?`,
    [user.id],
  );
  await db.execute(
    `UPDATE admin_actions SET summary = CONCAT('Action on an item of a deleted account (', action, ')')
     WHERE (target_type = 'item' AND target_id IN (SELECT id FROM items WHERE user_id = ?))
        OR (action = 'delete_item' AND LOCATE(?, summary) > 0)`,
    [user.id, ` by ${user.name}`],
  );
  // holds IP addresses, so it goes rather than just losing its link to the account
  await db.execute('DELETE FROM security_events WHERE user_id = ?', [user.id]);
  await db.execute('DELETE FROM users WHERE id = ?', [user.id]);
}

module.exports = { findByEmail, findFiles, counts, remove };

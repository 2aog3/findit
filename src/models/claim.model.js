const pool = require('../config/db');

// The claimant's email is only selected once the claim is approved, so a page that
// forgets to check cannot leak it.
const CLAIM_WITH_PEOPLE = `claims.id, claims.item_id, claims.claimant_id, claims.proof, claims.status,
  claims.decided_at, claims.created_at, users.name AS claimant_name,
  CASE WHEN claims.status = 'approved' THEN users.email END AS claimant_email`;

// The WHERE clause repeats the claiming rules (found, open, visible, not your own), so an
// item that changed since the page loaded cannot be claimed. Returns false if a rule failed.
// A second claim by the same student throws ER_DUP_ENTRY (the unique key).
async function create(itemId, claimantId, proof) {
  const [result] = await pool.execute(
    `INSERT INTO claims (item_id, claimant_id, proof)
     SELECT id, ?, ? FROM items
     WHERE id = ? AND type = 'found' AND status = 'open' AND is_hidden = FALSE AND user_id <> ?`,
    [claimantId, proof, itemId, claimantId],
  );
  return result.affectedRows === 1;
}

// A claim with the item it is about. Used to check who may decide it.
async function findById(id) {
  const [rows] = await pool.execute(
    `SELECT claims.id, claims.item_id, claims.claimant_id, claims.status,
            items.user_id AS finder_id, items.status AS item_status
     FROM claims JOIN items ON items.id = claims.item_id
     WHERE claims.id = ?`,
    [id],
  );
  return rows[0] || null;
}

// Every claim on an item, with proof. Callers must check that the viewer is the finder or an admin.
async function findByItem(itemId) {
  const [rows] = await pool.execute(
    `SELECT ${CLAIM_WITH_PEOPLE}
     FROM claims JOIN users ON users.id = claims.claimant_id
     WHERE claims.item_id = ? ORDER BY claims.created_at ASC, claims.id ASC`,
    [itemId],
  );
  return rows;
}

// One student's claim on one item, or null.
async function findByClaimant(itemId, claimantId) {
  const [rows] = await pool.execute(
    `SELECT ${CLAIM_WITH_PEOPLE}
     FROM claims JOIN users ON users.id = claims.claimant_id
     WHERE claims.item_id = ? AND claims.claimant_id = ?`,
    [itemId, claimantId],
  );
  return rows[0] || null;
}

// The claims a student made, with the item and, once approved, the finder's email.
async function findAllByClaimant(claimantId) {
  const [rows] = await pool.execute(
    `SELECT claims.id, claims.item_id, claims.status, claims.created_at,
            items.title AS item_title, items.status AS item_status,
            finder.name AS finder_name,
            CASE WHEN claims.status = 'approved' THEN finder.email END AS finder_email
     FROM claims
     JOIN items ON items.id = claims.item_id
     JOIN users AS finder ON finder.id = items.user_id
     WHERE claims.claimant_id = ? AND items.is_hidden = FALSE
     ORDER BY claims.created_at DESC, claims.id DESC`,
    [claimantId],
  );
  return rows;
}

// The finder's email, for the approved claimant of this item only.
async function findFinderEmail(itemId) {
  const [rows] = await pool.execute(
    `SELECT finder.email
     FROM claims
     JOIN items ON items.id = claims.item_id
     JOIN users AS finder ON finder.id = items.user_id
     WHERE claims.item_id = ? AND claims.status = 'approved'`,
    [itemId],
  );
  return rows[0]?.email || null;
}

// Approving is three writes that must happen together: this claim is approved, every
// other pending claim on the item is rejected, and the item becomes claimed. The item
// row is locked first, so two approvals cannot both win. Returns false if the claim is
// no longer pending, the item is no longer open, or the user is not the finder.
async function approve(claimId, finderId) {
  const connection = await pool.getConnection();
  try {
    await connection.beginTransaction();
    const [rows] = await connection.execute(
      `SELECT claims.item_id
       FROM claims JOIN items ON items.id = claims.item_id
       WHERE claims.id = ? AND claims.status = 'pending'
         AND items.user_id = ? AND items.status = 'open'
       FOR UPDATE`,
      [claimId, finderId],
    );
    if (rows.length === 0) {
      await connection.rollback();
      return false;
    }
    const itemId = rows[0].item_id;
    await connection.execute(
      "UPDATE claims SET status = 'approved', decided_at = NOW() WHERE id = ?",
      [claimId],
    );
    await connection.execute(
      `UPDATE claims SET status = 'rejected', decided_at = NOW()
       WHERE item_id = ? AND id <> ? AND status = 'pending'`,
      [itemId, claimId],
    );
    await connection.execute("UPDATE items SET status = 'claimed' WHERE id = ?", [itemId]);
    await connection.commit();
    return true;
  } catch (error) {
    await connection.rollback();
    throw error;
  } finally {
    connection.release();
  }
}

// Rejecting changes one claim only; the item stays open for other claims.
async function reject(claimId, finderId) {
  const [result] = await pool.execute(
    `UPDATE claims JOIN items ON items.id = claims.item_id
     SET claims.status = 'rejected', claims.decided_at = NOW()
     WHERE claims.id = ? AND claims.status = 'pending'
       AND items.user_id = ? AND items.status = 'open'`,
    [claimId, finderId],
  );
  return result.affectedRows === 1;
}

module.exports = {
  create, findById, findByItem, findByClaimant, findAllByClaimant, findFinderEmail, approve, reject,
};

const pool = require('../config/db');
const { fullNameSql } = require('./name-sql');

// The claimant's email and phone are selected only once approved, so a page that forgets to check can't leak them.
// The photo file name is never selected: pages link to /claims/:id/photo, which checks the viewer.
const CLAIM_WITH_PEOPLE = `claims.id, claims.item_id, claims.claimant_id, claims.proof, claims.status,
  claims.decided_at, claims.created_at, ${fullNameSql('users')} AS claimant_name,
  claims.proof_photo_path IS NOT NULL AS has_proof_photo,
  CASE WHEN claims.status = 'approved' THEN users.email END AS claimant_email,
  CASE WHEN claims.status = 'approved' THEN users.phone END AS claimant_phone`;

// The WHERE repeats the claim rules (found, open, visible, not your own), so a stale page cannot claim.
// Returns false if a rule failed; a second claim by the same student throws ER_DUP_ENTRY.
async function create(itemId, claimantId, proof, proofPhotoPath = null) {
  const [result] = await pool.execute(
    `INSERT INTO claims (item_id, claimant_id, proof, proof_photo_path)
     SELECT id, ?, ?, ? FROM items
     WHERE id = ? AND type = 'found' AND status = 'open' AND is_hidden = FALSE AND user_id <> ?`,
    [claimantId, proof, proofPhotoPath, itemId, claimantId],
  );
  return result.affectedRows === 1;
}

// a claim with its item, to check who may decide it
async function findById(id) {
  const [rows] = await pool.execute(
    `SELECT claims.id, claims.item_id, claims.claimant_id, claims.status, claims.proof_photo_path,
            items.user_id AS finder_id, items.status AS item_status, items.is_hidden AS item_is_hidden,
            items.title AS item_title
     FROM claims JOIN items ON items.id = claims.item_id
     WHERE claims.id = ?`,
    [id],
  );
  return rows[0] || null;
}

// every claim on an item, with proof: callers must check the viewer is the finder or an admin
async function findByItem(itemId) {
  const [rows] = await pool.execute(
    `SELECT ${CLAIM_WITH_PEOPLE}
     FROM claims JOIN users ON users.id = claims.claimant_id
     WHERE claims.item_id = ? ORDER BY claims.created_at ASC, claims.id ASC`,
    [itemId],
  );
  return rows;
}

async function findByClaimant(itemId, claimantId) {
  const [rows] = await pool.execute(
    `SELECT ${CLAIM_WITH_PEOPLE}
     FROM claims JOIN users ON users.id = claims.claimant_id
     WHERE claims.item_id = ? AND claims.claimant_id = ?`,
    [itemId, claimantId],
  );
  return rows[0] || null;
}

// a student's claims, with the item and (once approved) the finder's email
async function findAllByClaimant(claimantId) {
  const [rows] = await pool.execute(
    `SELECT claims.id, claims.item_id, claims.status, claims.created_at,
            items.title AS item_title, items.status AS item_status,
            ${fullNameSql('finder')} AS finder_name,
            CASE WHEN claims.status = 'approved' THEN finder.email END AS finder_email,
            CASE WHEN claims.status = 'approved' THEN finder.phone END AS finder_phone
     FROM claims
     JOIN items ON items.id = claims.item_id
     JOIN users AS finder ON finder.id = items.user_id
     WHERE claims.claimant_id = ? AND items.is_hidden = FALSE
     ORDER BY claims.created_at DESC, claims.id DESC`,
    [claimantId],
  );
  return rows;
}

// the finder's email and phone, for the approved claimant only
async function findFinderContact(itemId) {
  const [rows] = await pool.execute(
    `SELECT finder.email, finder.phone
     FROM claims
     JOIN items ON items.id = claims.item_id
     JOIN users AS finder ON finder.id = items.user_id
     WHERE claims.item_id = ? AND claims.status = 'approved'`,
    [itemId],
  );
  return rows[0] || null;
}

// proof photo files of an item's claims; read before deleting the item, which deletes the claims
async function findPhotoPathsByItem(itemId) {
  const [rows] = await pool.execute(
    'SELECT proof_photo_path FROM claims WHERE item_id = ? AND proof_photo_path IS NOT NULL',
    [itemId],
  );
  return rows.map((row) => row.proof_photo_path);
}

// every proof photo in use, for the orphan file list
async function findAllPhotoPaths() {
  const [rows] = await pool.query('SELECT proof_photo_path FROM claims WHERE proof_photo_path IS NOT NULL');
  return rows.map((row) => row.proof_photo_path);
}

// Approving is three writes in one transaction: approve this claim, reject the other pending ones, mark the item
// claimed. The item row is locked first so two approvals cannot both win. Returns false if the claim is no longer
// pending, the item not open or hidden by an admin, or the user not the finder; else who was approved and who was
// rejected (to notify). Approval shares contact details, so a hidden (perhaps fake) item must never get one.
async function approve(claimId, finderId) {
  const connection = await pool.getConnection();
  try {
    await connection.beginTransaction();
    const [rows] = await connection.execute(
      `SELECT claims.item_id, claims.claimant_id
       FROM claims JOIN items ON items.id = claims.item_id
       WHERE claims.id = ? AND claims.status = 'pending'
         AND items.user_id = ? AND items.status = 'open' AND items.is_hidden = FALSE
       FOR UPDATE`,
      [claimId, finderId],
    );
    if (rows.length === 0) {
      await connection.rollback();
      return false;
    }
    const { item_id: itemId, claimant_id: claimantId } = rows[0];
    const [others] = await connection.execute(
      "SELECT claimant_id FROM claims WHERE item_id = ? AND id <> ? AND status = 'pending'",
      [itemId, claimId],
    );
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
    return { itemId, claimantId, rejectedClaimantIds: others.map((row) => row.claimant_id) };
  } catch (error) {
    await connection.rollback();
    throw error;
  } finally {
    connection.release();
  }
}

// rejecting changes one claim; the item stays open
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

// An admin moved the item back to open, so the claim that made it "claimed" no longer holds. It is rejected,
// not deleted (keeps history), so a second claim cannot be approved next to it. `db` is the pool or a transaction.
async function rejectApprovedForItem(itemId, db = pool) {
  const [result] = await db.execute(
    "UPDATE claims SET status = 'rejected', decided_at = NOW() WHERE item_id = ? AND status = 'approved'",
    [itemId],
  );
  return result.affectedRows;
}

module.exports = {
  create, findById, findByItem, findByClaimant, findAllByClaimant, findFinderContact,
  findPhotoPathsByItem, findAllPhotoPaths, approve, reject, rejectApprovedForItem,
};

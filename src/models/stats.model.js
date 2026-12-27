const pool = require('../config/db');

// The numbers on the admin dashboard. SUM() of no rows is NULL and comes back from mysql2 as a
// string, so every figure goes through count().
const count = (value) => Number(value || 0);

async function dashboardCounts() {
  const [[users]] = await pool.query(
    `SELECT COUNT(*) AS total, SUM(is_active = FALSE) AS disabled FROM users`,
  );
  const [[items]] = await pool.query(
    `SELECT COUNT(*) AS total,
            SUM(type = 'lost') AS lost, SUM(type = 'found') AS found,
            SUM(status = 'open') AS open, SUM(status = 'claimed') AS claimed,
            SUM(status = 'returned') AS returned, SUM(is_hidden = TRUE) AS hidden,
            -- from the first day of this month, in the database's own clock
            SUM(returned_at >= DATE_FORMAT(NOW(), '%Y-%m-01')) AS returned_this_month
     FROM items`,
  );
  const [[claims]] = await pool.query("SELECT COUNT(*) AS pending FROM claims WHERE status = 'pending'");
  const [[reports]] = await pool.query("SELECT COUNT(*) AS pending FROM reports WHERE status = 'pending'");

  return {
    users: { total: count(users.total), disabled: count(users.disabled) },
    items: {
      total: count(items.total),
      lost: count(items.lost),
      found: count(items.found),
      open: count(items.open),
      claimed: count(items.claimed),
      returned: count(items.returned),
      hidden: count(items.hidden),
      returnedThisMonth: count(items.returned_this_month),
    },
    pendingClaims: count(claims.pending),
    pendingReports: count(reports.pending),
  };
}

module.exports = { dashboardCounts };

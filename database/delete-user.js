// Deletes one student account on request (see the Privacy page):
//   npm run delete-user -- name@gju.edu.jo          shows what would be removed
//   npm run delete-user -- name@gju.edu.jo --yes    removes it, for good
const pool = require('../src/config/db');
const { deleteAccount } = require('../src/services/account.service');

async function main() {
  const email = process.argv.slice(2).find((value) => !value.startsWith('--'));
  if (!email) throw new Error('Give the email: npm run delete-user -- name@gju.edu.jo');
  const confirm = process.argv.includes('--yes');

  const result = await deleteAccount(email, { confirm });
  console.log(result.message);
  if (!result.ok) process.exitCode = 1;
  if (result.counts) {
    const { items, claims, reports, notifications } = result.counts;
    console.log(`Items: ${items}, claims: ${claims}, flags: ${reports}, notifications: ${notifications}, photos: ${result.files}`);
    if (!confirm) console.log('Run again with --yes to delete. This cannot be undone.');
  }
}

main()
  .catch((error) => { console.error(error.message); process.exitCode = 1; })
  .finally(() => pool.end());

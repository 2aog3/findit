// `table` is our own alias, never user input. Accounts from before the name split have no last name.
function fullNameSql(table) {
  return `TRIM(CONCAT(${table}.first_name, ' ', ${table}.last_name))`;
}

module.exports = { fullNameSql };

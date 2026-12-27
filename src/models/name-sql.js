// "First Last" as one SQL expression. `table` is an alias from our own queries, never user input.
// An account made before the name split (no last name) shows the first name alone.
function fullNameSql(table) {
  return `TRIM(CONCAT(${table}.first_name, ' ', ${table}.last_name))`;
}

module.exports = { fullNameSql };

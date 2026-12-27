// "First Last" as one SQL expression, for the places that show a person's full name. `table`
// is the table alias written in our own queries, never user input. A user without a last
// name (an account made before the name was split) is shown by the first name alone.
function fullNameSql(table) {
  return `TRIM(CONCAT(${table}.first_name, ' ', ${table}.last_name))`;
}

module.exports = { fullNameSql };

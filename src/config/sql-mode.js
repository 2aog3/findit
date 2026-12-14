// XAMPP's MariaDB is not strict by default: it would silently cut long values
// and store invalid ENUMs as ''. Strict mode turns those into errors.
module.exports =
  "SET SESSION sql_mode = 'STRICT_ALL_TABLES,NO_ZERO_IN_DATE,NO_ZERO_DATE,NO_ENGINE_SUBSTITUTION'";

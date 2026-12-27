// XAMPP's MariaDB is not strict: it silently cuts long values and stores bad ENUMs as ''. Strict mode makes those errors.
module.exports =
  "SET SESSION sql_mode = 'STRICT_ALL_TABLES,NO_ZERO_IN_DATE,NO_ZERO_DATE,NO_ENGINE_SUBSTITUTION'";

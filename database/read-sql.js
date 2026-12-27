const fs = require('fs');
const path = require('path');

// reads a .sql file here without its comment lines (the server rejects a query of only comments)
function readSql(file) {
  return fs.readFileSync(path.join(__dirname, file), 'utf8').replace(/^\s*--.*$/gm, '').trim();
}

module.exports = readSql;

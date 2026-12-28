const fs = require('fs');
const path = require('path');

// drop comment lines: the server rejects a query that is only comments
function readSql(file) {
  return fs.readFileSync(path.join(__dirname, file), 'utf8').replace(/^\s*--.*$/gm, '').trim();
}

module.exports = readSql;

const fs = require('fs');
const path = require('path');

// Reads a .sql file in this folder, without its comment lines: the server
// rejects a query made of comments only.
function readSql(file) {
  return fs.readFileSync(path.join(__dirname, file), 'utf8').replace(/^\s*--.*$/gm, '').trim();
}

module.exports = readSql;

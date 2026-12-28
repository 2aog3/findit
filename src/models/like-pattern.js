// escape % and _ so what the user typed isn't treated as a wildcard
function likePattern(value) {
  return `%${value.replace(/[\\%_]/g, '\\$&')}%`;
}

module.exports = { likePattern };

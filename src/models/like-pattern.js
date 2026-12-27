// In a LIKE pattern % and _ are wildcards, so the ones a user typed must be escaped.
function likePattern(value) {
  return `%${value.replace(/[\\%_]/g, '\\$&')}%`;
}

module.exports = { likePattern };

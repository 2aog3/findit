// % and _ are wildcards in LIKE, so escape the ones a user typed
function likePattern(value) {
  return `%${value.replace(/[\\%_]/g, '\\$&')}%`;
}

module.exports = { likePattern };

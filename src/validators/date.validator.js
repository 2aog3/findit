// Date would roll 2026-02-30 into March
function isRealDate(value) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const date = new Date(`${value}T00:00:00Z`);
  return !Number.isNaN(date.getTime()) && date.toISOString().startsWith(value);
}

// day always first (05/10 is 5 October); two-digit years are refused, not guessed
function normalizeDate(value) {
  const text = typeof value === 'string' ? value.trim() : '';
  if (isRealDate(text)) return text;

  const match = /^(\d{1,2})[/.-](\d{1,2})[/.-](\d{4})$/.exec(text);
  if (!match) return '';
  const [, day, month, year] = match;
  const iso = `${year}-${month.padStart(2, '0')}-${day.padStart(2, '0')}`;
  return isRealDate(iso) ? iso : '';
}

// refused text comes back unchanged, so the form can show it
function toDisplayDate(value) {
  const text = typeof value === 'string' ? value : '';
  return isRealDate(text) ? text.split('-').reverse().join('/') : text;
}

module.exports = { isRealDate, normalizeDate, toDisplayDate };

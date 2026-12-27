// Dates are typed as dd/mm/yyyy, but stored and sent as ISO (YYYY-MM-DD).

// Rejects impossible dates such as 2026-02-30, which Date would roll into March.
function isRealDate(value) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const date = new Date(`${value}T00:00:00Z`);
  return !Number.isNaN(date.getTime()) && date.toISOString().startsWith(value);
}

// Turns what a person typed into ISO, or returns '' if it is not a real date.
// Accepts dd/mm/yyyy (also with - or . and a one-digit day or month: 5/3/2026), and ISO
// itself, which is what the date picker sends. The day always comes first, so 05/10/2026 is
// the 5th of October. A two-digit year is refused rather than guessed.
function normalizeDate(value) {
  const text = typeof value === 'string' ? value.trim() : '';
  if (isRealDate(text)) return text;

  const match = /^(\d{1,2})[/.-](\d{1,2})[/.-](\d{4})$/.exec(text);
  if (!match) return '';
  const [, day, month, year] = match;
  const iso = `${year}-${month.padStart(2, '0')}-${day.padStart(2, '0')}`;
  return isRealDate(iso) ? iso : '';
}

// '2026-12-05' → '05/12/2026'. Anything else (such as text a person typed that was refused)
// is returned unchanged, so the form can show it again.
function toDisplayDate(value) {
  const text = typeof value === 'string' ? value : '';
  return isRealDate(text) ? text.split('-').reverse().join('/') : text;
}

module.exports = { isRealDate, normalizeDate, toDisplayDate };

// Scores how well a lost and a found item fit. Pure functions (no database, no request) so they are easy to test.
const MATCH = require('../config/matching');

const DAY_MS = 24 * 60 * 60 * 1000;

// "Other" says nothing, so two of them are not a match
const sameValue = (a, b) => Boolean(a) && a !== 'Other' && a === b;

// whole days between two YYYY-MM-DD strings (UTC, so daylight saving cannot shift it)
function daysBetween(from, to) {
  return Math.round((Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / DAY_MS);
}

// can these two be a pair at all? works either way round
function isCandidate(a, b) {
  if (a.type === b.type) return false;
  if (a.user_id === b.user_id) return false;
  if (a.status !== 'open' || b.status !== 'open') return false;
  if (a.is_hidden || b.is_hidden) return false;

  const lost = a.type === 'lost' ? a : b;
  const found = a.type === 'found' ? a : b;
  // found before lost is impossible, but dates are typed by hand: one day of slack
  return daysBetween(lost.event_date, found.event_date) >= -MATCH.maxFoundBeforeLostDays;
}

// 0 to 100 points, with the reasons shown to the student
function scoreMatch(a, b) {
  const { weights, dateWindows } = MATCH;
  let score = 0;
  const reasons = [];
  const earn = (points, reason) => {
    score += points;
    reasons.push(reason);
  };

  if (sameValue(a.category, b.category)) earn(weights.category, 'Same category');
  if (sameValue(a.color, b.color)) earn(weights.color, 'Same color');

  // Different campuses: no location points. Same campus: building by name, room by code (every
  // Jabal Amman room starts with SI, so the same room in two SI sections still earns room points).
  if (a.campus === b.campus) {
    if (sameValue(a.building, b.building)) earn(weights.building, 'Same building');
    if (a.room && a.room === b.room) earn(weights.room, 'Same room');
  }

  const apart = Math.abs(daysBetween(a.event_date, b.event_date));
  if (apart <= dateWindows.near) earn(weights.dateNear, 'Dates are close');
  else if (apart <= dateWindows.far) earn(weights.dateFar, 'Dates are a week apart');

  return { score, reasons };
}

// candidates worth showing: scored 60+, best first, ties to the newest. The page shows a few; notifications
// pass a bigger limit because every matching owner should hear about it.
function rankMatches(item, candidates, limit = MATCH.maxResults) {
  return candidates
    .filter((candidate) => isCandidate(item, candidate))
    .map((candidate) => ({ item: candidate, ...scoreMatch(item, candidate) }))
    .filter((match) => match.score >= MATCH.minScore)
    .sort((x, y) => y.score - x.score
      // created_at is a Date, compare times not text
      || new Date(y.item.created_at) - new Date(x.item.created_at)
      || y.item.id - x.item.id)
    .slice(0, limit);
}

module.exports = { isCandidate, scoreMatch, rankMatches, daysBetween };

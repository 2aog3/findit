// Scores how well a lost item and a found item fit together. Pure functions: no
// database and no request, so they are easy to test.
const MATCH = require('../config/matching');

const DAY_MS = 24 * 60 * 60 * 1000;

// "Other" says nothing about an item, so two "Other" values are not a match.
const sameValue = (a, b) => Boolean(a) && a !== 'Other' && a === b;

// Whole days from one YYYY-MM-DD string to another (positive if `to` is later).
// UTC is used so that daylight saving cannot add or remove an hour.
function daysBetween(from, to) {
  return Math.round((Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / DAY_MS);
}

// Can these two items be a pair at all? Works whichever one is the lost item.
function isCandidate(a, b) {
  if (a.type === b.type) return false;
  if (a.user_id === b.user_id) return false;
  if (a.status !== 'open' || b.status !== 'open') return false;
  if (a.is_hidden || b.is_hidden) return false;

  const lost = a.type === 'lost' ? a : b;
  const found = a.type === 'found' ? a : b;
  // Found before it was lost is impossible, but dates are entered by hand, so one day of slack.
  return daysBetween(lost.event_date, found.event_date) >= -MATCH.maxFoundBeforeLostDays;
}

// 0 to 100 points, and the reasons that earned them (shown to the student).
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

  // Different campuses get no location points. Within a campus, the building is
  // compared by name, and the room by its code: every Jabal Amman room starts with SI,
  // so the same room in two SI sections still earns the room points.
  if (a.campus === b.campus) {
    if (sameValue(a.building, b.building)) earn(weights.building, 'Same building');
    if (a.room && a.room === b.room) earn(weights.room, 'Same room');
  }

  const apart = Math.abs(daysBetween(a.event_date, b.event_date));
  if (apart <= dateWindows.near) earn(weights.dateNear, 'Dates are close');
  else if (apart <= dateWindows.far) earn(weights.dateFar, 'Dates are a week apart');

  return { score, reasons };
}

// The candidates worth showing for `item`: scored, 60 or more, best first.
// Ties go to the newest report. The page shows the best few; notifications pass a larger
// limit, because every owner of a matching item should hear about it.
function rankMatches(item, candidates, limit = MATCH.maxResults) {
  return candidates
    .filter((candidate) => isCandidate(item, candidate))
    .map((candidate) => ({ item: candidate, ...scoreMatch(item, candidate) }))
    .filter((match) => match.score >= MATCH.minScore)
    .sort((x, y) => y.score - x.score
      // created_at is a Date from the database, so compare times, not text.
      || new Date(y.item.created_at) - new Date(x.item.created_at)
      || y.item.id - x.item.id)
    .slice(0, limit);
}

module.exports = { isCandidate, scoreMatch, rankMatches, daysBetween };

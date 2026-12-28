// no database or request here, so it is easy to test
const MATCH = require('../config/matching');

const DAY_MS = 24 * 60 * 60 * 1000;

// two "Other" values say nothing alike
const sameValue = (a, b) => Boolean(a) && a !== 'Other' && a === b;

// UTC, so daylight saving can't shift the count
function daysBetween(from, to) {
  return Math.round((Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / DAY_MS);
}

function isCandidate(a, b) {
  if (a.type === b.type) return false;
  if (a.user_id === b.user_id) return false;
  if (a.status !== 'open' || b.status !== 'open') return false;
  if (a.is_hidden || b.is_hidden) return false;

  const lost = a.type === 'lost' ? a : b;
  const found = a.type === 'found' ? a : b;
  // dates are typed by hand, so allow one day of slack
  return daysBetween(lost.event_date, found.event_date) >= -MATCH.maxFoundBeforeLostDays;
}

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

  // buildings compare by name, rooms by code, so one SI room in two sections still earns room points
  if (a.campus === b.campus) {
    if (sameValue(a.building, b.building)) earn(weights.building, 'Same building');
    if (a.room && a.room === b.room) earn(weights.room, 'Same room');
  }

  const apart = Math.abs(daysBetween(a.event_date, b.event_date));
  if (apart <= dateWindows.near) earn(weights.dateNear, 'Dates are close');
  else if (apart <= dateWindows.far) earn(weights.dateFar, 'Dates are a week apart');

  return { score, reasons };
}

// notifications pass a bigger limit, because every matching owner should hear
function rankMatches(item, candidates, limit = MATCH.maxResults) {
  return candidates
    .filter((candidate) => isCandidate(item, candidate))
    .map((candidate) => ({ item: candidate, ...scoreMatch(item, candidate) }))
    .filter((match) => match.score >= MATCH.minScore)
    .sort((x, y) => y.score - x.score
      // created_at is a Date, so compare times, not text
      || new Date(y.item.created_at) - new Date(x.item.created_at)
      || y.item.id - x.item.id)
    .slice(0, limit);
}

module.exports = { isCandidate, scoreMatch, rankMatches, daysBetween };

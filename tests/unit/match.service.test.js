const { scoreMatch, isCandidate, rankMatches } = require('../../src/services/match.service');
const MATCH = require('../../src/config/matching');

// A found/lost pair that matches on everything except the spot: 100 points.
const base = {
  category: 'Keys',
  color: 'Black',
  campus: 'Main Campus',
  building: 'Building D',
  spot: 'Classroom',
  room: 'D013',
  event_date: '2026-11-01',
  status: 'open',
  is_hidden: 0,
};
const found = { ...base, id: 1, user_id: 1, type: 'found' };
const lost = { ...base, id: 2, user_id: 2, type: 'lost' };
const lostWith = (changes) => ({ ...lost, ...changes });

describe('scoreMatch', () => {
  it('gives 100 when everything matches', () => {
    expect(scoreMatch(lost, found).score).toBe(100);
  });

  it('does not score the spot', () => {
    expect(scoreMatch(lostWith({ spot: 'Corridor' }), found).score).toBe(100);
  });

  it('gives category 40 points', () => {
    expect(scoreMatch(lostWith({ category: 'Bags' }), found).score).toBe(100 - MATCH.weights.category);
  });

  it('gives color 20 points', () => {
    expect(scoreMatch(lostWith({ color: 'Red' }), found).score).toBe(100 - MATCH.weights.color);
  });

  it('gives building 15 and room 5 points, so a different building loses both', () => {
    const other = lostWith({ building: 'Building C', room: 'C125' });
    expect(scoreMatch(other, found).score).toBe(80);
  });

  it('gives the building points without the room points when the room differs', () => {
    expect(scoreMatch(lostWith({ room: 'D014' }), found).score).toBe(95);
    expect(scoreMatch(lostWith({ room: null }), found).score).toBe(95);
  });

  it('gives no room points when neither item has a room', () => {
    expect(scoreMatch(lostWith({ room: null }), { ...found, room: null }).score).toBe(95);
  });

  it('gives different campuses no location points but still scores the rest', () => {
    const jabal = lostWith({ campus: 'Jabal Amman Campus', building: 'Beit Al Sabbagh', room: null });
    expect(scoreMatch(jabal, found).score).toBe(80);
  });

  it('gives the room points for the same SI room in two different SI sections', () => {
    const siFound = {
      ...found, campus: 'Jabal Amman Campus', building: 'Darat Othman Bdeir', room: 'SI202',
    };
    const siLost = {
      ...lost, campus: 'Jabal Amman Campus', building: 'Darat Ibrahim Hashem', room: 'SI202',
    };
    // category 40 + color 20 + room 5 + date 20, no building points
    expect(scoreMatch(siLost, siFound).score).toBe(85);
    expect(scoreMatch({ ...siLost, room: 'SI203' }, siFound).score).toBe(80);
  });

  it('gives the same SI section both the building and the room points', () => {
    const siFound = {
      ...found, campus: 'Jabal Amman Campus', building: 'Darat Othman Bdeir', room: 'SI202',
    };
    expect(scoreMatch({ ...siFound, id: 2, user_id: 2, type: 'lost' }, siFound).score).toBe(100);
  });

  it('gives "Other" no points', () => {
    const otherFound = {
      ...found, category: 'Other', color: 'Other', building: 'Other', room: null,
    };
    const otherLost = {
      ...lost, category: 'Other', color: 'Other', building: 'Other', room: null,
    };
    // Only the date is left.
    expect(scoreMatch(otherLost, otherFound).score).toBe(MATCH.weights.dateNear);
  });

  describe('dates', () => {
    const scoreFor = (lostDate) => scoreMatch(lostWith({ event_date: lostDate }), found).score;

    it('gives 20 points up to 3 days apart', () => {
      expect(scoreFor('2026-11-01')).toBe(100);
      expect(scoreFor('2026-11-04')).toBe(100);
    });

    it('gives 10 points from 4 to 7 days apart', () => {
      expect(scoreFor('2026-11-05')).toBe(90);
      expect(scoreFor('2026-11-08')).toBe(90);
    });

    it('gives no date points after 7 days', () => {
      expect(scoreFor('2026-11-09')).toBe(80);
    });
  });

  it('lists why the items match', () => {
    const { reasons } = scoreMatch(lost, found);
    expect(reasons).toEqual(expect.arrayContaining(['Same category', 'Same color', 'Same building', 'Same room']));
  });
});

describe('isCandidate', () => {
  it('accepts a lost and a found item from different students', () => {
    expect(isCandidate(lost, found)).toBe(true);
    expect(isCandidate(found, lost)).toBe(true);
  });

  it('rejects two items of the same type', () => {
    expect(isCandidate(lost, { ...lost, id: 3 })).toBe(false);
  });

  it('rejects two items of the same student', () => {
    expect(isCandidate(lost, { ...found, user_id: lost.user_id })).toBe(false);
  });

  it('rejects items that are not open', () => {
    expect(isCandidate(lost, { ...found, status: 'claimed' })).toBe(false);
    expect(isCandidate({ ...lost, status: 'returned' }, found)).toBe(false);
  });

  it('rejects hidden items', () => {
    expect(isCandidate(lost, { ...found, is_hidden: 1 })).toBe(false);
  });

  it('accepts a found date one day before the lost date, not two', () => {
    expect(isCandidate(lostWith({ event_date: '2026-11-02' }), found)).toBe(true);
    expect(isCandidate(lostWith({ event_date: '2026-11-03' }), found)).toBe(false);
  });

  it('accepts a found date after the lost date', () => {
    expect(isCandidate(lostWith({ event_date: '2026-10-01' }), found)).toBe(true);
  });
});

describe('rankMatches', () => {
  const candidate = (id, changes) => ({ ...found, id, ...changes });

  it('keeps only items scoring 60 or more, best first', () => {
    const ranked = rankMatches(lost, [
      candidate(10, { category: 'Bags', color: 'Red' }), // building 15 + room 5 + date 20 = 40
      candidate(11, { category: 'Bags' }), // 60
      candidate(12, {}), // 100
    ]);
    expect(ranked.map((match) => match.item.id)).toEqual([12, 11]);
    expect(ranked.map((match) => match.score)).toEqual([100, 60]);
  });

  it('drops a score just under 60', () => {
    // category 40 + building 15 = 55: a different color, no room, and the date is too far apart.
    const nearMiss = candidate(10, { color: 'Red', room: null, event_date: '2026-11-20' });
    expect(scoreMatch(lost, nearMiss).score).toBe(55);
    expect(rankMatches(lost, [nearMiss])).toEqual([]);
  });

  it('ignores candidates that are not valid matches', () => {
    expect(rankMatches(lost, [candidate(10, { user_id: lost.user_id })])).toEqual([]);
  });

  it('breaks ties with the newest item and returns at most five', () => {
    const many = [1, 2, 3, 4, 5, 6, 7].map((id) => candidate(id, { created_at: `2026-11-0${id} 10:00:00` }));
    const ranked = rankMatches(lost, many);
    expect(ranked).toHaveLength(MATCH.maxResults);
    expect(ranked[0].item.id).toBe(7);
  });
});

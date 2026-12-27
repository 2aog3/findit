// Matching weights (a perfect match is 100). Proposed defaults, change them here only.
module.exports = {
  weights: {
    category: 40,
    color: 20,
    // same building name; two different SI sections do not count
    building: 15,
    // on top when the room matches; every Jabal Amman room starts with SI, so two SI sections can still earn it
    room: 5,
    // found and lost within `near` days, or within `far`
    dateNear: 20,
    dateFar: 10,
  },
  dateWindows: { near: 3, far: 7 },
  // a found item may be reported up to this many days before the lost date
  maxFoundBeforeLostDays: 1,
  minScore: 60,
  maxResults: 5,
  // most candidates fetched before scoring
  maxCandidates: 200,
};

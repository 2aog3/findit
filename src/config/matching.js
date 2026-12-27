// How lost and found items are matched. The weights are proposed defaults: change
// them here and nothing else needs to move. A perfect match is 100 points.
module.exports = {
  weights: {
    category: 40,
    color: 20,
    // Same building name. Two different SI sections on Jabal Amman do not earn this.
    building: 15,
    // Added when the room is the same too. Every Jabal Amman room starts with SI,
    // so the same room in two SI sections still earns it.
    room: 5,
    // Found and lost within `near` days of each other, or within `far` days.
    dateNear: 20,
    dateFar: 10,
  },
  dateWindows: { near: 3, far: 7 },
  // A found item may be reported up to this many days before the lost date.
  maxFoundBeforeLostDays: 1,
  minScore: 60,
  maxResults: 5,
  // The most candidates the database returns before they are scored.
  maxCandidates: 200,
};

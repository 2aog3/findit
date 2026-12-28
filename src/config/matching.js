// proposed defaults; change weights here only
module.exports = {
  weights: {
    category: 40,
    color: 20,
    // by name, so two different SI sections don't count
    building: 15,
    // by room code, so two SI sections can still earn it
    room: 5,
    dateNear: 20,
    dateFar: 10,
  },
  dateWindows: { near: 3, far: 7 },
  // a found item may be reported up to this many days before the lost date
  maxFoundBeforeLostDays: 1,
  minScore: 60,
  maxResults: 5,
  // cap on candidates scored per request
  maxCandidates: 200,
};

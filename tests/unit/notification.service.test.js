const { clip, messages, MESSAGE_MAX } = require('../../src/services/notification.service');
const { rankMatches } = require('../../src/services/match.service');
const { badgeText, timeAgo, initials } = require('../../src/config/view-helpers');

describe('clip', () => {
  it('leaves short text alone', () => {
    expect(clip('Black wallet', 80)).toBe('Black wallet');
  });

  it('cuts long text and ends it with an ellipsis, within the limit', () => {
    const clipped = clip('a'.repeat(100), 80);
    expect(Array.from(clipped)).toHaveLength(80);
    expect(clipped.endsWith('\u2026')).toBe(true);
  });

  it('counts characters, so an emoji or an Arabic letter is never split', () => {
    const clipped = clip('👋'.repeat(100), 10);
    expect(Array.from(clipped)).toHaveLength(10);
    expect(clipped).toBe(`${'👋'.repeat(9)}\u2026`);
    expect(clip('محفظة'.repeat(30), 20)).toMatch(/^[\u0600-\u06ff]{19}\u2026$/);
  });
});

describe('messages', () => {
  it('tells a finder about a new claim', () => {
    expect(messages.newClaim('Carl Claimant', 'Black wallet')).toBe('Carl Claimant claimed your found item "Black wallet".');
  });

  it('tells a claimant about the decision', () => {
    expect(messages.claimApproved('Black wallet')).toBe('Your claim on "Black wallet" was approved. Open it to contact the finder.');
    expect(messages.claimRejected('Black wallet')).toBe('Your claim on "Black wallet" was not accepted.');
  });

  it('describes a match from the point of view of the person told', () => {
    const found = { type: 'found', title: 'Kia car key' };
    const lost = { type: 'lost', title: 'Kia key with a red strap' };
    expect(messages.match(found, lost, 100))
      .toBe('A new found report, "Kia car key", may match your lost item "Kia key with a red strap" (100% match).');
    expect(messages.match(lost, found, 85))
      .toBe('A new lost report, "Kia key with a red strap", may match your found item "Kia car key" (85% match).');
  });

  it('keeps Arabic and special characters as typed', () => {
    expect(messages.newClaim('أحمد الحسن', 'محفظة سوداء & "مفاتيح"')).toBe('أحمد الحسن claimed your found item "محفظة سوداء & "مفاتيح"".');
    expect(messages.claimRejected('<script>x</script>')).toContain('<script>x</script>');
  });

  it.each([
    ['newClaim', () => messages.newClaim('n'.repeat(500), 't'.repeat(500))],
    ['claimApproved', () => messages.claimApproved('t'.repeat(500))],
    ['claimRejected', () => messages.claimRejected('t'.repeat(500))],
    ['match', () => messages.match({ type: 'found', title: 'x'.repeat(500) }, { type: 'lost', title: 'y'.repeat(500) }, 100)],
    ['match with emoji', () => messages.match({ type: 'found', title: '👋'.repeat(500) }, { type: 'lost', title: '👋'.repeat(500) }, 100)],
  ])('%s never goes over the 255 characters of the column', (_, build) => {
    const message = build();
    expect(Array.from(message).length).toBeLessThanOrEqual(MESSAGE_MAX);
    // The part after the title is still there, not cut off with it.
    expect(message.endsWith('.') || message.endsWith(')') || message.endsWith('\u2026')).toBe(true);
  });
});

describe('rankMatches limit', () => {
  const base = {
    category: 'Keys', color: 'Black', campus: 'Main Campus', building: 'Building D', room: null, event_date: '2026-11-01', status: 'open', is_hidden: 0,
  };
  const lost = { ...base, id: 1, user_id: 1, type: 'lost' };
  const found = (id) => ({ ...base, id, user_id: id, type: 'found', created_at: '2026-11-01 10:00:00' });
  const candidates = [2, 3, 4, 5, 6, 7, 8, 9].map(found);

  it('shows the best five on the page', () => {
    expect(rankMatches(lost, candidates)).toHaveLength(5);
  });

  it('can return every match, for notifications', () => {
    expect(rankMatches(lost, candidates, 200)).toHaveLength(8);
  });
});

describe('badgeText', () => {
  it.each([[0, ''], [1, '1'], [9, '9'], [10, '9+'], [250, '9+']])('shows %s unread as "%s"', (count, text) => {
    expect(badgeText(count)).toBe(text);
  });

  it('shows nothing for a missing count', () => {
    expect(badgeText(undefined)).toBe('');
    expect(badgeText(null)).toBe('');
  });
});

describe('timeAgo', () => {
  const now = new Date(2026, 11, 27, 12, 0, 0);
  const ago = (seconds) => new Date(now.getTime() - seconds * 1000);

  it.each([
    [0, 'Just now'],
    [59, 'Just now'],
    [60, '1 min ago'],
    [180, '3 min ago'],
    [59 * 60, '59 min ago'],
    [60 * 60, '1 hour ago'],
    [5 * 3600, '5 hours ago'],
    [23 * 3600, '23 hours ago'],
    [24 * 3600, 'Yesterday'],
    [47 * 3600, 'Yesterday'],
    [2 * 86400, '2 days ago'],
    [6 * 86400, '6 days ago'],
  ])('%i seconds ago is "%s"', (seconds, text) => {
    expect(timeAgo(ago(seconds), now)).toBe(text);
  });

  it('shows the date once it is a week old', () => {
    expect(timeAgo(ago(7 * 86400), now)).toBe('20 Dec 2026');
    expect(timeAgo(new Date(2026, 0, 9, 10, 0), now)).toBe('9 Jan 2026');
  });

  it('treats a time slightly in the future (clock difference) as just now', () => {
    expect(timeAgo(new Date(now.getTime() + 30000), now)).toBe('Just now');
  });

  it('accepts a date given as text', () => {
    expect(timeAgo(ago(180).toISOString(), now)).toBe('3 min ago');
  });
});

describe('initials', () => {
  it.each([
    [{ first_name: 'Sara', last_name: 'Haddad' }, 'SH'],
    [{ first_name: 'sara', last_name: 'haddad' }, 'SH'],
    [{ first_name: 'Admin', last_name: '' }, 'A'],
    [{ first_name: 'أحمد', last_name: 'الحسن' }, 'أا'],
    [{ first_name: '👋 Wave', last_name: 'X' }, '👋X'],
    [{ first_name: '  Mary ', last_name: ' Ann' }, 'MA'],
    [{}, ''],
  ])('%j gives "%s"', (user, text) => {
    expect(initials(user)).toBe(text);
  });
});

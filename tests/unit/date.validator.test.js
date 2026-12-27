const { isRealDate, normalizeDate, toDisplayDate } = require('../../src/validators/date.validator');
const { validateItem, parseSearch } = require('../../src/validators/item.validator');

describe('normalizeDate', () => {
  it.each([
    ['05/10/2026', '2026-10-05'],
    ['5/10/2026', '2026-10-05'],
    ['5/3/2026', '2026-03-05'],
    ['25/12/2026', '2026-12-25'],
    ['  25/12/2026  ', '2026-12-25'],
    ['25-12-2026', '2026-12-25'],
    ['25.12.2026', '2026-12-25'],
    ['29/02/2024', '2024-02-29'],
    // What the date picker sends.
    ['2026-10-05', '2026-10-05'],
  ])('reads %s as %s', (typed, iso) => {
    expect(normalizeDate(typed)).toBe(iso);
  });

  it('puts the day first: 05/10/2026 is the 5th of October, not May 10th', () => {
    expect(normalizeDate('05/10/2026')).toBe('2026-10-05');
    expect(normalizeDate('10/05/2026')).toBe('2026-05-10');
  });

  it.each([
    '', '   ', 'abc', '31/04/2026', '30/02/2026', '29/02/2023', '13/13/2026', '00/01/2026', '01/00/2026',
    '5/10/26', '2026/10/05', '2026-02-30', '25/12/2026 10:00', '25 12 2026', '1/1/20260',
  ])('refuses %j', (typed) => {
    expect(normalizeDate(typed)).toBe('');
  });

  it('refuses a missing value, a number or a repeated field', () => {
    expect(normalizeDate(undefined)).toBe('');
    expect(normalizeDate(null)).toBe('');
    expect(normalizeDate(20261005)).toBe('');
    expect(normalizeDate(['25/12/2026', '26/12/2026'])).toBe('');
  });
});

describe('toDisplayDate', () => {
  it('shows an ISO date as dd/mm/yyyy', () => {
    expect(toDisplayDate('2026-10-05')).toBe('05/10/2026');
    expect(toDisplayDate('2026-12-25')).toBe('25/12/2026');
  });

  it('gives back anything else as it was typed, so a refused date can be shown again', () => {
    expect(toDisplayDate('31/04/2026')).toBe('31/04/2026');
    expect(toDisplayDate('abc')).toBe('abc');
    expect(toDisplayDate(undefined)).toBe('');
  });

  it('is the opposite of normalizeDate', () => {
    expect(normalizeDate(toDisplayDate('2026-01-09'))).toBe('2026-01-09');
  });
});

describe('isRealDate', () => {
  it('accepts only real ISO dates', () => {
    expect(isRealDate('2026-02-28')).toBe(true);
    expect(isRealDate('2026-02-30')).toBe(false);
    expect(isRealDate('05/10/2026')).toBe(false);
  });
});

describe('dates in the item form and the filters', () => {
  const form = {
    type: 'found', title: 'Wallet', category: 'Keys', color: 'Black', campus: 'Main Campus', building: 'Building D', spot: 'Classroom', description: 'x',
  };

  it('accepts dd/mm/yyyy and stores ISO', () => {
    const { values, errors } = validateItem({ ...form, event_date: '05/10/2026' });
    expect(errors).toEqual([]);
    expect(values.event_date).toBe('2026-10-05');
  });

  it('still accepts ISO, which the date picker sends', () => {
    expect(validateItem({ ...form, event_date: '2026-10-05' }).values.event_date).toBe('2026-10-05');
  });

  it('keeps what was typed when it is refused, and says what a date looks like', () => {
    const { values, errors } = validateItem({ ...form, event_date: '31/04/2026' });
    expect(values.event_date).toBe('31/04/2026');
    expect(errors).toEqual(['Enter a valid date, such as 25/12/2026.']);
  });

  it('refuses a date in the future, typed either way', () => {
    expect(validateItem({ ...form, event_date: '01/01/2999' }).errors).toEqual(['The date cannot be in the future.']);
    expect(validateItem({ ...form, event_date: '2999-01-01' }).errors).toEqual(['The date cannot be in the future.']);
  });

  it('refuses a date before 2000', () => {
    expect(validateItem({ ...form, event_date: '31/12/1999' }).errors).toEqual(['Enter a valid date, such as 25/12/2026.']);
  });

  it('reads the filters typed as dd/mm/yyyy, and drops the ones that are not dates', () => {
    expect(parseSearch({ from: '01/09/2026', to: '30/09/2026' })).toMatchObject({ from: '2026-09-01', to: '2026-09-30' });
    expect(parseSearch({ from: '2026-09-01', to: 'soon' })).toMatchObject({ from: '2026-09-01', to: '' });
    expect(parseSearch({ from: '31/04/2026' }).from).toBe('');
  });
});

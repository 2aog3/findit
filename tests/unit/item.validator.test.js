const { validateItem, parseSearch, today } = require('../../src/validators/item.validator');

const valid = {
  title: 'Black backpack',
  category: 'Bags',
  color: 'Black',
  location: 'Library',
  event_date: '2026-10-05',
  description: 'Left near the desks.',
};

describe('validateItem', () => {
  test('accepts a complete item and trims text', () => {
    const { values, errors } = validateItem({ ...valid, title: '  Black backpack  ' });

    expect(errors).toEqual([]);
    expect(values.title).toBe('Black backpack');
  });

  test.each([
    ['title', '', 'Enter a title.'],
    ['title', 'x'.repeat(121), 'Title must be 120 characters or fewer.'],
    ['title', ['a', 'b'], 'Enter a title.'],
    ['category', 'Cars', 'Choose a category.'],
    ['color', '', 'Choose a color.'],
    ['location', 'Moon', 'Choose a location.'],
    ['event_date', '2026-02-30', 'Enter a valid date.'],
    ['event_date', '0000-01-01', 'Enter a valid date.'],
    ['event_date', '05/10/2026', 'Enter a valid date.'],
    ['event_date', '2999-01-01', 'The date cannot be in the future.'],
    ['description', '   ', 'Enter a description.'],
    ['description', 'x'.repeat(2001), 'Description must be 2000 characters or fewer.'],
  ])('rejects %s = %j', (field, value, message) => {
    expect(validateItem({ ...valid, [field]: value }).errors).toEqual([message]);
  });

  test('accepts today, and counts a line break as one character', () => {
    const description = `${'x'.repeat(1998)}\r\ny`;

    expect(validateItem({ ...valid, event_date: today(), description }).errors).toEqual([]);
  });
});

describe('parseSearch', () => {
  test('defaults to open items on page 1', () => {
    expect(parseSearch({})).toMatchObject({ status: 'open', page: 1, q: '', type: '' });
  });

  test('ignores values that are not on the lists', () => {
    const filters = parseSearch({
      type: 'stolen', status: "open' OR 1=1", category: ['Bags'], page: '-2', from: 'yesterday',
    });

    expect(filters).toMatchObject({ type: '', status: 'open', category: '', page: 1, from: '' });
  });
});

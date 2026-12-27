const { validateItem, parseSearch, today } = require('../../src/validators/item.validator');

const valid = {
  title: 'Black backpack',
  category: 'Bags',
  color: 'Black',
  campus: 'Main Campus',
  building: 'Building H',
  spot: 'Corridor',
  room: '',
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
    ['campus', '', 'Choose a campus.'],
    ['campus', 'Madaba', 'Choose a campus.'],
    ['building', 'Moon', 'Choose a building.'],
    ['spot', 'Roof', 'Choose a spot.'],
    ['room', 'H20', 'Room must be a building letter or SI, then 3 digits, such as H202 or SI202.'],
    ['room', 'H2045', 'Room must be a building letter or SI, then 3 digits, such as H202 or SI202.'],
    ['room', 'H 204', 'Room must be a building letter or SI, then 3 digits, such as H202 or SI202.'],
    ['room', '204', 'Room must be a building letter or SI, then 3 digits, such as H202 or SI202.'],
    ['room', 'L205', 'Rooms in Building H start with H.'],
    ['room', 'SI202', 'Rooms in Building H start with H.'],
    ['event_date', '2026-02-30', 'Enter a valid date, such as 25/12/2026.'],
    ['event_date', '0000-01-01', 'Enter a valid date, such as 25/12/2026.'],
    ['event_date', '31/04/2026', 'Enter a valid date, such as 25/12/2026.'],
    ['event_date', '13/13/2026', 'Enter a valid date, such as 25/12/2026.'],
    ['event_date', '5/10/26', 'Enter a valid date, such as 25/12/2026.'],
    ['event_date', '2999-01-01', 'The date cannot be in the future.'],
    ['description', '   ', 'Enter a description.'],
    ['description', 'x'.repeat(2001), 'Description must be 2000 characters or fewer.'],
  ])('rejects %s = %j', (field, value, message) => {
    expect(validateItem({ ...valid, [field]: value }).errors).toEqual([message]);
  });

  test('uppercases the room', () => {
    const { values, errors } = validateItem({ ...valid, room: ' h204 ' });

    expect(errors).toEqual([]);
    expect(values.room).toBe('H204');
  });

  const jabal = {
    ...valid, campus: 'Jabal Amman Campus', building: 'Beit Al Sabbagh', spot: 'Studio',
  };

  test.each(['Darat Othman Bdeir', 'Darat Ibrahim Hashem'])(
    'accepts SI rooms, ground floor included, in %s',
    (building) => {
      expect(validateItem({ ...jabal, building, room: 'si202' }))
        .toMatchObject({ errors: [], values: { room: 'SI202' } });
      expect(validateItem({ ...jabal, building, room: 'SI005' }).errors).toEqual([]);
    },
  );

  test('accepts a Main Campus ground floor room and the Jabal Amman cafeteria', () => {
    expect(validateItem({ ...valid, building: 'Building D', room: 'D013' }).errors).toEqual([]);
    expect(validateItem({ ...jabal, building: 'Darat Ibrahim Hashem', spot: 'Cafeteria' }).errors)
      .toEqual([]);
  });

  test('accepts a Jabal Amman building and spot', () => {
    expect(validateItem(jabal).errors).toEqual([]);
    // "Other" exists on both campuses.
    expect(validateItem({ ...jabal, building: 'Other', spot: 'Other' }).errors).toEqual([]);
  });

  test.each([
    [{ ...jabal, building: 'Building H' }, 'Building H is not on Jabal Amman Campus.'],
    [{ ...valid, building: 'Darat Othman Bdeir' }, 'Darat Othman Bdeir is not on Main Campus.'],
    [{ ...jabal, spot: 'Lab' }, 'Jabal Amman Campus has no "Lab" spot.'],
    [{ ...valid, spot: 'German Lounge' }, 'Main Campus has no "German Lounge" spot.'],
    [{ ...jabal, room: 'SI202' }, 'Beit Al Sabbagh has no numbered rooms. Leave Room empty.'],
    [{ ...jabal, building: 'Darat Othman Bdeir', room: 'H204' }, 'Rooms in Darat Othman Bdeir start with SI.'],
    [{ ...jabal, building: 'Other', room: 'SI202' }, 'Other has no numbered rooms. Leave Room empty.'],
  ])('refuses a combination that does not fit: %#', (body, message) => {
    expect(validateItem(body).errors).toEqual([message]);
  });

  test('refuses a room in a building without a letter', () => {
    const { errors } = validateItem({ ...valid, building: 'Sports Hall', room: 'H204' });

    expect(errors).toEqual(['Sports Hall has no numbered rooms. Leave Room empty.']);
  });

  test('accepts today, and counts a line break as one character', () => {
    const description = `${'x'.repeat(1998)}\r\ny`;

    expect(validateItem({ ...valid, event_date: today(), description }).errors).toEqual([]);
  });
});

describe('parseSearch', () => {
  test('reads the location filters and ignores a badly formed room', () => {
    expect(parseSearch({
      campus: 'Main Campus', building: 'Building H', spot: 'Lab', room: 'h204',
    })).toMatchObject({
      campus: 'Main Campus', building: 'Building H', spot: 'Lab', room: 'H204',
    });
    expect(parseSearch({ campus: 'Madaba' }).campus).toBe('');
    expect(parseSearch({ room: 'si202' }).room).toBe('SI202');
    expect(parseSearch({ building: 'Moon', spot: 'Roof', room: 'H2' }))
      .toMatchObject({ building: '', spot: '', room: '' });
  });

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

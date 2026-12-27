const {
  parseId, parseUserFilters, parseItemFilters, parseReportFilters, safeBack,
} = require('../../src/validators/admin.validator');

describe('parseId', () => {
  it('accepts a plain positive number', () => {
    expect(parseId('7')).toBe(7);
    expect(parseId('123456789')).toBe(123456789);
  });

  it('refuses everything else', () => {
    for (const bad of ['0', '-1', '1.5', '01', 'abc', '', '1e3', ' 5', '1234567890', undefined, null, ['1']]) {
      expect(parseId(bad)).toBeNull();
    }
  });
});

describe('parseUserFilters', () => {
  it('keeps a trimmed keyword, limited to 100 characters', () => {
    expect(parseUserFilters({ q: '  sara  ' }).q).toBe('sara');
    expect(parseUserFilters({ q: 'x'.repeat(150) }).q).toHaveLength(100);
  });

  it('accepts only active or disabled as the account filter', () => {
    expect(parseUserFilters({ status: 'disabled' }).status).toBe('disabled');
    expect(parseUserFilters({ status: 'active' }).status).toBe('active');
    expect(parseUserFilters({ status: 'banned' }).status).toBe('');
  });

  it('ignores a value sent twice, and a bad page', () => {
    expect(parseUserFilters({ q: ['a', 'b'], status: ['active'] })).toEqual({ q: '', status: '', page: 1 });
    expect(parseUserFilters({ page: '0' }).page).toBe(1);
    expect(parseUserFilters({ page: '-3' }).page).toBe(1);
    expect(parseUserFilters({ page: '4' }).page).toBe(4);
  });
});

describe('parseItemFilters', () => {
  it('keeps values from the fixed lists', () => {
    expect(parseItemFilters({
      type: 'lost', status: 'claimed', category: 'Keys', visibility: 'flagged',
    })).toMatchObject({
      type: 'lost', status: 'claimed', category: 'Keys', visibility: 'flagged',
    });
  });

  it('drops anything not on a list, including SQL', () => {
    const filters = parseItemFilters({
      type: "' OR 1=1--", status: 'any', category: 'Weapons', visibility: 'all',
    });
    expect(filters).toMatchObject({
      type: '', status: '', category: '', visibility: '',
    });
  });

  it('has no filters by default', () => {
    expect(parseItemFilters()).toEqual({
      q: '', type: '', status: '', category: '', visibility: '', page: 1,
    });
  });
});

describe('parseReportFilters', () => {
  it('shows waiting reports unless another group or all is asked for', () => {
    expect(parseReportFilters().status).toBe('pending');
    expect(parseReportFilters({ status: 'dismissed' }).status).toBe('dismissed');
    expect(parseReportFilters({ status: 'actioned' }).status).toBe('actioned');
    expect(parseReportFilters({ status: 'all' }).status).toBe('all');
    expect(parseReportFilters({ status: 'x' }).status).toBe('pending');
  });
});

describe('safeBack', () => {
  const fallback = '/admin/items';

  it('allows an admin list with its filters', () => {
    expect(safeBack('/admin/items?q=bag&page=2', fallback)).toBe('/admin/items?q=bag&page=2');
    expect(safeBack('/admin/users', fallback)).toBe('/admin/users');
    expect(safeBack('/admin/reports?status=all', fallback)).toBe('/admin/reports?status=all');
  });

  it('refuses any other address', () => {
    for (const bad of [
      'https://evil.example/', '//evil.example', '/\\evil.example', '/items', '/admin', '/admin/items/1/delete',
      '/admin/items?q=<script>', 'javascript:alert(1)', '', undefined, ['/admin/items'],
    ]) {
      expect(safeBack(bad, fallback)).toBe(fallback);
    }
  });
});

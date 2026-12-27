const vm = require('vm');
const fs = require('fs');
const path = require('path');
const { whatsappMessage, whatsappUrl, MESSAGE_LANGUAGES } = require('../../src/validators/phone.validator');

const NUMBER = '+962791234567';
const textOf = (url) => url.split('?text=')[1];

describe('whatsappMessage', () => {
  it('is English by default', () => {
    expect(whatsappMessage('Fiona', 'Black wallet')).toBe("Hi, I'm Fiona from FindIt, about Black wallet.");
    expect(whatsappMessage('Fiona', 'Black wallet', 'en')).toBe("Hi, I'm Fiona from FindIt, about Black wallet.");
  });

  it('can be Arabic, with the Arabic comma and the name FindIt in Latin letters', () => {
    expect(whatsappMessage('Fiona', 'Black wallet', 'ar')).toBe('مرحبا، أنا Fiona من FindIt، بخصوص Black wallet.');
  });

  it('falls back to English for a language it does not have', () => {
    expect(whatsappMessage('Fiona', 'Black wallet', 'fr')).toBe(whatsappMessage('Fiona', 'Black wallet', 'en'));
    expect(whatsappMessage('Fiona', 'Black wallet', undefined)).toBe(whatsappMessage('Fiona', 'Black wallet', 'en'));
    expect(whatsappMessage('Fiona', 'Black wallet', '__proto__')).toBe(whatsappMessage('Fiona', 'Black wallet', 'en'));
  });

  it('offers English and Arabic', () => {
    expect(MESSAGE_LANGUAGES).toEqual(['en', 'ar']);
  });

  it.each([
    ['Black wallet'],
    ['محفظة سوداء'],
    ['Keys & wallet #1 "x" <b>'],
    ["Ahmad's (blue) phone!*"],
    ['  two  spaces  '],
  ])('keeps the item title exactly as it was typed: %s', (title) => {
    expect(whatsappMessage('Fiona', title, 'en')).toContain(`about ${title}.`);
    expect(whatsappMessage('Fiona', title, 'ar')).toContain(`بخصوص ${title}.`);
  });

  it('keeps an Arabic first name as it was typed, in both languages', () => {
    expect(whatsappMessage('أحمد', 'Black wallet', 'en')).toContain("I'm أحمد from");
    expect(whatsappMessage('أحمد', 'Black wallet', 'ar')).toContain('أنا أحمد من');
  });
});

describe('the encoded links', () => {
  // Written out by hand, so that they do not repeat the app's own encoding.
  it('encodes the English message', () => {
    expect(whatsappUrl(NUMBER, whatsappMessage('Fiona', 'Black wallet', 'en')))
      .toBe('https://wa.me/962791234567?text=Hi%2C%20I%27m%20Fiona%20from%20FindIt%2C%20about%20Black%20wallet.');
  });

  it('encodes the Arabic message as UTF-8, including the Arabic comma', () => {
    expect(whatsappUrl(NUMBER, whatsappMessage('Fiona', 'Black wallet', 'ar'))).toBe(
      'https://wa.me/962791234567?text=%D9%85%D8%B1%D8%AD%D8%A8%D8%A7%D8%8C%20%D8%A3%D9%86%D8%A7%20Fiona'
      + '%20%D9%85%D9%86%20FindIt%D8%8C%20%D8%A8%D8%AE%D8%B5%D9%88%D8%B5%20Black%20wallet.',
    );
  });

  it('encodes an Arabic item title in both languages', () => {
    expect(textOf(whatsappUrl(NUMBER, whatsappMessage('Fiona', 'محفظة سوداء', 'en')))).toBe(
      'Hi%2C%20I%27m%20Fiona%20from%20FindIt%2C%20about%20%D9%85%D8%AD%D9%81%D8%B8%D8%A9%20%D8%B3%D9%88%D8%AF%D8%A7%D8%A1.',
    );
    expect(textOf(whatsappUrl(NUMBER, whatsappMessage('Fiona', 'محفظة سوداء', 'ar')))).toBe(
      '%D9%85%D8%B1%D8%AD%D8%A8%D8%A7%D8%8C%20%D8%A3%D9%86%D8%A7%20Fiona%20%D9%85%D9%86%20FindIt%D8%8C%20'
      + '%D8%A8%D8%AE%D8%B5%D9%88%D8%B5%20%D9%85%D8%AD%D9%81%D8%B8%D8%A9%20%D8%B3%D9%88%D8%AF%D8%A7%D8%A1.',
    );
  });

  it('keeps one query parameter whatever the title holds, in both languages', () => {
    ['en', 'ar'].forEach((language) => {
      const url = whatsappUrl(NUMBER, whatsappMessage('Fiona', 'Keys & wallet #1?x=y', language));
      expect(url.split('?')).toHaveLength(2);
      expect(textOf(url)).toMatch(/^[A-Za-z0-9%._~-]+$/);
      expect(decodeURIComponent(textOf(url))).toBe(whatsappMessage('Fiona', 'Keys & wallet #1?x=y', language));
    });
  });
});

// The toggle script, run against a small stand-in for the page.
describe('chat-language.js', () => {
  function page() {
    const link = (lang, href) => {
      const attributes = lang === 'en' ? { 'aria-current': 'true' } : {};
      return {
        href,
        dataset: { chatLang: lang },
        setAttribute: (name, value) => { attributes[name] = value; },
        removeAttribute: (name) => { delete attributes[name]; },
        attributes,
      };
    };
    const main = { href: 'EN-URL' };
    const links = [link('en', 'EN-URL'), link('ar', 'AR-URL')];
    const box = {
      querySelector: (selector) => (selector === '[data-chat-link]' ? main : null),
      querySelectorAll: () => links,
    };
    links.forEach((item) => { item.closest = (selector) => (selector === '[data-chat]' ? box : item); });
    const listeners = {};
    const document = { addEventListener: (type, fn) => { listeners[type] = fn; } };
    vm.runInNewContext(fs.readFileSync(path.join(__dirname, '../../src/public/js/chat-language.js'), 'utf8'), { document });
    const click = (target) => {
      const event = { target, defaultPrevented: false, preventDefault() { this.defaultPrevented = true; } };
      listeners.click(event);
      return event;
    };
    return { main, links, click };
  }

  it('points the main button at the chosen language, and marks the choice', () => {
    const { main, links, click } = page();
    const event = click({ closest: () => links[1] });
    expect(main.href).toBe('AR-URL');
    expect(event.defaultPrevented).toBe(true);
    expect(links[1].attributes['aria-current']).toBe('true');
    expect(links[0].attributes['aria-current']).toBeUndefined();

    click({ closest: () => links[0] });
    expect(main.href).toBe('EN-URL');
    expect(links[0].attributes['aria-current']).toBe('true');
    expect(links[1].attributes['aria-current']).toBeUndefined();
  });

  it('ignores clicks anywhere else on the page', () => {
    const { main, click } = page();
    const event = click({ closest: () => null });
    expect(main.href).toBe('EN-URL');
    expect(event.defaultPrevented).toBe(false);
  });
});

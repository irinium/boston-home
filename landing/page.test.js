import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { JSDOM } from 'jsdom';

import { mountPage } from './page.js';
import { texts } from './texts.js';

const html = readFileSync(join(__dirname, 'index.html'), 'utf8');

const PRIVACY = { controller: 'Iryna S.', contactEmail: 'privacy@bh.example', privacyUrl: 'https://bh.example/privacy' };

function setup({ storage = memory(), languages = ['uk-UA'], query = '', join: joinFn, privacy = PRIVACY } = {}) {
  // A fresh browser document per test; the page's own script tag is not run.
  const { window } = new JSDOM(html);
  const { document } = window;
  const joinMock = joinFn ?? jest.fn().mockResolvedValue('joined');
  const page = mountPage({ document, storage, languages, query, privacy, join: joinMock });
  const $ = (id) => document.getElementById(id);
  const submit = () => {
    $('waitlist').dispatchEvent(new window.Event('submit', { cancelable: true }));
    return flush();
  };
  return { page, join: joinMock, storage, $, submit, document };
}

function memory(initial = {}) {
  const data = { ...initial };
  return { getItem: (k) => data[k] ?? null, setItem: (k, v) => (data[k] = v), data };
}

const flush = () => new Promise((r) => setTimeout(r, 0));

describe('landing page', () => {
  it('has the same keys in both languages and markup for each shown key', () => {
    expect(Object.keys(texts.en).sort()).toEqual(Object.keys(texts.uk).sort());
    const used = [...html.matchAll(/data-text="([^"]+)"/g)].map((m) => m[1]);
    for (const key of used) expect(texts.uk).toHaveProperty(key);
  });

  it('loads nothing from other sites', () => {
    expect(html).not.toMatch(/(src|href)="(https?:)?\/\//);
    expect(html).toContain("script-src 'self'");
    expect(html).toContain('connect-src https://*.supabase.co');
  });

  it('renders in the browser language and switches on tap, remembering the choice', () => {
    const { page, $, storage, document } = setup({ languages: ['en-US'] });
    expect(page.locale()).toBe('en');
    expect(document.documentElement.lang).toBe('en');
    expect(document.title).toBe(texts.en.title);
    expect(document.querySelector('h1').textContent).toBe(texts.en.heading);
    expect($('lang').textContent).toBe(texts.en.switchTo);

    $('lang').click();
    expect(page.locale()).toBe('uk');
    expect(document.querySelector('h1').textContent).toBe(texts.uk.heading);
    expect(document.querySelector('meta[name=description]').getAttribute('content')).toBe(texts.uk.description);
    expect(storage.data['bh.landing.locale']).toBe('uk');
  });

  it('names who handles the data, how long it is kept and how to remove it, next to the form', () => {
    const { $ } = setup();
    const notice = $('privacy').textContent;
    expect(notice).toContain('Iryna S.');
    expect(notice).toContain('privacy@bh.example');
    expect(notice).toContain('48');
    expect(notice).not.toMatch(/\{\w+\}/);
    expect($('privacy-link').getAttribute('href')).toBe('https://bh.example/privacy');
    expect($('privacy-link').hidden).toBe(false);
  });

  it('hides the policy link until there is a policy', () => {
    const { $ } = setup({ privacy: { ...PRIVACY, privacyUrl: '' } });
    expect($('privacy-link').hidden).toBe(true);
  });

  it('uses the saved language when there is no ?lang=', () => {
    expect(setup({ storage: memory({ 'bh.landing.locale': 'en' }) }).page.locale()).toBe('en');
  });

  it('works when storage is blocked', () => {
    const blocked = {
      getItem: () => {
        throw new Error('denied');
      },
      setItem: () => {
        throw new Error('denied');
      },
    };
    const { page, $ } = setup({ storage: blocked });
    expect(page.locale()).toBe('uk');
    $('lang').click();
    expect(page.locale()).toBe('en');
  });

  it('works without storage at all', () => {
    const { page, $ } = setup({ storage: null, query: '?lang=en' });
    $('lang').click();
    expect(page.locale()).toBe('uk');
  });

  it('signs up, thanks her and clears the field', async () => {
    const { $, join, submit } = setup();
    $('email').value = 'olena@example.com';
    await submit();
    expect(join).toHaveBeenCalledWith('olena@example.com', 'uk');
    expect($('status').textContent).toBe(texts.uk.joined);
    expect($('email').value).toBe('');
    expect($('email').getAttribute('aria-invalid')).toBe('false');
  });

  it('shows "sending" and blocks a second submit while waiting', async () => {
    let resolve;
    const join = jest.fn(() => new Promise((r) => (resolve = r)));
    const { $, submit, document } = setup({ join });
    $('email').value = 'olena@example.com';
    submit();
    expect($('status').textContent).toBe(texts.uk.sending);
    expect(document.querySelector('button[type=submit]').disabled).toBe(true);
    await submit();
    expect(join).toHaveBeenCalledTimes(1);
    resolve('busy');
    await flush();
    expect($('status').textContent).toBe(texts.uk.busy);
    expect(document.querySelector('button[type=submit]').disabled).toBe(false);
  });

  it('marks an invalid address and keeps it for editing', async () => {
    const { $, submit } = setup({ join: jest.fn().mockResolvedValue('invalid') });
    $('email').value = 'olena@';
    await submit();
    expect($('status').textContent).toBe(texts.uk.invalid);
    expect($('email').getAttribute('aria-invalid')).toBe('true');
    expect($('email').value).toBe('olena@');
  });

  it('translates the current message when the language changes', async () => {
    const { $, submit } = setup({ join: jest.fn().mockResolvedValue('error') });
    $('email').value = 'a@b.io';
    await submit();
    $('lang').click();
    expect($('status').textContent).toBe(texts.en.error);
  });

  it('ignores bots that fill the hidden field', async () => {
    const { $, join, submit } = setup();
    $('email').value = 'bot@spam.io';
    $('website').value = 'http://spam';
    await submit();
    expect(join).not.toHaveBeenCalled();
    expect($('status').textContent).toBe(texts.uk.joined);
  });
});

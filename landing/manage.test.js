import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { JSDOM } from 'jsdom';

import { mountManage } from './manage.js';
import { texts } from './texts.js';

const html = readFileSync(join(__dirname, 'manage.html'), 'utf8');
const TOKEN = 'b'.repeat(64);
const flush = () => new Promise((r) => setTimeout(r, 0));

async function setup({ hash = `#token=${TOKEN}`, confirm = jest.fn().mockResolvedValue('confirmed'), leave = jest.fn().mockResolvedValue('removed'), query = '' } = {}) {
  const { window } = new JSDOM(html);
  const { document } = window;
  const forgetHash = jest.fn();
  const page = mountManage({ document, storage: null, languages: ['uk'], query, hash, forgetHash, confirm, leave });
  await page.ready;
  const $ = (id) => document.getElementById(id);
  return { page, document, $, confirm, leave, forgetHash };
}

it('loads nothing from other sites and is never indexed', () => {
  expect(html).not.toMatch(/(src|href)="(https?:)?\/\//);
  expect(html).toContain('noindex');
  expect(html).toContain('no-referrer');
  for (const key of [...html.matchAll(/data-text="([^"]+)"/g)].map((m) => m[1])) expect(texts.uk).toHaveProperty(key);
});

it('confirms the address from the link and drops the secret from the address bar', async () => {
  const { $, confirm, forgetHash, document } = await setup();
  expect(confirm).toHaveBeenCalledWith(TOKEN);
  expect(forgetHash).toHaveBeenCalled();
  expect($('status').textContent).toBe(texts.uk.confirmed);
  expect($('remove').hidden).toBe(false);
  expect(document.title).toBe(texts.uk.manageTitle);
});

it('says an old or broken link has expired, without calling the server for a malformed one', async () => {
  const bad = await setup({ hash: '#token=nope' });
  expect(bad.confirm).not.toHaveBeenCalled();
  expect(bad.$('status').textContent).toBe(texts.uk.expired);
  expect(bad.$('remove').hidden).toBe(true);

  const old = await setup({ confirm: jest.fn().mockResolvedValue('expired') });
  expect(old.$('status').textContent).toBe(texts.uk.expired);
});

it('shows an error when the server cannot be reached', async () => {
  const { $ } = await setup({ confirm: jest.fn().mockResolvedValue('error') });
  expect($('status').textContent).toBe(texts.uk.manageError);
  expect($('remove').hidden).toBe(true);
});

it('removes the address on request', async () => {
  const { $, leave } = await setup();
  $('remove').click();
  await flush();
  expect(leave).toHaveBeenCalledWith(TOKEN);
  expect($('status').textContent).toBe(texts.uk.removed);
  expect($('remove').hidden).toBe(true);
});

it('keeps the button when removing fails, and ignores double taps', async () => {
  let resolve;
  const leave = jest.fn(() => new Promise((r) => (resolve = r)));
  const { $ } = await setup({ leave });
  $('remove').click();
  $('remove').click();
  expect(leave).toHaveBeenCalledTimes(1);
  resolve('error');
  await flush();
  expect($('status').textContent).toBe(texts.uk.manageError);
  expect($('remove').hidden).toBe(false);
});

it('switches language, keeping the current message', async () => {
  const { $, page } = await setup({ query: '?lang=uk' });
  $('lang').click();
  expect(page.locale()).toBe('en');
  expect($('status').textContent).toBe(texts.en.confirmed);
});

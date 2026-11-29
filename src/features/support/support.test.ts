import { supportEmail, supportMailUrl } from './support';

describe('supportEmail', () => {
  it('uses a valid configured address', () => {
    expect(supportEmail(' help@example.com ')).toBe('help@example.com');
  });

  it('is empty when the address is missing or malformed', () => {
    expect(supportEmail(undefined)).toBeNull();
    expect(supportEmail('')).toBeNull();
    expect(supportEmail('not an email')).toBeNull();
  });
});

it('builds a mailto link with an encoded subject and body', () => {
  expect(supportMailUrl('help@example.com', 'Звернення', 'App 1.0 · ios')).toBe(
    'mailto:help@example.com?subject=%D0%97%D0%B2%D0%B5%D1%80%D0%BD%D0%B5%D0%BD%D0%BD%D1%8F&body=App%201.0%20%C2%B7%20ios',
  );
});

import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it } from 'vitest';

import { AnalyticsService } from '../src/application/analyticsService';
import { AuthService } from '../src/application/authService';
import { ModerationService } from '../src/application/moderationService';
import { PhotoModerationService } from '../src/application/photoModerationService';
import { SignalService } from '../src/application/signalService';
import { AccountLinkService } from '../src/application/accountLinkService';
import type { Language } from '../src/i18n/i18n';
import { App } from '../src/ui/App';
import { FakeAnalyticsGateway, FakeAuthGateway, FakeModerationGateway, FakePhotoGateway, FakeSignalGateway, FakeAccountLinkGateway, makeAccount, makeLink, makePhoto, makeReport, makeSignal } from './fakes';

let moderation: FakeModerationGateway;
let auth: FakeAuthGateway;
let photoGateway: FakePhotoGateway;
let signalGateway: FakeSignalGateway;
let linkGateway: FakeAccountLinkGateway;
let analyticsGateway: FakeAnalyticsGateway;

function renderApp({ signedIn = true, language = 'en' as Language, pageSize = 50 } = {}) {
  if (signedIn) {
    auth.session = { userId: 'admin', email: 'admin@example.org' };
    auth.mfaVerified = true;
  }
  const services = {
    moderation: new ModerationService(moderation, pageSize),
    photos: new PhotoModerationService(photoGateway, pageSize),
    signals: new SignalService(signalGateway, pageSize),
    links: new AccountLinkService(linkGateway, pageSize),
    analytics: new AnalyticsService(analyticsGateway, () => new Date('2026-11-29T12:00:00Z')),
    auth: new AuthService(auth),
  };
  return { user: userEvent.setup(), ...render(<App services={services} initialLanguage={language} />) };
}

beforeEach(() => {
  moderation = new FakeModerationGateway();
  auth = new FakeAuthGateway();
  photoGateway = new FakePhotoGateway();
  signalGateway = new FakeSignalGateway();
  linkGateway = new FakeAccountLinkGateway();
  analyticsGateway = new FakeAnalyticsGateway();
  moderation.accounts.set('user-1', makeAccount());
});

describe('sign-in', () => {
  it('signs an admin in with an emailed code', async () => {
    const { user } = renderApp({ signedIn: false });
    await user.type(await screen.findByLabelText('Email'), 'admin@example.org');
    await user.click(screen.getByRole('button', { name: 'Send code' }));
    expect(await screen.findByText('If admin@example.org belongs to a moderator, a code is on its way.')).toBeInTheDocument();
    await user.type(screen.getByLabelText('Code from the email'), '000000');
    await user.click(screen.getByRole('button', { name: 'Sign in' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('The code is wrong or has expired.');
    await user.clear(screen.getByLabelText('Code from the email'));
    await user.type(screen.getByLabelText('Code from the email'), '123456');
    await user.click(screen.getByRole('button', { name: 'Sign in' }));
    expect(await screen.findByRole('heading', { name: 'Set up a second factor' })).toBeInTheDocument();
    expect(screen.getByRole('img', { name: 'QR code for the authenticator app' })).toBeInTheDocument();
    expect(screen.getByText('Or type the key by hand: JBSWY3DPEHPK3PXP')).toBeInTheDocument();
    await user.type(screen.getByLabelText('Six-digit code'), '111111');
    await user.click(screen.getByRole('button', { name: 'Confirm' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('The code is wrong or has expired.');
    await user.clear(screen.getByLabelText('Six-digit code'));
    await user.type(screen.getByLabelText('Six-digit code'), '654321');
    await user.click(screen.getByRole('button', { name: 'Confirm' }));
    expect(await screen.findByRole('heading', { name: 'Report queue' })).toBeInTheDocument();
  });

  it('shows the same answer for an address that has no account', async () => {
    auth.sendError = 'unexpected';
    const { user } = renderApp({ signedIn: false });
    await user.type(await screen.findByLabelText('Email'), 'someone@example.org');
    await user.click(screen.getByRole('button', { name: 'Send code' }));
    expect(await screen.findByText('If someone@example.org belongs to a moderator, a code is on its way.')).toBeInTheDocument();
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });

  it('asks a returning admin for her authenticator code', async () => {
    auth.session = { userId: 'admin', email: 'admin@example.org' };
    auth.totpFactors.set('admin@example.org', 'factor-7');
    const { user } = renderApp({ signedIn: false });
    expect(await screen.findByRole('heading', { name: 'Authenticator code' })).toBeInTheDocument();
    await user.type(screen.getByLabelText('Six-digit code'), '654321');
    await user.click(screen.getByRole('button', { name: 'Confirm' }));
    expect(await screen.findByRole('heading', { name: 'Report queue' })).toBeInTheDocument();
  });

  it('keeps members out and starts again from the email', async () => {
    const { user } = renderApp({ signedIn: false });
    await user.type(await screen.findByLabelText('Email'), 'member@example.org');
    await user.click(screen.getByRole('button', { name: 'Send code' }));
    await user.type(await screen.findByLabelText('Code from the email'), '123456');
    await user.click(screen.getByRole('button', { name: 'Sign in' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('This account has no access to moderation.');
    expect(screen.getByLabelText('Email')).toBeInTheDocument();
    expect(auth.session).toBeNull();
  });

  it('explains an invalid email and lets her change the address', async () => {
    const { user } = renderApp({ signedIn: false });
    await user.type(await screen.findByLabelText('Email'), 'admin');
    await user.click(screen.getByRole('button', { name: 'Send code' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('Check the email address.');
    await user.clear(screen.getByLabelText('Email'));
    await user.type(screen.getByLabelText('Email'), 'admin@example.org');
    await user.click(screen.getByRole('button', { name: 'Send code' }));
    await user.click(await screen.findByRole('button', { name: 'Use another email' }));
    expect(screen.getByLabelText('Email')).toBeInTheDocument();
  });

  it('signs out', async () => {
    const { user } = renderApp();
    await user.click(await screen.findByRole('button', { name: 'Sign out' }));
    expect(await screen.findByRole('heading', { name: 'Moderator sign-in' })).toBeInTheDocument();
    expect(auth.signOuts).toBe(1);
  });
});

describe('report queue', () => {
  it('shows serious reports first, with the snapshot', async () => {
    moderation.reports = [
      makeReport({ id: 'a', reason: 'fake', createdAt: new Date('2026-11-01') }),
      makeReport({
        id: 'b', reason: 'threat', createdAt: new Date('2026-11-02'), details: 'She threatened me',
        openReportsAgainst: 2, reportedIsSuspended: true,
        snapshot: { displayName: 'Olena', listingTitle: 'Home', listingText: 'About', requestMessage: 'Write me' },
      }),
    ];
    renderApp();
    const cards = await screen.findAllByRole('article');
    expect(within(cards[0]!).getByText('Threats')).toBeInTheDocument();
    expect(within(cards[0]!).getByText('Serious')).toBeInTheDocument();
    expect(within(cards[0]!).getByText('She threatened me')).toBeInTheDocument();
    expect(within(cards[0]!).getByText('Open reports against this account: 2')).toBeInTheDocument();
    expect(within(cards[0]!).getByText('Suspended')).toBeInTheDocument();
    expect(within(cards[0]!).getByText('Write me')).toBeInTheDocument();
    expect(within(cards[1]!).getByText('Fake')).toBeInTheDocument();
  });

  it('shows an empty queue and a deleted account', async () => {
    const { user } = renderApp();
    expect(await screen.findByText('No reports.')).toBeInTheDocument();
    moderation.reports = [makeReport({ status: 'resolved', reportedId: null, reportedDisplayName: null })];
    await user.click(screen.getByRole('tab', { name: 'Closed' }));
    expect(await screen.findByText('Account deleted')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Account' })).not.toBeInTheDocument();
  });

  it('moves a report through review to resolved', async () => {
    moderation.reports = [makeReport({ id: 'r1' })];
    const { user } = renderApp();
    await user.click(await screen.findByRole('button', { name: 'Start review' }));
    expect(await screen.findByText('Reviewing')).toBeInTheDocument();
    await user.type(screen.getByPlaceholderText('Note (optional)'), 'confirmed');
    await user.click(screen.getByRole('button', { name: 'Resolve' }));
    expect(await screen.findByText('No reports.')).toBeInTheDocument();
    expect(moderation.log.map((e) => e.reason)).toEqual(['', 'confirmed']);
  });

  it('shows a decision error', async () => {
    moderation.reports = [makeReport()];
    const { user } = renderApp();
    await user.click(await screen.findByRole('button', { name: 'Dismiss' }));
    await waitFor(() => expect(moderation.calls).toContain('setReportStatus:dismissed'));
    moderation.reports = [makeReport({ id: 'gone' })];
    moderation.failWith = 'network';
    await user.click(screen.getByRole('tab', { name: 'Closed' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('Cannot reach the server.');
  });

  it('loads more pages', async () => {
    moderation.reports = [1, 2, 3].map((d) => makeReport({ id: `r${d}`, createdAt: new Date(`2026-11-0${d}`), details: `report ${d}` }));
    const { user } = renderApp({ pageSize: 2 });
    expect(await screen.findByText('report 2')).toBeInTheDocument();
    expect(screen.queryByText('report 3')).not.toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Load more' }));
    expect(await screen.findByText('report 3')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Load more' })).not.toBeInTheDocument();
  });

  it('reports a decision that the backend refuses', async () => {
    moderation.reports = [makeReport()];
    const { user } = renderApp();
    await screen.findByRole('article');
    moderation.failWith = 'not_admin';
    await user.click(screen.getByRole('button', { name: 'Resolve' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('This account has no access to moderation.');
  });
});

describe('account panel', () => {
  async function openAccount() {
    moderation.reports = [makeReport()];
    const result = renderApp();
    await result.user.click(await screen.findByRole('button', { name: 'Account' }));
    await screen.findByRole('heading', { name: 'Account Olena' });
    return result;
  }

  it('suspends with a reason, then unsuspends', async () => {
    const { user } = await openAccount();
    await user.click(screen.getByRole('button', { name: 'Suspend' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('Give a reason (at least 3 characters).');
    const suspendForm = within(screen.getByRole('form', { name: 'Suspend' }));
    await user.type(suspendForm.getByLabelText('Reason (at least 3 characters)'), 'fake photos');
    await user.click(screen.getByRole('button', { name: 'Suspend' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('Choose the rule the decision rests on.');
    await user.selectOptions(suspendForm.getByLabelText('Rule (the member sees it)'), 'fake_profile');
    await user.type(suspendForm.getByLabelText('What the member is told (the facts)'), 'Your photos are stock images.');
    await user.click(screen.getByRole('button', { name: 'Suspend' }));
    expect(await screen.findByText('Suspended: fake photos')).toBeInTheDocument();
    expect(screen.getByRole('status')).toHaveTextContent('Done.');
    expect(screen.getByText('Blocks that members set stay in place.')).toBeInTheDocument();
    await user.type(within(screen.getByRole('form', { name: 'Unsuspend' })).getByRole('textbox'), 'appeal accepted');
    await user.click(screen.getByRole('button', { name: 'Unsuspend' }));
    expect(await screen.findByText('Active')).toBeInTheDocument();
    expect(moderation.log.map((e) => e.action)).toEqual(['suspend_account', 'unsuspend_account']);
  });

  it('hides and restores the listing', async () => {
    const { user } = await openAccount();
    const hideForm = within(screen.getByRole('form', { name: 'Hide listing' }));
    await user.type(hideForm.getByLabelText('Reason (at least 3 characters)'), 'phone number in text');
    await user.selectOptions(hideForm.getByLabelText('Rule (the member sees it)'), 'commerce');
    await user.type(hideForm.getByLabelText('What the member is told (the facts)'), 'Your listing shows a phone number.');
    await user.click(screen.getByRole('button', { name: 'Hide listing' }));
    expect(await screen.findByText('Listing: Квартира в Києві (hidden)')).toBeInTheDocument();
    const explain = within(screen.getByRole('form', { name: 'Explain the hidden listing to her' }));
    await user.type(explain.getByLabelText('Reason (at least 3 characters)'), 'added the facts');
    await user.selectOptions(explain.getByLabelText('Rule (the member sees it)'), 'commerce');
    await user.type(explain.getByLabelText('What the member is told (the facts)'), 'A phone number in the text.');
    await user.click(screen.getByRole('button', { name: 'Explain the hidden listing to her' }));
    await waitFor(() => expect(moderation.log.map((e) => e.action)).toEqual(['hide_listing', 'explain_hidden_listing']));
    await user.type(within(screen.getByRole('form', { name: 'Restore listing (paused)' })).getByRole('textbox'), 'text fixed');
    await user.click(screen.getByRole('button', { name: 'Restore listing (paused)' }));
    expect(await screen.findByText('Listing: Квартира в Києві (paused)')).toBeInTheDocument();
  });

  it('describes automatic suspensions, admins and accounts without a listing', async () => {
    moderation.accounts.set('user-1', makeAccount({
      displayName: null, isSuspended: true, suspendedReason: 'auto: report r1', isAdmin: true, listing: null,
    }));
    moderation.reports = [makeReport()];
    const { user } = renderApp();
    await user.click(await screen.findByRole('button', { name: 'Account' }));
    expect(await screen.findByRole('heading', { name: 'Account without a name' })).toBeInTheDocument();
    expect(screen.getByText('Suspended: automatically after a report')).toBeInTheDocument();
    expect(screen.getByText('Moderator')).toBeInTheDocument();
    expect(screen.getByText('No listing')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Suspend' })).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Unsuspend' })).toBeInTheDocument();
    const explain = within(screen.getByRole('form', { name: 'Explain the suspension to her' }));
    expect(explain.getByText(/The restriction stays as it is/)).toBeInTheDocument();
    await user.type(explain.getByLabelText('Reason (at least 3 characters)'), 'checked the report');
    await user.selectOptions(explain.getByLabelText('Rule (the member sees it)'), 'harassment');
    await user.type(explain.getByLabelText('What the member is told (the facts)'), 'Repeated insulting messages.');
    await user.click(screen.getByRole('button', { name: 'Explain the suspension to her' }));
    expect(await screen.findByRole('status')).toHaveTextContent('Done.');
    expect(screen.getByText('Suspended: automatically after a report')).toBeInTheDocument();
    expect(moderation.log.map((e) => e.action)).toEqual(['explain_suspension']);
  });

  it('offers no actions on her own account', async () => {
    moderation.accounts.set('user-1', makeAccount({ isSelf: true, isAdmin: true }));
    moderation.reports = [makeReport()];
    const { user } = renderApp();
    await user.click(await screen.findByRole('button', { name: 'Account' }));
    expect(await screen.findByText('This is your own account: no actions are available.')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Suspend' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Hide listing' })).not.toBeInTheDocument();
  });

  it('shows a load error and closes', async () => {
    moderation.reports = [makeReport({ reportedId: 'missing' })];
    const { user } = renderApp();
    await user.click(await screen.findByRole('button', { name: 'Account' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('Account not found.');
    await user.click(screen.getByRole('button', { name: 'Close' }));
    expect(screen.queryByRole('complementary')).not.toBeInTheDocument();
  });
});

describe('audit log and language', () => {
  it('lists actions newest first and pages', async () => {
    moderation.log = [1, 2, 3].map((id) => ({
      id, adminId: id === 1 ? null : 'admin-0001-aaaa', action: 'suspend_account' as const, targetUserId: id === 3 ? null : 'user-0001-bbbb',
      targetListingId: null, targetReportId: null, reason: `reason ${id}`, details: {}, createdAt: new Date('2026-11-28T12:00:00Z'),
    }));
    const { user } = renderApp({ pageSize: 2 });
    await user.click(await screen.findByRole('button', { name: 'Audit log' }));
    const items = await screen.findAllByRole('listitem');
    expect(items[0]).toHaveTextContent('Account suspended');
    expect(items[0]).toHaveTextContent('reason 3');
    expect(items[1]).toHaveTextContent('account user-000');
    await user.click(screen.getByRole('button', { name: 'Load more' }));
    expect(await screen.findByText('reason 1')).toBeInTheDocument();
    expect(screen.getByText(/deleted account/)).toBeInTheDocument();
  });

  it('shows an empty log', async () => {
    const { user } = renderApp();
    await user.click(await screen.findByRole('button', { name: 'Audit log' }));
    expect(await screen.findByText('No actions yet.')).toBeInTheDocument();
  });

  it('switches between Ukrainian and English', async () => {
    const { user } = renderApp({ language: 'uk' });
    expect(await screen.findByRole('heading', { name: 'Черга скарг' })).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'English' }));
    expect(await screen.findByRole('heading', { name: 'Report queue' })).toBeInTheDocument();
  });
});

describe('photo review', () => {
  it('shows flagged duplicates first, side by side, and rejects with a reason', async () => {
    photoGateway.photos = [
      makePhoto({ id: 'p1', path: 'user-1/plain.jpg', createdAt: new Date('2026-11-01') }),
      makePhoto({
        id: 'p2', path: 'user-2/copy.jpg', ownerId: 'user-2', ownerDisplayName: 'Maryna', ownerIsSuspended: true,
        createdAt: new Date('2026-11-03'),
        duplicate: { id: 'p0', bucket: 'profile-photos', path: 'user-1/face.jpg', ownerId: 'user-1', ownerDisplayName: 'Olena', status: 'approved', distance: 2 },
      }),
    ];
    const { user } = renderApp();
    await user.click(await screen.findByRole('button', { name: 'Photos' }));
    const cards = await screen.findAllByRole('article');
    expect(within(cards[0]!).getByText('Near-identical photo')).toBeInTheDocument();
    expect(within(cards[0]!).getByRole('img', { name: 'Uploaded by Maryna' })).toHaveAttribute('src', 'https://storage.test/listing-photos/user-2/copy.jpg?token=x');
    expect(within(cards[0]!).getByRole('img', { name: 'Matches a photo of Olena (approved)' })).toBeInTheDocument();
    expect(within(cards[0]!).getByText('Suspended')).toBeInTheDocument();

    await user.click(within(cards[0]!).getByRole('button', { name: 'Reject' }));
    expect(await within(cards[0]!).findByRole('alert')).toHaveTextContent('Give a reason (at least 3 characters).');
    await user.type(within(cards[0]!).getByPlaceholderText('Reason (required to reject)'), 'stolen photo');
    await user.click(within(cards[0]!).getByRole('button', { name: 'Reject' }));
    await waitFor(() => expect(screen.getAllByRole('article')).toHaveLength(1));
    expect(photoGateway.decisions).toEqual([{ id: 'p2', approve: false, reason: 'stolen photo' }]);
  });

  it('approves a photo and shows when the queue is empty', async () => {
    photoGateway.photos = [makePhoto({ id: 'p1', bucket: 'profile-photos', hashed: false })];
    const { user } = renderApp();
    await user.click(await screen.findByRole('button', { name: 'Photos' }));
    expect(await screen.findByText('Profile photo')).toBeInTheDocument();
    expect(screen.getByText('Checking for duplicates')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Approve' }));
    expect(await screen.findByText('No photos to check.')).toBeInTheDocument();
    expect(photoGateway.decisions).toEqual([{ id: 'p1', approve: true, reason: '' }]);
  });

  it('shows unreadable files, missing links, errors and opens the owner\'s account', async () => {
    photoGateway.photos = [makePhoto({ id: 'p1', hashed: false, hashFailed: true, ownerDisplayName: null })];
    photoGateway.urlFails.add('user-1/a.jpg');
    const { user } = renderApp();
    await user.click(await screen.findByRole('button', { name: 'Photos' }));
    expect(await screen.findByText('The file could not be read')).toBeInTheDocument();
    expect(screen.queryByRole('img')).not.toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Account' }));
    expect(await screen.findByRole('heading', { name: 'Account Olena' })).toBeInTheDocument();
    photoGateway.failWith = 'not_admin';
    await user.click(screen.getByRole('button', { name: 'Approve' }));
    expect(await screen.findByText('This account has no access to moderation.')).toBeInTheDocument();
  });

  it('opens the other account of a duplicate and pages the queue', async () => {
    photoGateway.photos = [1, 2, 3].map((d) => makePhoto({ id: `p${d}`, path: `user-1/${d}.jpg`, createdAt: new Date(`2026-11-0${d}`) }));
    photoGateway.photos.push(makePhoto({
      id: 'p9', path: 'user-2/x.jpg', ownerId: 'user-2',
      duplicate: { id: 'p8', bucket: 'listing-photos', path: 'user-1/y.jpg', ownerId: 'user-1', ownerDisplayName: null, status: 'pending', distance: 0 },
    }));
    const { user } = renderApp({ pageSize: 2 });
    await user.click(await screen.findByRole('button', { name: 'Photos' }));
    expect(await screen.findByText('Same photo on another account')).toBeInTheDocument();
    expect(screen.getAllByRole('article')).toHaveLength(2);
    await user.click(screen.getByRole('button', { name: 'Load more' }));
    await waitFor(() => expect(screen.getAllByRole('article')).toHaveLength(4));
    await user.click(screen.getByRole('button', { name: 'Other account' }));
    expect(await screen.findByRole('heading', { name: 'Account Olena' })).toBeInTheDocument();
  });

  it('shows a queue error', async () => {
    photoGateway.failWith = 'network';
    const { user } = renderApp();
    await user.click(await screen.findByRole('button', { name: 'Photos' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('Cannot reach the server.');
  });
});

describe('navigation', () => {
  it('shows each section once', async () => {
    renderApp();
    const nav = await screen.findByRole('navigation');
    const names = within(nav).getAllByRole('button').map((b) => b.textContent);
    expect(names).toEqual(['Reports', 'Photos', 'Signals', 'Linked accounts', 'Statistics', 'Audit log', 'Sign out']);
  });
});

describe('suspicious behaviour', () => {
  it('describes each signal and confirms one with a reason', async () => {
    const sameText = { recipients: 11, days: 7, message: 'Hello dear, share a home with me' };
    signalGateway.signals = [
      makeSignal({ id: 's1', occurrences: 3, isSuspended: true, createdAt: new Date('2026-11-01') }),
      makeSignal({
        id: 's2', userId: 'user-2', displayName: null, openReports: 2, createdAt: new Date('2026-11-02'),
        evidence: { kind: 'new_account_burst', requests: 3, minutes: 60, accountHours: 2, sameText },
      }),
      makeSignal({
        id: 's3', createdAt: new Date('2026-11-03'),
        evidence: { kind: 'contact_attempt', attempts: 3, hours: 24, message: 'call me 0501234567' },
      }),
      makeSignal({
        id: 's4', createdAt: new Date('2026-11-04'),
        evidence: { kind: 'link_in_text', source: 'request', message: 'photos at https://example.com' },
      }),
      makeSignal({
        id: 's5', createdAt: new Date('2026-11-05'),
        evidence: { kind: 'link_in_text', source: 'listing', message: 'Room · more on www.myflat.pl' },
      }),
      makeSignal({ id: 's6', createdAt: new Date('2026-11-06'), evidence: { kind: 'reports', reporters: 2, days: 30 } }),
    ];
    const { user } = renderApp();
    await user.click(await screen.findByRole('button', { name: 'Signals' }));
    const cards = await screen.findAllByRole('article');
    expect(within(cards[0]!).getByText('Very many requests at once')).toBeInTheDocument();
    expect(within(cards[0]!).getByText('11 requests within 60 minutes.')).toBeInTheDocument();
    expect(within(cards[0]!).getByText('seen 3 times')).toBeInTheDocument();
    expect(within(cards[0]!).getByText('Suspended')).toBeInTheDocument();
    expect(within(cards[0]!).queryByText(/The same message also went/)).not.toBeInTheDocument();
    expect(within(cards[1]!).getByText('An account 2 hours old sent 3 requests within 60 minutes.')).toBeInTheDocument();
    expect(within(cards[1]!).getByText('The same message also went to 11 women within 7 days:')).toBeInTheDocument();
    expect(within(cards[1]!).getByText('Hello dear, share a home with me')).toBeInTheDocument();
    expect(within(cards[1]!).getByText(/open reports: 2/)).toBeInTheDocument();
    expect(within(cards[2]!).getByText('Tries to pass contact details')).toBeInTheDocument();
    expect(within(cards[2]!).getByText('call me 0501234567')).toBeInTheDocument();
    expect(within(cards[3]!).getByText('A link in a request message, blocked by the filter:')).toBeInTheDocument();
    expect(within(cards[3]!).getByText('photos at https://example.com')).toBeInTheDocument();
    expect(within(cards[4]!).getByText('A link in her listing:')).toBeInTheDocument();
    expect(within(cards[5]!).getByText('Reports from 2 different members within 30 days.')).toBeInTheDocument();

    await user.click(within(cards[1]!).getByRole('button', { name: 'Confirm (limit for 30 days)' }));
    expect(await within(cards[1]!).findByRole('alert')).toHaveTextContent('Give a reason (at least 3 characters).');
    await user.type(within(cards[1]!).getByPlaceholderText('Reason (required)'), 'copy-paste spam');
    await user.click(within(cards[1]!).getByRole('button', { name: 'Confirm (limit for 30 days)' }));
    await waitFor(() => expect(screen.getAllByRole('article')).toHaveLength(5));
    expect(signalGateway.decisions).toEqual([{ id: 's2', confirm: true, reason: 'copy-paste spam' }]);
  });

  it('clears a signal, opens the account and shows errors', async () => {
    signalGateway.signals = [makeSignal({ id: 's1' })];
    const { user } = renderApp();
    await user.click(await screen.findByRole('button', { name: 'Signals' }));
    await user.click(await screen.findByRole('button', { name: 'Account' }));
    expect(await screen.findByRole('heading', { name: 'Account Olena' })).toBeInTheDocument();
    await user.type(screen.getByPlaceholderText('Reason (required)'), 'moving to a new city');
    signalGateway.failWith = 'not_admin';
    await user.click(screen.getByRole('button', { name: 'Clear (no limit)' }));
    expect(await screen.findByText('This account has no access to moderation.')).toBeInTheDocument();
    signalGateway.failWith = null;
    await user.click(screen.getByRole('button', { name: 'Clear (no limit)' }));
    expect(await screen.findByText('No open signals.')).toBeInTheDocument();
    expect(signalGateway.decisions).toEqual([{ id: 's1', confirm: false, reason: 'moving to a new city' }]);
  });

  it('pages the queue and shows a queue error', async () => {
    signalGateway.signals = [1, 2, 3].map((d) => makeSignal({ id: `s${d}`, createdAt: new Date(`2026-11-0${d}`) }));
    const { user } = renderApp({ pageSize: 2 });
    await user.click(await screen.findByRole('button', { name: 'Signals' }));
    expect(await screen.findAllByRole('article')).toHaveLength(2);
    await user.click(screen.getByRole('button', { name: 'Load more' }));
    await waitFor(() => expect(screen.getAllByRole('article')).toHaveLength(3));
    signalGateway.failWith = 'network';
    await user.click(screen.getByRole('button', { name: 'Photos' }));
    await user.click(screen.getByRole('button', { name: 'Signals' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('Cannot reach the server.');
  });
});

describe('linked accounts', () => {
  it('shows both accounts and photos, flags possible ban evasion, and confirms with a reason', async () => {
    linkGateway.links = [
      makeLink({
        id: 'l1', occurrences: 2,
        evidence: {
          kind: 'same_photo', distance: 2,
          photo: { bucket: 'profile-photos', path: 'user-2/new.jpg' },
          otherPhoto: { bucket: 'profile-photos', path: 'user-1/old.jpg' },
        },
        accounts: [
          { id: 'user-1', displayName: 'Olena', isSuspended: true, createdAt: new Date('2026-10-01') },
          { id: 'user-2', displayName: null, isSuspended: false, createdAt: new Date('2026-11-01') },
        ],
      }),
      makeLink({ id: 'l2', createdAt: new Date('2026-11-03'), evidence: { kind: 'same_listing_text', length: 120 } }),
      makeLink({ id: 'l3', createdAt: new Date('2026-11-04') }),
    ];
    const { user } = renderApp();
    await user.click(await screen.findByRole('button', { name: 'Linked accounts' }));
    const cards = await screen.findAllByRole('article');
    expect(within(cards[0]!).getByText('Same photo')).toBeInTheDocument();
    expect(within(cards[0]!).getByText('One account is suspended')).toBeInTheDocument();
    expect(within(cards[0]!).getByText('seen 2 times')).toBeInTheDocument();
    expect(within(cards[0]!).getByText('Near-identical photos (2 of 64 bits differ).')).toBeInTheDocument();
    expect(within(cards[0]!).getByRole('img', { name: 'Photo of Olena' }))
      .toHaveAttribute('src', 'https://storage.test/profile-photos/user-1/old.jpg?token=x');
    expect(within(cards[0]!).getByRole('img', { name: 'Photo of without a name' })).toBeInTheDocument();
    expect(within(cards[1]!).getByText('Both listings have the same description (120 characters).')).toBeInTheDocument();
    expect(within(cards[2]!).getByText('Both accounts checked in from the same attested device.')).toBeInTheDocument();
    expect(within(cards[2]!).queryByText('One account is suspended')).not.toBeInTheDocument();

    await user.click(within(cards[0]!).getByRole('button', { name: 'Same person' }));
    expect(await within(cards[0]!).findByRole('alert')).toHaveTextContent('Give a reason (at least 3 characters).');
    await user.type(within(cards[0]!).getByPlaceholderText('Reason (required)'), 'same face, new account');
    await user.click(within(cards[0]!).getByRole('button', { name: 'Same person' }));
    await waitFor(() => expect(screen.getAllByRole('article')).toHaveLength(2));
    expect(linkGateway.decisions).toEqual([{ id: 'l1', samePerson: true, reason: 'same face, new account' }]);
  });

  it('dismisses a link, opens an account, pages and shows errors', async () => {
    linkGateway.links = [1, 2, 3].map((d) => makeLink({ id: `l${d}`, createdAt: new Date(`2026-11-0${d}`) }));
    const { user } = renderApp({ pageSize: 2 });
    await user.click(await screen.findByRole('button', { name: 'Linked accounts' }));
    expect(await screen.findAllByRole('article')).toHaveLength(2);
    await user.click(screen.getByRole('button', { name: 'Load more' }));
    await waitFor(() => expect(screen.getAllByRole('article')).toHaveLength(3));
    const first = screen.getAllByRole('article')[0]!;
    await user.click(within(first).getByRole('button', { name: /^Olena, joined/ }));
    expect(await screen.findByRole('heading', { name: 'Account Olena' })).toBeInTheDocument();
    await user.type(within(first).getByPlaceholderText('Reason (required)'), 'sisters on one phone');
    linkGateway.failWith = 'not_admin';
    await user.click(within(first).getByRole('button', { name: 'Not the same person' }));
    expect(await within(first).findByText('This account has no access to moderation.')).toBeInTheDocument();
    linkGateway.failWith = null;
    await user.click(within(first).getByRole('button', { name: 'Not the same person' }));
    await waitFor(() => expect(linkGateway.decisions).toEqual([{ id: 'l1', samePerson: false, reason: 'sisters on one phone' }]));
    linkGateway.failWith = 'network';
    await user.click(screen.getByRole('button', { name: 'Photos' }));
    await user.click(screen.getByRole('button', { name: 'Linked accounts' }));
    expect(await screen.findByText('Cannot reach the server. Try again.')).toBeInTheDocument();
  });
});

describe('statistics', () => {
  it('shows totals, rates and a row per day, and switches the period', async () => {
    analyticsGateway.rows = [
      { day: '2026-11-29', metric: 'request_sent', count: 4 },
      { day: '2026-11-29', metric: 'request_accepted', count: 1 },
      { day: '2026-11-28', metric: 'request_sent', count: 4 },
      { day: '2026-11-28', metric: 'sign_up', count: 3 },
      { day: '2026-11-01', metric: 'sign_up', count: 10 },
    ];
    const { user } = renderApp();
    await user.click(await screen.findByRole('button', { name: 'Statistics' }));
    expect(await screen.findByRole('heading', { name: 'Statistics' })).toBeInTheDocument();
    expect(analyticsGateway.calls.at(-1)).toEqual({ from: '2026-10-31', to: '2026-11-29' });
    const signUps = await screen.findByText('Sign-ups', { selector: 'dt' });
    expect(signUps.nextElementSibling).toHaveTextContent('13');
    expect(screen.getByText(/13% of requests accepted/)).toBeInTheDocument();
    expect(screen.getByText(/No meetings yet/)).toBeInTheDocument();
    expect(screen.getAllByRole('row')).toHaveLength(31);
    expect(within(screen.getAllByRole('row')[1]!).getByRole('rowheader')).toHaveTextContent('2026-11-29');

    await user.click(screen.getByRole('button', { name: 'Last 7 days' }));
    await waitFor(() => expect(screen.getAllByRole('row')).toHaveLength(8));
    expect(analyticsGateway.calls.at(-1)).toEqual({ from: '2026-11-23', to: '2026-11-29' });
    expect(screen.getByText('Sign-ups', { selector: 'dt' }).nextElementSibling).toHaveTextContent('3');
  });

  it('shows an error', async () => {
    analyticsGateway.failWith = 'not_admin';
    const { user } = renderApp();
    await user.click(await screen.findByRole('button', { name: 'Statistics' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('This account has no access to moderation.');
  });
});

import { act, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { AnalyticsService } from '../src/application/analyticsService';
import { AuthService } from '../src/application/authService';
import { ModerationService } from '../src/application/moderationService';
import { PhotoModerationService } from '../src/application/photoModerationService';
import { SignalService } from '../src/application/signalService';
import { AccountLinkService } from '../src/application/accountLinkService';
import { App, IDLE_SIGN_OUT_MS } from '../src/ui/App';
import { FakeAnalyticsGateway, FakeAuthGateway, FakeModerationGateway, FakePhotoGateway, FakeSignalGateway, FakeAccountLinkGateway } from './fakes';

describe('idle sign-out', () => {
  beforeEach(() => vi.useFakeTimers({ shouldAdvanceTime: true }));
  afterEach(() => vi.useRealTimers());

  it('signs the moderator out after 30 minutes without activity, and activity resets the timer', async () => {
    const auth = new FakeAuthGateway();
    auth.session = { userId: 'admin', email: 'admin@example.org' };
    auth.mfaVerified = true;
    const services = {
      moderation: new ModerationService(new FakeModerationGateway()),
      photos: new PhotoModerationService(new FakePhotoGateway()),
      signals: new SignalService(new FakeSignalGateway()),
      links: new AccountLinkService(new FakeAccountLinkGateway()),
      analytics: new AnalyticsService(new FakeAnalyticsGateway()),
      auth: new AuthService(auth),
    };
    render(<App services={services} initialLanguage="en" />);
    expect(await screen.findByRole('heading', { name: 'Report queue' })).toBeInTheDocument();

    await act(async () => { vi.advanceTimersByTime(IDLE_SIGN_OUT_MS - 1000); });
    fireEvent.keyDown(window);
    await act(async () => { vi.advanceTimersByTime(IDLE_SIGN_OUT_MS - 1000); });
    expect(screen.getByRole('heading', { name: 'Report queue' })).toBeInTheDocument();

    await act(async () => { vi.advanceTimersByTime(2000); });
    expect(await screen.findByText('You were signed out after 30 minutes without activity.')).toBeInTheDocument();
    expect(auth.signOuts).toBe(1);
  });
});

// Composition root: the only place that knows about Supabase and the browser environment.
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';

import { AccountLinkService } from './application/accountLinkService';
import { AnalyticsService } from './application/analyticsService';
import { AuthService } from './application/authService';
import { ModerationService } from './application/moderationService';
import { PhotoModerationService } from './application/photoModerationService';
import { SignalService } from './application/signalService';
import { detectLanguage } from './i18n/i18n';
import { SupabaseAccountLinkGateway } from './infrastructure/supabaseAccountLinkGateway';
import { SupabaseAnalyticsGateway } from './infrastructure/supabaseAnalyticsGateway';
import { SupabaseAuthGateway } from './infrastructure/supabaseAuthGateway';
import { createSupabasePorts } from './infrastructure/supabaseClient';
import { SupabaseModerationGateway } from './infrastructure/supabaseModerationGateway';
import { SupabasePhotoGateway } from './infrastructure/supabasePhotoGateway';
import { SupabaseSignalGateway } from './infrastructure/supabaseSignalGateway';
import { App } from './ui/App';
import './ui/styles.css';

const ports = createSupabasePorts(import.meta.env.VITE_SUPABASE_URL, import.meta.env.VITE_SUPABASE_ANON_KEY);
const services = {
  moderation: new ModerationService(new SupabaseModerationGateway(ports.rpc)),
  photos: new PhotoModerationService(new SupabasePhotoGateway(ports.rpc, ports.storage)),
  signals: new SignalService(new SupabaseSignalGateway(ports.rpc)),
  links: new AccountLinkService(new SupabaseAccountLinkGateway(ports.rpc)),
  analytics: new AnalyticsService(new SupabaseAnalyticsGateway(ports.rpc)),
  auth: new AuthService(new SupabaseAuthGateway(ports.auth, ports.rpc)),
};

const root = document.getElementById('root');
if (!root) throw new Error('#root is missing from index.html');

createRoot(root).render(
  <StrictMode>
    <App services={services} initialLanguage={detectLanguage(navigator.languages)} />
  </StrictMode>,
);

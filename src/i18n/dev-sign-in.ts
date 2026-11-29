import { messages } from './messages';

// Shown only in development builds against a local Supabase (src/features/auth/domain/dev-sign-in.ts).
export const devSignIn = messages({
  uk: {
    title: 'Тестовий акаунт (лише локальна збірка)',
    hint: 'Акаунти з supabase/seed.sql, наприклад member@local.test. У збірках для магазинів цієї форми немає.',
    email: 'Email',
    password: 'Пароль',
    signIn: 'Увійти з паролем',
    failed: 'Не вдалося увійти. Перевірте email, пароль і чи запущено локальний Supabase.',
  },
  en: {
    title: 'Test account (local build only)',
    hint: 'Accounts from supabase/seed.sql, such as member@local.test. Store builds do not have this form.',
    email: 'Email',
    password: 'Password',
    signIn: 'Sign in with password',
    failed: 'Could not sign in. Check the email, the password and that the local Supabase is running.',
  },
});

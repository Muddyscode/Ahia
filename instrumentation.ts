/** Runs once when the site starts. */
export async function register() {
  if (process.env.NEXT_RUNTIME !== 'nodejs') return;
  const shared = globalThis as { ahiaStarted?: boolean };
  if (shared.ahiaStarted) return;
  shared.ahiaStarted = true;
  const { SHOPS_OPEN } = await import('./lib/env');
  if (!SHOPS_OPEN) return;
  // Alerts and the end-of-day report.
  const { tellOwners } = await import('./lib/owner/news');
  setInterval(() => void tellOwners().catch((e) => console.error('Owner news:', e instanceof Error ? e.message : e)), 20_000);
  if (!process.env.TELEGRAM_BOT_TOKEN || process.env.TELEGRAM_WEBHOOK_SECRET) return;
  const { keepAsking } = await import('./lib/telegram');
  void keepAsking();
}

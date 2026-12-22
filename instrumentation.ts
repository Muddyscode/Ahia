/** Runs once when the site starts. */
export async function register() {
  if (process.env.NEXT_RUNTIME !== 'nodejs' || !process.env.TELEGRAM_BOT_TOKEN || process.env.TELEGRAM_WEBHOOK_SECRET) return;
  const shared = globalThis as { ahiaAsking?: boolean };
  if (shared.ahiaAsking) return;
  shared.ahiaAsking = true;
  const { keepAsking } = await import('./lib/telegram');
  void keepAsking();
}

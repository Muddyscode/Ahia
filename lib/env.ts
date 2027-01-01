/** Test mode uses the built-in database, shows sign-in codes on screen and allows pretend sales. Never set it on a live site. */
export const TEST_MODE = process.env.AHIA_TEST === '1';
/** Shops can sign up only when there is somewhere to keep them. */
export const SHOPS_OPEN = TEST_MODE || Boolean(process.env.DATABASE_URL);
/** The public address of this site, such as https://ahia.ng. The checkout page opens from it. Without one, buyers settle delivery in the chat. */
export const SITE_URL = (process.env.SITE_URL ?? '').trim().replace(/\/+$/, '');
/** Telegram opens only pages with https. The seller's own practice chat is on the site already. */
export const checkoutOn = (app: string) => (app === 'try' ? SITE_URL !== '' : SITE_URL.startsWith('https://'));
/** Phone numbers, as +234..., that may see the admin pages. */
export const ADMIN_PHONES = (process.env.ADMIN_PHONES ?? '').split(',').map((s) => s.trim()).filter(Boolean);

/** Test mode uses the built-in database, shows sign-in codes on screen and allows pretend sales. Never set it on a live site. */
export const TEST_MODE = process.env.AHIA_TEST === '1';
/** Shops can sign up only when there is somewhere to keep them. */
export const SHOPS_OPEN = TEST_MODE || Boolean(process.env.DATABASE_URL);
/** Phone numbers, as +234..., that may see the admin pages. */
export const ADMIN_PHONES = (process.env.ADMIN_PHONES ?? '').split(',').map((s) => s.trim()).filter(Boolean);
/** Where the site lives, for links sent into chats. No slash at the end. */
export const SITE_URL = (process.env.SITE_URL || 'http://localhost:3000').replace(/\/$/, '');
/** Whether others can open the site. Bachs and Telegram refuse links to a laptop. */
export const SITE_PUBLIC = /^https:\/\/(?!localhost|127\.|\[)[^/]+\.[^/]+/.test(SITE_URL);

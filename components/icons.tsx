import { siInstagram, siTelegram, siTiktok, siWhatsapp } from 'simple-icons';

const PATHS = {
  arrow: 'M5 12h14M13 6l6 6-6 6',
  x: 'M6 6l12 12M18 6 6 18',
  tick: 'M5 12.5l4.5 4.5L19 7.5',
  plus: 'M12 5v14M5 12h14',
  box: 'M4 8l8-4 8 4v8l-8 4-8-4zM4 8l8 4 8-4M12 12v8',
  price: 'M4 4h8l8 8-8 8-8-8zM9.5 8.5a1 1 0 1 1-2 0 1 1 0 0 1 2 0',
  bike: 'M9 16a3 3 0 1 1-6 0 3 3 0 0 1 6 0M21 16a3 3 0 1 1-6 0 3 3 0 0 1 6 0M6 16l4-7h5l3 7M14 6h2l1 4',
  money: 'M3 6h18v12H3zM9.5 15V9l5 6V9M8 11h8M8 13h8',
  chat: 'M4 5h16v11H11l-5 4v-4H4zM8 9.5h8M8 12.5h5',
  gift: 'M4 10h16v10H4zM12 10v10M12 10c-6 0-5-6-2-5 1 .4 2 3 2 5zM12 10c6 0 5-6 2-5-1 .4-2 3-2 5z',
  back: 'M4 9h10a5 5 0 0 1 0 10H8M8 5 4 9l4 4',
  horn: 'M4 10v4h4l9 5V5l-9 5zM20 10v4',
} as const;
export type IconName = keyof typeof PATHS;

export function Icon({ name, size }: { name: IconName; size?: number }) {
  return (
    <svg className="ic" viewBox="0 0 24 24" aria-hidden="true" style={size ? { width: size, height: size } : undefined}>
      <path d={PATHS[name]} />
    </svg>
  );
}

const APPS = { wa: siWhatsapp, tg: siTelegram, ig: siInstagram, tt: siTiktok } as const;
export type AppKey = keyof typeof APPS;

export function AppIcon({ app, size = 21 }: { app: AppKey; size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="currentColor" aria-hidden="true" style={{ flex: 'none' }}>
      <path d={APPS[app].path} />
    </svg>
  );
}

/** The mark: a block letter A whose middle is a shop doorway. */
export const MARK = 'M5 45V3h38v42H30V34H18v11zM18 13v11h12V13z';
export function Mark() {
  return (
    <svg viewBox="0 0 48 48" aria-hidden="true">
      <path fill="currentColor" fillRule="evenodd" d={MARK} />
    </svg>
  );
}

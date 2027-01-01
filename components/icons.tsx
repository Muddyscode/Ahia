import { siFacebook, siInstagram, siTelegram, siTiktok, siWhatsapp } from 'simple-icons';

const PATHS = {
  left: 'M15 5l-7 7 7 7',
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
  home: 'M5 20V11a7 7 0 0 1 14 0v9zM10 20v-5h4v5',
  shop: 'M6 8h12l1 12H5zM9 11V7a3 3 0 0 1 6 0v4',
  sun: 'M16 12a4 4 0 1 1-8 0 4 4 0 0 1 8 0M12 3v2M12 19v2M3 12h2M19 12h2M5.6 5.6 7 7M17 17l1.4 1.4M18.4 5.6 17 7M7 17l-1.4 1.4',
  moon: 'M20 14.5A8 8 0 0 1 9.5 4 8 8 0 1 0 20 14.5z',
  more: 'M4 7h16M4 12h16M4 17h16',
  minus: 'M6 12h12',
  shield: 'M12 3l8 3v6c0 5-4 8-8 9-4-1-8-4-8-9V6zM8.5 12l2.5 2.5L15.5 10',
  link: 'M10 14a4 4 0 0 0 6 0l3-3a4 4 0 0 0-6-6l-1 1M14 10a4 4 0 0 0-6 0l-3 3a4 4 0 0 0 6 6l1-1',
  chart: 'M4 20h16M6 20v-6h3v6M11 20V9h3v11M16 20V4h3v16',
  cam: 'M3 8h4l2-3h6l2 3h4v11H3zM15.5 13a3.5 3.5 0 1 1-7 0 3.5 3.5 0 0 1 7 0',
  user: 'M16 8a4 4 0 1 1-8 0 4 4 0 0 1 8 0M4 20a8 8 0 0 1 16 0',
  horn: 'M4 10v4h4l9 5V5l-9 5zM20 10v4',
} as const;
export type IconName = keyof typeof PATHS;

export function Icon({ name, size }: { name: IconName; size?: number }) {
  return (
    <svg className="ic" viewBox="0 0 24 24" aria-hidden="true" style={size !== undefined ? { width: size, height: size } : undefined}>
      <path d={PATHS[name]} />
    </svg>
  );
}

const APPS = { wa: siWhatsapp, tg: siTelegram, ig: siInstagram, tt: siTiktok, fb: siFacebook } as const;
export type AppName = keyof typeof APPS;
/** The apps a shop can already be set up with. */
export type AppKey = Exclude<AppName, 'fb'>;

export function AppIcon({ app, size = 21 }: { app: AppName; size?: number }) {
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

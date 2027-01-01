/** The hour in Lagos, from 0 to 23. */
export const hourInLagos = (at = new Date()) => Number(new Intl.DateTimeFormat('en-GB', { hour: '2-digit', hourCycle: 'h23', timeZone: 'Africa/Lagos' }).format(at));
/** Nobody wants a shop's first word in the middle of the night. */
export const awake = (from: number, until: number, at = new Date()) => hourInLagos(at) >= from && hourInLagos(at) < until;

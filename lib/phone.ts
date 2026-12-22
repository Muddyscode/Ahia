/** Turns 0803 555 0142, 803 555 0142 or +234 803 555 0142 into +2348035550142. Null when it is not a Nigerian mobile number. */
export function readPhone(text: string): string | null {
  const digits = text.replace(/\D/g, '').replace(/^(234|0)/, '').replace(/^0/, '');
  return /^[789]\d{9}$/.test(digits) ? '+234' + digits : null;
}

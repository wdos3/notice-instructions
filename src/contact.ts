import type { Analysis } from '../shared/schema';

export function safeContactLink(
  kind: keyof Analysis['contact'],
  value: string,
): string | null {
  if (kind === 'website') {
    try {
      const url = new URL(value);
      return ['http:', 'https:'].includes(url.protocol) &&
        !url.username &&
        !url.password
        ? url.href
        : null;
    } catch {
      return null;
    }
  }
  if (
    kind === 'email' &&
    /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value) &&
    !/[<>"?#]/.test(value)
  )
    return `mailto:${value}`;
  if (
    kind === 'phone' &&
    /^\+?[\d\s().-]+$/.test(value) &&
    value.replace(/\D/g, '').length >= 5
  )
    return `tel:${value.replace(/[^\d+]/g, '')}`;
  return null;
}

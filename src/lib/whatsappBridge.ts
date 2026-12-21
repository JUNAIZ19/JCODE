/**
 * Normalize a phone number into digits suitable for https://wa.me/<digits>.
 * Strips formatting characters, handles leading international "00" prefix,
 * and returns an empty string if the result is outside E.164 bounds (7-15 digits).
 */
export function normalizeWhatsAppPhone(raw?: string | null): string {
  if (!raw) return '';
  let digits = raw.replace(/\D+/g, '');
  if (digits.startsWith('00') && digits.length > 2) {
    digits = digits.slice(2);
  }
  if (digits.length < 7 || digits.length > 15) {
    return '';
  }
  return digits;
}

/**
 * Prefer the phone number saved on the user's contact entry over the peer's
 * public profile phone number.
 */
export function resolveContactWhatsAppPhone(
  savedPhone?: string | null,
  peerPhone?: string | null
): string {
  return normalizeWhatsAppPhone(savedPhone) || normalizeWhatsAppPhone(peerPhone);
}

/**
 * Build a safe https://wa.me/<digits> URL with optional pre-filled message text.
 * Returns null if no valid phone number is provided.
 */
export function buildWhatsAppChatUrl(
  phone?: string | null,
  message?: string | null
): string | null {
  const digits = normalizeWhatsAppPhone(phone);
  if (!digits) return null;
  const trimmed = (message || '').trim().slice(0, 2000);
  if (!trimmed) {
    return `https://wa.me/${digits}`;
  }
  return `https://wa.me/${digits}?text=${encodeURIComponent(trimmed)}`;
}

/** A mixed reading is supported only when every reported source language is enabled. */
export function isSupportedLanguage(
  detected: string | null,
  enabled: readonly string[],
): boolean {
  if (detected === null) return true;
  const supported = new Set(enabled.map((code) => code.trim().toLowerCase()));
  const codes = detected
    .split(/[,/+&]|\s+and\s+/iu)
    .map((code) => code.trim().toLowerCase());
  return codes.every((code) => code.length > 0 && supported.has(code));
}

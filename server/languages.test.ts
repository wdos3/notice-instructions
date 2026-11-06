import { describe, expect, it } from 'vitest';
import { isSupportedLanguage } from './languages';

describe('enabled source languages', () => {
  it.each([
    null,
    'ko',
    'en',
    ' KO ',
    'ko,en',
    'ko / en',
    'en+ko',
    'ko & en',
    'ko and en',
  ])('accepts supported single or mixed codes: %j', (detected) => {
    expect(isSupportedLanguage(detected, ['ko', 'en'])).toBe(true);
  });
  it.each([
    'ja',
    'ko,ja',
    'ko/en/ja',
    'mixed',
    'Korean',
    '',
    ',ko',
    'ko/',
    'ko,,en',
  ])('rejects unsupported or ambiguous source labels: %j', (detected) => {
    expect(isSupportedLanguage(detected, ['ko', 'en'])).toBe(false);
  });
  it('honors configured restrictions instead of enabling every bilingual notice', () => {
    expect(isSupportedLanguage('ko/en', ['ko'])).toBe(false);
    expect(isSupportedLanguage('ja', ['ja'])).toBe(true);
    expect(isSupportedLanguage(' KO ', [' KO '])).toBe(true);
    expect(isSupportedLanguage('and', ['and'])).toBe(true);
    expect(isSupportedLanguage('and,ko', ['and', 'ko'])).toBe(true);
  });
});

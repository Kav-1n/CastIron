import { describe, expect, it } from 'vitest';
import fc from 'fast-check';
import { normalizeSearchText, tokenizeSearchText } from './index.ts';

describe('normalizeSearchText', () => {
  it('returns empty string for empty or punctuation-only input', () => {
    expect(normalizeSearchText('')).toBe('');
    expect(normalizeSearchText('   \t\r\n  ')).toBe('');
    expect(normalizeSearchText('--- ... / ( ) ! ?')).toBe('');
  });

  it('applies NFKD, strips diacritics and folds Latin ligatures/strokes', () => {
    expect(normalizeSearchText('Crème brûlée')).toBe('creme brulee');
    expect(normalizeSearchText('Cafe\u0301 au lait')).toBe('cafe au lait');
    expect(normalizeSearchText('Jalapeño peppers, raw')).toBe('jalapeno peppers raw');
    expect(normalizeSearchText('Bœuf bourguignon')).toBe('boeuf bourguignon');
    expect(normalizeSearchText('Smørrebrød & Weißwurst')).toBe(
      'smorrebrod weiswurst'.replace('weiswurst', 'weisswurst'),
    );
    expect(normalizeSearchText('Smørrebrød & Weißwurst')).toBe('smorrebrod weisswurst');
    expect(normalizeSearchText('Æbleskiver, kiełbasa, phở bò, bánh mì thịt')).toBe(
      'aebleskiver kielbasa pho bo banh mi thit',
    );
    expect(normalizeSearchText('Íslenskt skyr með bláberjum & þorskur')).toBe(
      'islenskt skyr med blaberjum thorskur',
    );
  });

  it('expands NFKD compatibility forms (ligatures, fractions, fullwidth)', () => {
    expect(normalizeSearchText('Beef ﬁllet, ½ lb')).toBe('beef fillet 1 2 lb');
    expect(normalizeSearchText('Milk, 1/2% fat')).toBe('milk 1 2 fat');
    expect(normalizeSearchText('Ｐｒｏｔｅｉｎ　２５ｇ')).toBe('protein 25g');
  });

  it('removes intra-word apostrophes while folding surrounding punctuation and whitespace', () => {
    expect(normalizeSearchText("McDonald's Egg McMuffin")).toBe('mcdonalds egg mcmuffin');
    expect(normalizeSearchText('McDonald\u2019s Egg McMuffin')).toBe('mcdonalds egg mcmuffin');
    expect(normalizeSearchText("Baker's unsweetened chocolate")).toBe(
      'bakers unsweetened chocolate',
    );
    expect(normalizeSearchText("'quoted'  words")).toBe('quoted words');
  });

  it('collapses USDA-style punctuation differences for deduplication', () => {
    const a = normalizeSearchText(
      'Chicken, broilers or fryers, breast, meat only, cooked, roasted',
    );
    const b = normalizeSearchText(
      '  CHICKEN - Broilers or Fryers; Breast (meat only), cooked / roasted  ',
    );
    expect(a).toBe('chicken broilers or fryers breast meat only cooked roasted');
    expect(b).toBe(a);
  });

  it('is idempotent and produces clean single-space-separated tokens for arbitrary strings', () => {
    fc.assert(
      fc.property(fc.string(), (input) => {
        const once = normalizeSearchText(input);
        const twice = normalizeSearchText(once);
        expect(twice).toBe(once);
        expect(once.startsWith(' ')).toBe(false);
        expect(once.endsWith(' ')).toBe(false);
        expect(once.includes('  ')).toBe(false);
      }),
    );
  });
});

describe('tokenizeSearchText', () => {
  it('returns an empty array when input has no alphanumeric tokens', () => {
    expect(tokenizeSearchText('')).toEqual([]);
    expect(tokenizeSearchText(' --- ')).toEqual([]);
  });

  it('splits normalized text into tokens', () => {
    expect(tokenizeSearchText('Greek Yogurt, Nonfat (0%)')).toEqual([
      'greek',
      'yogurt',
      'nonfat',
      '0',
    ]);
  });
});

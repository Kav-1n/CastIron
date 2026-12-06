import { describe, expect, it } from 'vitest';
import fc from 'fast-check';
import { normalizeSearchText, tokenizeSearchText } from './index.ts';

describe('normalizeSearchText', () => {
  it('returns empty string for empty, punctuation-only or stray-mark-only input', () => {
    expect(normalizeSearchText('')).toBe('');
    expect(normalizeSearchText('   \t\r\n  ')).toBe('');
    expect(normalizeSearchText('--- ... / ( ) ! ? .')).toBe('');
    expect(normalizeSearchText('\u0301\u0308')).toBe('');
  });

  it('strips diacritics on Latin, Greek and Cyrillic and folds dotless i and ligatures', () => {
    expect(normalizeSearchText('Crème brûlée')).toBe('creme brulee');
    expect(normalizeSearchText('Cafe\u0301 au lait')).toBe('cafe au lait');
    expect(normalizeSearchText('Jalapeño peppers, raw')).toBe('jalapeno peppers raw');
    expect(normalizeSearchText('Bœuf bourguignon')).toBe('boeuf bourguignon');
    expect(normalizeSearchText('Smørrebrød & Weißwurst')).toBe('smorrebrod weisswurst');
    expect(normalizeSearchText('Æbleskiver, kiełbasa, phở bò, bánh mì thịt')).toBe(
      'aebleskiver kielbasa pho bo banh mi thit',
    );
    expect(normalizeSearchText('Íslenskt skyr með bláberjum & þorskur')).toBe(
      'islenskt skyr med blaberjum thorskur',
    );
    // Turkish dotless i (`ı`) and dotted capital I (`İ`)
    expect(normalizeSearchText('Süzme Yoğurt, Fıstık & İncir')).toBe('suzme yogurt fistik incir');
    // Greek tonos/dialytika and Cyrillic yo (`ё` -> `е`)
    expect(normalizeSearchText('Γιαούρτι πλήρες & мёд')).toBe('γιαουρτι πληρες мед');
  });

  it('preserves combining vowel, tone and voicing marks in non-LGC scripts (Japanese, Devanagari, Thai)', () => {
    // Japanese dakuten/handakuten (`が` != `か`, `ぱ` != `は`)
    expect(normalizeSearchText('しょうが焼き パスタ')).toBe(
      'しょうか焼き ハスタ'.replace('しょうか', 'しょうが').replace('ハスタ', 'パスタ'),
    );
    expect(normalizeSearchText('が')).toBe('が');
    expect(normalizeSearchText('か\u3099')).toBe('が');
    expect(normalizeSearchText('が')).not.toBe(normalizeSearchText('か'));

    // Devanagari vowel signs & virama (`कि`, `नमस्ते`)
    expect(normalizeSearchText('कि')).toBe('कि');
    expect(normalizeSearchText('कि')).not.toBe(normalizeSearchText('क'));
    expect(normalizeSearchText('नमस्ते')).toBe('नमस्ते');

    // Thai vowel & tone marks (`ไก่`)
    expect(normalizeSearchText('ข้าวมันไก่')).toBe('ข้าวมันไก่');
    expect(normalizeSearchText('ไก่')).toBe('ไก่');
    expect(normalizeSearchText('ไก่')).not.toBe('ไก');
  });

  it('keeps decimal numbers as single tokens while stripping non-decimal periods', () => {
    expect(normalizeSearchText('1.5')).toBe('1.5');
    expect(tokenizeSearchText('1.5')).toEqual(['1.5']);
    expect(normalizeSearchText('Milk, 3.25% milkfat')).toBe('milk 3.25 milkfat');
    expect(tokenizeSearchText('2% milk, 1.5 cups')).toEqual(['2', 'milk', '1.5', 'cups']);
    expect(normalizeSearchText('.5 .. 5. 1..5 a.b')).toBe('5 5 1 5 a b');
    expect(normalizeSearchText('Ｐｒｏｔｅｉｎ　１．５ｇ')).toBe('protein 1.5g');
    expect(normalizeSearchText('Beef ﬁllet, ½ lb')).toBe('beef fillet 1 2 lb');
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

  it('is idempotent across arbitrary ASCII and full-Unicode grapheme strings', () => {
    fc.assert(
      fc.property(fc.string({ unit: 'grapheme' }), (input) => {
        const once = normalizeSearchText(input);
        const twice = normalizeSearchText(once);
        expect(twice).toBe(once);
        expect(once.startsWith(' ')).toBe(false);
        expect(once.endsWith(' ')).toBe(false);
        expect(once.includes('  ')).toBe(false);
      }),
      { numRuns: 2000 },
    );
  });
});

describe('tokenizeSearchText', () => {
  it('returns an empty array when input has no alphanumeric tokens', () => {
    expect(tokenizeSearchText('')).toEqual([]);
    expect(tokenizeSearchText(' --- ')).toEqual([]);
  });

  it('splits normalized text into tokens and preserves decimals', () => {
    expect(tokenizeSearchText('Greek Yogurt, 2% (1.5 cups)')).toEqual([
      'greek',
      'yogurt',
      '2',
      '1.5',
      'cups',
    ]);
  });
});

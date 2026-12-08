import fc from 'fast-check';
import { describe, expect, expectTypeOf, it } from 'vitest';
import {
  ASK_AI_PROMPT,
  ASK_AI_PROMPT_VERSION,
  ASK_AI_REPLY_MAX,
  extractAssistantFoodLines,
  parseFoodLines,
  type AssistantFoodLine,
  type AssistantReplyResult,
  type FoodLine,
} from './index.ts';
import { UNIT_TABLE_FOR_TESTS } from './assistant-reply.ts';

// Compile-time check: an extracted line is a FoodLine, so B5a's review takes it as is.
expectTypeOf<AssistantFoodLine>().toExtend<FoodLine>();

function fenced(...lines: string[]): string {
  return ['```text', ...lines, '```'].join('\n');
}

function ok(result: AssistantReplyResult): Extract<AssistantReplyResult, { ok: true }> {
  if (!result.ok) throw new Error(`expected ok, got ${result.error}`);
  return result;
}

function failed(result: AssistantReplyResult): Extract<AssistantReplyResult, { ok: false }> {
  if (result.ok) throw new Error('expected an error');
  return result;
}

function lines(reply: string, options?: Parameters<typeof extractAssistantFoodLines>[1]): string[] {
  return ok(extractAssistantFoodLines(reply, options)).items.map((item) => item.line);
}

describe('prompt constants', () => {
  it('[FD-11] has version 1, a 10,000-character limit and no carriage return, curly quote or final newline', () => {
    expect(ASK_AI_PROMPT_VERSION).toBe(1);
    expect(ASK_AI_REPLY_MAX).toBe(10_000);
    expect(ASK_AI_PROMPT).not.toContain('\r');
    expect(ASK_AI_PROMPT).not.toMatch(/[\u2018\u2019\u201c\u201d]/u);
    expect(ASK_AI_PROMPT.endsWith('\n')).toBe(false);
    expect(ASK_AI_PROMPT.split('\n')[0]).toBe(
      'List every food and drink in this photo for my food diary.',
    );
  });
});

describe('golden examples (decision 9)', () => {
  const items: [string, string, ('.' | ',')?][] = [
    ['- **Grilled chicken breast** – ~150 g', '150 g Grilled chicken breast'],
    ['Olive oil – ~10 ml (about 2 tsp)', '10 ml Olive oil'],
    ['Rice: 1 cup (about 160 g)', '160 g Rice'],
    ['Ribeye steak – 8 oz (227 g)', '227 g Ribeye steak'],
    ['2 large eggs – 100 g', '100 g eggs'],
    ['Chicken 150 g (31 g protein, 165 kcal)', '150 g Chicken'],
    ['150-180g chicken', '165 g chicken'],
    ['1 lb 2 oz brisket', '510 g brisket'],
    ['12 fl oz cola', '355 ml cola'],
    ['200 g of rice', '200 g rice'],
    ['2% milk – 250 ml', '250 ml 2% milk'],
    ['1 medium banana – 118 g', '118 g banana'],
    ['30 g protein powder', '30 g protein powder'],
    ['| Steamed broccoli | 85 g |', '85 g Steamed broccoli'],
    ['1,5 l water', '1500 ml water', ','],
  ];

  it.each(items)('[FD-11] %s gives %s', (input, line, separator) => {
    const result = ok(
      extractAssistantFoodLines(fenced(input), separator ? { decimalSeparator: separator } : {}),
    );
    expect(result.items.map((item) => item.line)).toEqual([line]);
    expect(result.items[0]?.replyLine).toBe(input);
    expect(result.usedCodeBlock).toBe(true);
    expect(result.skipped).toEqual([]);
  });

  const skippedLines: [string, string, 'unreadable' | 'noAmount' | 'total' | 'heading', string][] =
    [
      [
        'Pasta 100 g dry (250 g cooked)',
        'two metric values',
        'unreadable',
        'Pasta 100 g dry (250 g cooked)',
      ],
      [
        '150 g chicken and 30 g sauce',
        'two metric values',
        'unreadable',
        '150 g chicken and 30 g sauce',
      ],
      ['- **Steamed broccoli** (35 kcal)', 'no amount', 'noAmount', 'Steamed broccoli'],
      ['Total: ~650 kcal', 'total', 'total', 'Total: ~650 kcal'],
      ['## Lunch', 'heading', 'heading', '## Lunch'],
      ["Here's what I see:", 'heading', 'heading', "Here's what I see:"],
    ];

  it.each(skippedLines)('[FD-11] %s is skipped (%s)', (input, _label, reason, text) => {
    const result = failed(extractAssistantFoodLines(fenced(input)));
    expect(result.error).toBe('noFoods');
    expect(result.skipped).toEqual([{ replyLine: input, text, reason }]);
  });

  it('[FD-11] a whole answer with no block and no amount is prose', () => {
    const result = failed(extractAssistantFoodLines('The chicken looks grilled to me.'));
    expect(result.error).toBe('noFoods');
    expect(result.skipped).toEqual([
      {
        replyLine: 'The chicken looks grilled to me.',
        text: 'The chicken looks grilled to me.',
        reason: 'prose',
      },
    ]);
  });
});

describe('answers in the style of three assistants (synthetic, not real transcripts)', () => {
  it('[FD-11] ChatGPT style: an intro, a text block and a closing sentence; only the block is read', () => {
    const reply = [
      "Here's what I can see on the plate:",
      '',
      '```text',
      '180 g cooked white rice',
      '150 g grilled chicken breast',
      '1 tbsp olive oil (14 g)',
      '85 g boiled broccoli',
      '250 ml orange juice',
      '```',
      '',
      'Let me know if you want a different level of detail! The total is roughly 650 g.',
    ].join('\n');
    const result = ok(extractAssistantFoodLines(reply));
    expect(result.usedCodeBlock).toBe(true);
    expect(result.items.map((item) => item.line)).toEqual([
      '180 g cooked white rice',
      '150 g grilled chicken breast',
      '14 g olive oil',
      '85 g boiled broccoli',
      '250 ml orange juice',
    ]);
    expect(result.skipped).toEqual([]);
  });

  it('[FD-11] Claude style, no block: bold bullets, hedges, a total line and a closing caveat', () => {
    const reply = [
      'Looking at the photo, I can see:',
      '',
      '- **Grilled salmon** – ~140 g',
      '- **Roasted potatoes** – ~200 g',
      '- **Olive oil** – ~10 ml (about 2 tsp)',
      '- **Lemon wedge** (garnish)',
      '',
      '**Total: ~650 kcal**',
      '',
      'These are rough visual estimates, so treat them as a starting point.',
    ].join('\n');
    const result = ok(extractAssistantFoodLines(reply));
    expect(result.usedCodeBlock).toBe(false);
    expect(result.items.map((item) => item.line)).toEqual([
      '140 g Grilled salmon',
      '200 g Roasted potatoes',
      '10 ml Olive oil',
    ]);
    expect(result.skipped).toEqual([
      {
        replyLine: 'Looking at the photo, I can see:',
        text: 'Looking at the photo, I can see:',
        reason: 'heading',
      },
      {
        replyLine: '- **Lemon wedge** (garnish)',
        text: 'Lemon wedge (garnish)',
        reason: 'noAmount',
      },
      { replyLine: '**Total: ~650 kcal**', text: 'Total: ~650 kcal', reason: 'total' },
      {
        replyLine: 'These are rough visual estimates, so treat them as a starting point.',
        text: 'These are rough visual estimates, so treat them as a starting point.',
        reason: 'prose',
      },
    ]);
  });

  it('[FD-11] Gemini style, no block: a heading, a table, a range, a cup with grams and a note', () => {
    const reply = [
      '### Meal breakdown',
      '',
      '| Item | Estimated weight | Notes |',
      '|:---|---:|:---|',
      '| Cooked pasta | 120–150 g | al dente |',
      '| Tomato sauce | 80 g | homemade |',
      '| Parmesan | 10 g | grated |',
      '| **Total** | **240 g** | |',
      '',
      'Rice: 1 cup (about 160 g)',
      '',
      '*Note: weights are approximate and based on typical portion sizes.*',
    ].join('\n');
    const result = ok(extractAssistantFoodLines(reply));
    expect(result.usedCodeBlock).toBe(false);
    expect(result.items.map((item) => item.line)).toEqual([
      '135 g Cooked pasta',
      '80 g Tomato sauce',
      '10 g Parmesan',
      '160 g Rice',
    ]);
    expect(result.skipped.map((entry) => [entry.reason, entry.text])).toEqual([
      ['heading', '### Meal breakdown'],
      ['total', '| Total | 240 g | |'],
      ['prose', 'Note: weights are and based on typical portion sizes.'],
    ]);
  });

  it('[FD-11] the pasted E2E answer: five foods, one line with no amount, the total never read', () => {
    const reply = [
      "Here's my best estimate for this plate:",
      '',
      '```text',
      'Cooked white rice – ~180 g',
      'Olive oil – 1 tbsp (about 14 g)',
      'Roasted chicken breast – 150 g (31 g protein, 260 kcal)',
      'Boiled broccoli – 85 g',
      'Gochujang – 15 g',
      'Steamed carrots (35 kcal)',
      '```',
      '',
      'Total: ~710 kcal. Portions are estimates from the photo.',
    ].join('\n');
    const result = ok(extractAssistantFoodLines(reply));
    expect(result.items.map((item) => item.line)).toEqual([
      '180 g Cooked white rice',
      '14 g Olive oil',
      '150 g Roasted chicken breast',
      '85 g Boiled broccoli',
      '15 g Gochujang',
    ]);
    expect(result.skipped).toEqual([
      { replyLine: 'Steamed carrots (35 kcal)', text: 'Steamed carrots', reason: 'noAmount' },
    ]);
    expect(result.usedCodeBlock).toBe(true);
  });
});

describe('limits and code blocks', () => {
  it('[FD-11] empty and whitespace-only answers are empty', () => {
    expect(extractAssistantFoodLines('')).toEqual({ ok: false, error: 'empty', skipped: [] });
    expect(extractAssistantFoodLines(' \n\t \r\n ')).toEqual({
      ok: false,
      error: 'empty',
      skipped: [],
    });
  });

  it('[FD-11] counts the 10,000-character limit after normalizing', () => {
    const first = '100 g rice\n';
    const atLimit = first + 'x'.repeat(ASK_AI_REPLY_MAX - first.length);
    expect(atLimit).toHaveLength(ASK_AI_REPLY_MAX);
    expect(ok(extractAssistantFoodLines(atLimit)).items).toHaveLength(1);
    expect(extractAssistantFoodLines(`${atLimit}x`)).toEqual({
      ok: false,
      error: 'tooLong',
      skipped: [],
    });
    // Surrounding space is trimmed first, so it does not count.
    expect(ok(extractAssistantFoodLines(`  ${atLimit}  \n`)).items).toHaveLength(1);
    // CRLF counts as one character: 12,010 raw characters, 8,010 after normalizing.
    const crlf = `${'x\r\n'.repeat(4000)}100 g rice`;
    expect(crlf.length).toBeGreaterThan(ASK_AI_REPLY_MAX);
    expect(ok(extractAssistantFoodLines(crlf)).items).toHaveLength(1);
  });

  it('[FD-11] 50 items are fine and 51 are too many', () => {
    const fifty = Array.from({ length: 50 }, (_, index) => `${String(index + 1)} g food`);
    expect(ok(extractAssistantFoodLines(fenced(...fifty))).items).toHaveLength(50);
    const result = failed(
      extractAssistantFoodLines(fenced(...fifty, '51 g food', 'Total: 9 kcal')),
    );
    expect(result.error).toBe('tooManyItems');
    expect(result.skipped.map((entry) => entry.reason)).toEqual(['total']);
  });

  it('[FD-11] an empty block falls back to the whole answer', () => {
    expect(lines('```\n```\n- 100 g rice')).toEqual(['100 g rice']);
    expect(ok(extractAssistantFoodLines('```\n```\n- 100 g rice')).usedCodeBlock).toBe(false);
  });

  it('[FD-11] an unclosed fence runs to the end of the answer', () => {
    const result = ok(extractAssistantFoodLines('Sure:\n```text\n100 g rice\n200 g beans'));
    expect(result.items.map((item) => item.line)).toEqual(['100 g rice', '200 g beans']);
    expect(result.usedCodeBlock).toBe(true);
  });

  it('[FD-11] tilde fences work, and a longer fence needs an equally long close', () => {
    expect(lines('~~~\n100 g rice\n~~~')).toEqual(['100 g rice']);
    const result = ok(
      extractAssistantFoodLines('````\n100 g rice\n```\n50 g beans\n````\n70 g peas'),
    );
    expect(result.items.map((item) => item.line)).toEqual(['100 g rice', '50 g beans']);
  });

  it('[FD-11] reads only the first block that yields items', () => {
    const reply = [fenced('100 g rice'), 'More:', fenced('200 g beans')].join('\n');
    expect(lines(reply)).toEqual(['100 g rice']);
  });

  it('[FD-11] a block with no item falls back; with no item anywhere the block result is returned', () => {
    expect(lines('```\nnothing here\n```\n- 40 g nuts')).toEqual(['40 g nuts']);
    const result = failed(
      extractAssistantFoodLines('```\nnothing here\n```\nThe plate looks nice.'),
    );
    expect(result.error).toBe('noFoods');
    expect(result.skipped).toEqual([
      { replyLine: 'nothing here', text: 'nothing here', reason: 'noAmount' },
    ]);
  });

  it('[FD-11] an indented fence (up to 3 spaces) opens a block, four spaces does not', () => {
    expect(ok(extractAssistantFoodLines('Sure:\n   ```\n100 g rice\n   ```')).usedCodeBlock).toBe(
      true,
    );
    expect(ok(extractAssistantFoodLines('Sure:\n    ```\n100 g rice')).usedCodeBlock).toBe(false);
  });
});

describe('markdown', () => {
  it('[FD-11] strips numbered lists, task boxes, blockquotes, emphasis, backticks and links', () => {
    const reply = [
      '1. 100 g rice',
      '2) 200 g beans',
      '(3) 30 g nuts',
      '- [ ] 40 g peas',
      '- [x] 50 g corn',
      '> 60 g tofu',
      '> - 70 g kale',
      '* `80 g` ~~plain~~ yogurt',
      '+ [Greek yogurt](https://example.com/y?q=1) – 90 g',
      '• __Granola__ – 20 g',
    ].join('\n');
    expect(lines(reply)).toEqual([
      '100 g rice',
      '200 g beans',
      '30 g nuts',
      '40 g peas',
      '50 g corn',
      '60 g tofu',
      '70 g kale',
      '80 g plain yogurt',
      '90 g Greek yogurt',
      '20 g Granola',
    ]);
  });

  it('[FD-11] fences, separator rows, a table header and horizontal rules are dropped with no record', () => {
    const reply = [
      '| Food | Amount |',
      '| --- | --- |',
      '| Rice | 100 g |',
      '---',
      '***',
      '___',
      '- - -',
    ].join('\n');
    const result = ok(extractAssistantFoodLines(reply));
    expect(result.items.map((item) => item.line)).toEqual(['100 g Rice']);
    expect(result.skipped).toEqual([]);
  });

  it('[FD-11] a table row with no amount is noAmount, and the name is the first cell with letters', () => {
    const result = ok(
      extractAssistantFoodLines(
        '| Rice | cooked | 100 g |\n| Garnish | parsley |\n| 2 | Beans | 50 g |',
      ),
    );
    expect(result.items.map((item) => item.line)).toEqual(['100 g Rice', '50 g Beans']);
    expect(result.skipped).toEqual([
      { replyLine: '| Garnish | parsley |', text: 'Garnish | parsley', reason: 'noAmount' },
    ]);
  });

  it('[FD-11] HTML-looking text comes back as a plain string, changed only by the rules', () => {
    const [item] = ok(extractAssistantFoodLines(fenced('<b>Rice</b> – 100 g'))).items;
    expect(item?.line).toBe('100 g <b>Rice</b>');
    expect(item?.parsed.query).toBe('<b>Rice</b>');
  });
});

describe('amounts', () => {
  it('[FD-11] converts every unit and spelling', () => {
    const cases: [string, string][] = [
      ['150g rice', '150 g rice'],
      ['150 G rice', '150 g rice'],
      ['150 grams rice', '150 g rice'],
      ['150 gram rice', '150 g rice'],
      ['150 grammes rice', '150 g rice'],
      ['150 gm rice', '150 g rice'],
      ['150 gr rice', '150 g rice'],
      ['150 g. rice', '150 g rice'],
      ['2 kg rice', '2000 g rice'],
      ['2 kilos rice', '2000 g rice'],
      ['0.5 kilogram rice', '500 g rice'],
      ['8 oz steak', '227 g steak'],
      ['8 ounces steak', '227 g steak'],
      ['8 oz. steak', '227 g steak'],
      ['1 lb steak', '454 g steak'],
      ['2 lbs steak', '907 g steak'],
      ['1 pound steak', '454 g steak'],
      ['250 ml juice', '250 ml juice'],
      ['250 milliliters juice', '250 ml juice'],
      ['250 millilitres juice', '250 ml juice'],
      ['1 l juice', '1000 ml juice'],
      ['1.5 liters juice', '1500 ml juice'],
      ['2 litres juice', '2000 ml juice'],
      ['12 fl oz juice', '355 ml juice'],
      ['12 fl. oz. juice', '355 ml juice'],
      ['12 fluid ounces juice', '355 ml juice'],
      ['8 floz juice', '237 ml juice'],
      ['150\u00a0g rice', '150 g rice'],
      ['150\u202fg rice', '150 g rice'],
    ];
    for (const [input, expected] of cases) {
      expect(lines(fenced(input)), input).toEqual([expected]);
    }
  });

  it('[FD-11] rounds half up, turns 0.4 into 1 and rejects 0', () => {
    expect(lines(fenced('0.4 g salt'))).toEqual(['1 g salt']);
    expect(lines(fenced('0.5 g salt'))).toEqual(['1 g salt']);
    expect(lines(fenced('2.5 g salt'))).toEqual(['3 g salt']);
    expect(lines(fenced('2.49 g salt'))).toEqual(['2 g salt']);
    const zero = failed(extractAssistantFoodLines(fenced('0 g salt')));
    expect(zero.skipped).toEqual([
      { replyLine: '0 g salt', text: '0 g salt', reason: 'unreadable' },
    ]);
  });

  it('[FD-11] uses the decimal separator option, and parseDecimal reads 1,250 g as 1250 g with a dot', () => {
    expect(lines(fenced('1,5 kg rice'), { decimalSeparator: ',' })).toEqual(['1500 g rice']);
    expect(lines(fenced('1,250 g rice'), { decimalSeparator: '.' })).toEqual(['1250 g rice']);
    expect(lines(fenced('1.250 g rice'), { decimalSeparator: ',' })).toEqual(['1250 g rice']);
    expect(lines(fenced('2.5 kg rice'), { decimalSeparator: '.' })).toEqual(['2500 g rice']);
  });

  it('[FD-11] ranges count as their midpoint', () => {
    expect(lines(fenced('120 g - 150 g chicken'))).toEqual(['135 g chicken']);
    expect(lines(fenced('chicken 120–150 g'))).toEqual(['135 g chicken']);
    expect(lines(fenced('chicken 120—150g'))).toEqual(['135 g chicken']);
    expect(lines(fenced('chicken 1 to 2 kg'))).toEqual(['1500 g chicken']);
    expect(lines(fenced('chicken 100 g to 200 g'))).toEqual(['150 g chicken']);
    expect(lines(fenced('juice 200-300 ml'))).toEqual(['250 ml juice']);
  });

  it('[FD-11] prefers the first metric amount, otherwise the first imperial, and accepts one value twice', () => {
    expect(lines(fenced('Steak 8 oz (227 g)'))).toEqual(['227 g Steak']);
    expect(lines(fenced('Steak 227 g (8 oz)'))).toEqual(['227 g Steak']);
    expect(lines(fenced('Steak 150 g (150 g)'))).toEqual(['150 g Steak']);
    expect(lines(fenced('Juice 12 fl oz (350 ml)'))).toEqual(['350 ml Juice']);
    expect(lines(fenced('Steak 8 oz (6 oz)'))).toEqual(['227 g Steak']);
  });

  it('[FD-11] makes two different metric values, 1/2 kg and grouped numbers unreadable', () => {
    for (const input of [
      'Pasta 100 g (250 g)',
      'Soup 300 ml (300 g)',
      'chicken 1 200 g',
      'chicken 1\u00a0200 g',
      'chicken 1\u202f200 g',
    ]) {
      const result = failed(extractAssistantFoodLines(fenced(input)));
      expect(
        result.skipped.map((entry) => entry.reason),
        input,
      ).toEqual(['unreadable']);
    }
    const half = failed(extractAssistantFoodLines(fenced('1/2 kg chicken')));
    expect(half.skipped.map((entry) => entry.reason)).toEqual(['noAmount']);
  });

  it('[FD-11] does not read units inside words, and does not read non-measure units', () => {
    for (const input of [
      '2 large eggs',
      '3 cups rice',
      '1 tbsp oil',
      '2 slices bread',
      '2 grapes',
      '5 lemons',
    ]) {
      const result = failed(extractAssistantFoodLines(fenced(input)));
      expect(
        result.skipped.map((entry) => entry.reason),
        input,
      ).toEqual(['noAmount']);
    }
  });

  it('[FD-11] rejects a number that overflows or cannot be parsed', () => {
    for (const input of ['99999999999999999999 g rice', '1.2.3 g rice']) {
      const result = failed(extractAssistantFoodLines(fenced(input)));
      expect(
        result.skipped.map((entry) => entry.reason),
        input,
      ).toEqual(['unreadable']);
    }
  });
});

describe('nutrition notes and hedges', () => {
  it('[FD-11] drops macros and energy but keeps protein powder and fat-free yogurt', () => {
    expect(lines(fenced('150 g chicken, 31 g protein'))).toEqual(['150 g chicken']);
    expect(lines(fenced('150 g chicken (31 g of protein; 4 g carbs | 3 g fat)'))).toEqual([
      '150 g chicken',
    ]);
    expect(lines(fenced('150 g chicken – 31 g protein.'))).toEqual(['150 g chicken']);
    expect(lines(fenced('Chicken 150 g (protein: 31 g, carbs: 0 g, fat: 4 g)'))).toEqual([
      '150 g Chicken',
    ]);
    expect(lines(fenced('Chicken 150 g (P: 31 g, C: 0 g, F: 4 g, 2 g fiber)'))).toEqual([
      '150 g Chicken',
    ]);
    expect(lines(fenced('30 g protein powder'))).toEqual(['30 g protein powder']);
    expect(lines(fenced('20 g fat-free yogurt'))).toEqual(['20 g fat-free yogurt']);
    expect(lines(fenced('20 g fat free yogurt'))).toEqual(['20 g fat free yogurt']);
  });

  it('[FD-11] drops energy in every form', () => {
    for (const note of [
      '165 kcal',
      '165 Cal',
      '165 cals',
      '165 calories',
      '690 kJ',
      '690 kilojoules',
      '150-180 kcal',
      '150 to 180 calories',
      '~165 kcal',
      'calories: 165',
      'energy: 690',
      'kcal: 165',
    ]) {
      expect(lines(fenced(`150 g chicken (${note})`)), note).toEqual(['150 g chicken']);
    }
  });

  it('[FD-11][WB-2] a labelled energy note goes whole, with its unit, from items and from skipped lines', () => {
    const notes = [
      'kcal: 180 kcal',
      'calories: 250 kcal',
      'energy: 690 kJ',
      'Energy: 690 KJ',
      'kcal: 150-180 kcal',
      'calories: 150 to 180 calories',
      'energy: ~690 kilojoules',
      'energy: 690 kJ / 165 kcal',
      'kcal: 1,200.5 kcal',
      'calories: 165',
    ];
    for (const note of notes) {
      expect(lines(fenced(`Chicken 150 g (${note})`)), note).toEqual(['150 g Chicken']);
      const result = ok(extractAssistantFoodLines(fenced(`Soup (${note})`, '40 g rice')));
      expect(
        result.skipped.map((entry) => entry.text),
        note,
      ).toEqual(['Soup']);
      for (const text of [...result.items.map((item) => item.line), 'Soup']) {
        expect(text, note).not.toMatch(/kcal|kj|calorie|energy|\d{3}/iu);
      }
    }
  });

  it('[FD-11][WB-2] the three leaks of the review: kcal, calories and energy stay out of names', () => {
    const result = ok(
      extractAssistantFoodLines(
        fenced(
          'Chicken 150 g (kcal: 250 kcal)',
          'Soup (kcal: 180 kcal)',
          'Carrots 80 g (calories: 35 kcal)',
          'Steamed carrots (calories: 35 kcal)',
          'Rice 100 g (energy: 690 kJ)',
          'Beans (energy: 150 kJ)',
        ),
      ),
    );
    expect(result.items.map((item) => item.line)).toEqual([
      '150 g Chicken',
      '80 g Carrots',
      '100 g Rice',
    ]);
    expect(result.skipped.map((entry) => entry.text)).toEqual(['Soup', 'Steamed carrots', 'Beans']);
  });

  it('[FD-11] an energy label that is not followed by a number is left alone', () => {
    expect(lines(fenced('150 g energy bar'))).toEqual(['150 g energy bar']);
    expect(lines(fenced('150 g calories: none'))).toEqual(['150 g calories none']);
  });

  it('[FD-11][WB-2] an energy label with no colon goes whole when an energy unit follows it', () => {
    const notes = [
      'calories 250 kcal',
      'energy 690 kJ',
      'kcal 180 kcal',
      'Calories 150 to 180 cal',
    ];
    for (const note of notes) {
      expect(lines(fenced(`Chicken 150 g (${note})`)), note).toEqual(['150 g Chicken']);
      const result = ok(extractAssistantFoodLines(fenced(`Soup (${note})`, '40 g rice')));
      expect(
        result.skipped.map((entry) => entry.text),
        note,
      ).toEqual(['Soup']);
    }
    expect(lines(fenced('Soup (calories 250 kcal)', '40 g rice'))).toEqual(['40 g rice']);
    // Loose lines take the same path.
    expect(lines('- Chicken 150 g (kcal 180 kcal)')).toEqual(['150 g Chicken']);
  });

  it('[FD-11] a food name that holds an energy word with no energy unit after it is never stripped', () => {
    expect(lines(fenced('Monster Energy 500 ml'))).toEqual(['500 ml Monster Energy']);
    expect(lines(fenced('Energy bar 40 g'))).toEqual(['40 g Energy bar']);
    expect(lines(fenced('Energy drink 250 ml'))).toEqual(['250 ml Energy drink']);
    expect(lines(fenced('30 g calories 2 slices'))).toEqual(['30 g calories 2 slices']);
  });

  it('[FD-11] nested empty brackets are peeled from the inside out', () => {
    expect(lines(fenced('100 g rice (( ))'))).toEqual(['100 g rice']);
    expect(lines(fenced('100 g rice ([ (-) ])'))).toEqual(['100 g rice']);
    expect(lines(fenced('100 g rice ((165 kcal))'))).toEqual(['100 g rice']);
    expect(lines(fenced('100 g rice (a)'))).toEqual(['100 g rice']);
  });

  it('[FD-11] drops milligrams and the word after them', () => {
    expect(lines(fenced('150 g chicken (450 mg sodium)'))).toEqual(['150 g chicken']);
  });

  it('[FD-11] keeps sugar and salt amounts, 0% fat, low-fat and 2% milk', () => {
    expect(lines(fenced('5 g sugar'))).toEqual(['5 g sugar']);
    expect(lines(fenced('2 g salt'))).toEqual(['2 g salt']);
    expect(lines(fenced('170 g yogurt 0% fat'))).toEqual(['170 g yogurt 0% fat']);
    expect(lines(fenced('100 g low-fat cheese'))).toEqual(['100 g low-fat cheese']);
    expect(lines(fenced('Milk 2% – 250 ml'))).toEqual(['250 ml Milk 2%']);
  });

  it('[FD-11] removes hedges as whole words only', () => {
    expect(lines(fenced('about 100 g rice'))).toEqual(['100 g rice']);
    expect(lines(fenced('approx. 100 g rice'))).toEqual(['100 g rice']);
    expect(lines(fenced('approximately 100 g rice'))).toEqual(['100 g rice']);
    expect(lines(fenced('around 100 g rice'))).toEqual(['100 g rice']);
    expect(lines(fenced('roughly 100 g rice'))).toEqual(['100 g rice']);
    expect(lines(fenced('est. 100 g rice'))).toEqual(['100 g rice']);
    expect(lines(fenced('estimated 100 g rice'))).toEqual(['100 g rice']);
    expect(lines(fenced('circa 100 g rice'))).toEqual(['100 g rice']);
    expect(lines(fenced('ca. 100 g rice'))).toEqual(['100 g rice']);
    expect(lines(fenced('≈100 g rice'))).toEqual(['100 g rice']);
    expect(lines(fenced('100 g rice, about'))).toEqual(['100 g rice']);
    expect(lines(fenced('100 g aboutface'))).toEqual(['100 g aboutface']);
  });

  it('[FD-11] a line left with no letter or digit is dropped with no record', () => {
    const result = ok(extractAssistantFoodLines(fenced('100 g rice', '(165 kcal)', '~', '—')));
    expect(result.skipped).toEqual([]);
  });
});

describe('line types', () => {
  const totals = [
    'Total: ~650 kcal',
    'Totals – 650 g',
    'Subtotal (rice) 200 g',
    'Sum: 640 g',
    'Total 650',
    'Total',
    'Estimated total: 650 g',
    'Estimated ~ total: 650 g',
    'About roughly ~ total 400 g',
    'Approximately total – 650 g',
    'est. approx. about approximately total: 650 g',
    'Grand total: 650 g',
    'Meal total 650 g',
    '700 g in total',
    'Total weight: 650 g',
    'Total calories 650',
    'Total energy 2700 kJ',
    '650 g altogether',
    'Overall 650 g',
    '| Total | 650 g |',
    '| TOTALS | 650 g |',
  ];
  it.each(totals)('[FD-11] %s is a total', (input) => {
    const result = failed(extractAssistantFoodLines(fenced(input)));
    expect(result.skipped.map((entry) => entry.reason)).toEqual(['total']);
  });

  it('[FD-11] five or more leading hedges do not match TOTAL_FIRST_WORD (pins the {0,4} bound)', () => {
    // Four leading hedges match above; five leading hedges exceed `{0,4}` so the line is not classified as a total.
    const result = ok(
      extractAssistantFoodLines(fenced('about about about about about total: 100 g')),
    );
    expect(result.skipped).toEqual([]);
    expect(result.items.map((item) => item.line)).toEqual(['100 g total']);
  });

  it('[FD-11] keeps Total cereal and Fage Total 0% yogurt as foods', () => {
    expect(lines(fenced('Total cereal – 30 g', 'Fage Total 0% yogurt – 170 g'))).toEqual([
      '30 g Total cereal',
      '170 g Fage Total 0% yogurt',
    ]);
  });

  it('[FD-11] headings start with # or end with a colon and hold no amount', () => {
    const result = failed(
      extractAssistantFoodLines(fenced('# Lunch', '### Details', 'Foods:', 'Ingredients (about):')),
    );
    expect(result.skipped.map((entry) => entry.reason)).toEqual([
      'heading',
      'heading',
      'heading',
      'heading',
    ]);
    expect(lines(fenced('Rice: 100 g'))).toEqual(['100 g Rice']);
  });

  it('[FD-11] a whole answer keeps list items, rows and lines that start or end with an amount', () => {
    const reply = [
      'Sure, here you go.',
      '100 g rice',
      'beans 200 g',
      'peas 50 g (frozen)',
      'corn 30 g.',
      'I think the sauce is about 40 g maybe',
      '- noodles',
      'Enjoy!',
    ].join('\n');
    const result = ok(extractAssistantFoodLines(reply));
    expect(result.items.map((item) => item.line)).toEqual([
      '100 g rice',
      '200 g beans',
      '50 g peas frozen',
      '30 g corn',
    ]);
    expect(result.skipped.map((entry) => [entry.reason, entry.text])).toEqual([
      ['prose', 'Sure, here you go.'],
      ['prose', 'I think the sauce is 40 g maybe'],
      ['noAmount', 'noodles'],
      ['prose', 'Enjoy!'],
    ]);
  });

  it('[FD-11] a loose line may end with one bracket group or punctuation after its amount, nothing else', () => {
    const reply = [
      'beans 200 g [dry]',
      'peas 50 g (frozen) ...',
      'corn 30 g  ;  ',
      'I ate 100 g rice today)',
      'I ate 100 g rice (a) b)',
      'I ate 100 g rice (a) b',
      'I ate 100 g rice (a) (b) c',
    ].join('\n');
    const result = ok(extractAssistantFoodLines(reply));
    expect(result.items.map((item) => item.line)).toEqual([
      '200 g beans dry',
      '50 g peas frozen',
      '30 g corn',
    ]);
    expect(result.skipped.map((entry) => entry.reason)).toEqual([
      'prose',
      'prose',
      'prose',
      'prose',
    ]);
  });

  it('[FD-11] normalizes CRLF and CR line breaks', () => {
    expect(lines('100 g rice\r\n200 g beans\r300 g peas')).toEqual([
      '100 g rice',
      '200 g beans',
      '300 g peas',
    ]);
  });
});

describe('names', () => {
  it('[FD-11] splits at brackets, colons, commas, dashes and sentence ends', () => {
    expect(lines(fenced('Rice, white, cooked – 120 g'))).toEqual(['120 g Rice white cooked']);
    expect(lines(fenced('Salad (mixed greens; tomato) 80 g'))).toEqual([
      '80 g Salad mixed greens tomato',
    ]);
    expect(lines(fenced('Chicken: grilled. Skin on! 150 g'))).toEqual([
      '150 g Chicken grilled Skin on',
    ]);
    expect(lines(fenced('Low-fat yogurt – 120 g'))).toEqual(['120 g Low-fat yogurt']);
  });

  it('[FD-11] a run of sentence marks splits once and leaves no mark in the name', () => {
    expect(lines(fenced('Rice... white?!? 120 g'))).toEqual(['120 g Rice white']);
    expect(lines(fenced('Rice….. 120 g'))).toEqual(['120 g Rice']);
    expect(lines(fenced('...Rice 120 g'))).toEqual(['120 g ...Rice']);
    expect(lines(fenced('Rice 120 g ?!'))).toEqual(['120 g Rice']);
    expect(lines(fenced('Rice -- 120 g ---'))).toEqual(['120 g Rice']);
  });

  it('[FD-11] drops portion words, multiplier tokens and a leading of, a, an or the', () => {
    expect(lines(fenced('1 cup of rice – 160 g'))).toEqual(['160 g rice']);
    expect(lines(fenced('2 slices toast – 60 g'))).toEqual(['60 g toast']);
    expect(lines(fenced('Eggs x2 – 100 g'))).toEqual(['100 g Eggs']);
    expect(lines(fenced('2x eggs – 100 g'))).toEqual(['100 g eggs']);
    expect(lines(fenced('Eggs ×2 – 100 g'))).toEqual(['100 g Eggs']);
    expect(lines(fenced('100 g of the rice'))).toEqual(['100 g rice']);
    expect(lines(fenced('100 g a banana'))).toEqual(['100 g banana']);
    expect(lines(fenced('100 g an apple'))).toEqual(['100 g apple']);
  });

  it('[FD-11] a name of more than 12 words or 100 characters is unreadable', () => {
    const twelve = Array.from({ length: 12 }, (_, i) => `w${String(i)}`).join(' ');
    expect(lines(fenced(`100 g ${twelve}`))).toEqual([`100 g ${twelve}`]);
    const thirteen = `${twelve} extra`;
    expect(failed(extractAssistantFoodLines(fenced(`100 g ${thirteen}`))).skipped[0]?.reason).toBe(
      'unreadable',
    );
    const long = 'a'.repeat(101);
    expect(failed(extractAssistantFoodLines(fenced(`100 g ${long}`))).skipped[0]?.reason).toBe(
      'unreadable',
    );
    expect(lines(fenced(`100 g ${'a'.repeat(100)}`))).toHaveLength(1);
  });

  it('[FD-11] a line whose written form would parse as two items is unreadable', () => {
    const result = failed(extractAssistantFoodLines(fenced('Eggs plus 2 apples – 100 g')));
    expect(result.skipped).toEqual([
      {
        replyLine: 'Eggs plus 2 apples – 100 g',
        text: 'Eggs plus 2 apples – 100 g',
        reason: 'unreadable',
      },
    ]);
  });

  it('[FD-11] a name with no food left is unreadable, a bare amount too', () => {
    const result = failed(extractAssistantFoodLines(fenced('100 g', '2 tsp 100 g', '150 g –')));
    expect(result.skipped.map((entry) => entry.reason)).toEqual([
      'unreadable',
      'unreadable',
      'unreadable',
    ]);
  });

  it('[FD-11] known limits: a name that starts with a number', () => {
    expect(lines(fenced('7 Up – 330 ml'))).toEqual(['330 ml Up']);
    const dip = failed(extractAssistantFoodLines(fenced('7-layer dip – 100 g')));
    expect(dip.skipped.map((entry) => entry.reason)).toEqual(['unreadable']);
  });

  it('[FD-11] known limits: cl and dl are not units, and only the first block is read', () => {
    const result = failed(extractAssistantFoodLines(fenced('33 cl cola', '2 dl milk')));
    expect(result.skipped.map((entry) => entry.reason)).toEqual(['noAmount', 'noAmount']);
  });
});

describe('items', () => {
  it('[FD-11] each item re-parses to exactly its parsed value, with the line as its source', () => {
    const result = ok(
      extractAssistantFoodLines(
        fenced('100 g rice', '250 ml juice', '8 oz steak', '1 lb 2 oz brisket'),
      ),
    );
    for (const item of result.items) {
      const back = parseFoodLines(item.line);
      expect(back).toEqual({ ok: true, items: [item.parsed] });
      expect(item.parsed.source).toBe(item.line);
    }
    expect(result.items[1]?.parsed).toEqual({
      source: '250 ml juice',
      amount: { kind: 'measure', quantity: 250, unit: 'ml' },
      query: 'juice',
    });
  });

  it('[FD-11] items and skipped keep the order of the answer', () => {
    const result = ok(
      extractAssistantFoodLines(
        fenced('1 g rice', 'no amount', '2 g beans', 'Total: 3', '3 g corn'),
      ),
    );
    expect(result.items.map((item) => item.line)).toEqual(['1 g rice', '2 g beans', '3 g corn']);
    expect(result.skipped.map((entry) => entry.reason)).toEqual(['noAmount', 'total']);
  });
});

describe('drift against food-lines.ts (the copied unit table)', () => {
  it('[FD-11] the unit table is exactly the one these spellings cover', () => {
    // A unit added to (or changed in) UNIT_DEFS alone fails here; add its spellings below and to this table.
    expect(UNIT_TABLE_FOR_TESTS).toEqual([
      { key: 'g', pattern: 'g|gm|gr|grams?|grammes?', out: 'g', factor: 1, metric: true },
      { key: 'kg', pattern: 'kg|kilos?|kilograms?', out: 'g', factor: 1000, metric: true },
      {
        key: 'floz',
        pattern: 'fl\\.?\\s*(?:oz|ounces?)|fluid\\s+ounces?',
        out: 'ml',
        factor: 29.5735295625,
        metric: false,
      },
      { key: 'oz', pattern: 'oz|ounces?', out: 'g', factor: 28.349523125, metric: false },
      { key: 'lb', pattern: 'lbs?|pounds?', out: 'g', factor: 453.59237, metric: false },
      { key: 'ml', pattern: 'ml|milliliters?|millilitres?', out: 'ml', factor: 1, metric: true },
      { key: 'l', pattern: 'l|liters?|litres?', out: 'ml', factor: 1000, metric: true },
    ]);
  });

  it('[FD-11] every spelling below belongs to exactly one unit of the table, and every unit has spellings', () => {
    const owners = new Map<string, number>();
    for (const [word] of spellings) {
      const matching = UNIT_TABLE_FOR_TESTS.filter((unit) =>
        new RegExp(`^(?:${unit.pattern})$`, 'iu').test(word),
      );
      expect(
        matching.map((unit) => unit.key),
        word,
      ).toHaveLength(1);
      const [unit] = matching;
      if (unit) owners.set(unit.key, (owners.get(unit.key) ?? 0) + 1);
    }
    expect([...owners.keys()].sort()).toEqual(UNIT_TABLE_FOR_TESTS.map((unit) => unit.key).sort());
  });

  const spellings: [string, number, 'g' | 'ml'][] = [
    ['g', 1, 'g'],
    ['gm', 1, 'g'],
    ['gr', 1, 'g'],
    ['gram', 1, 'g'],
    ['grams', 1, 'g'],
    ['gramme', 1, 'g'],
    ['grammes', 1, 'g'],
    ['kg', 1000, 'g'],
    ['kilo', 1000, 'g'],
    ['kilos', 1000, 'g'],
    ['kilogram', 1000, 'g'],
    ['kilograms', 1000, 'g'],
    ['ml', 1, 'ml'],
    ['milliliter', 1, 'ml'],
    ['milliliters', 1, 'ml'],
    ['millilitre', 1, 'ml'],
    ['millilitres', 1, 'ml'],
    ['l', 1000, 'ml'],
    ['liter', 1000, 'ml'],
    ['liters', 1000, 'ml'],
    ['litre', 1000, 'ml'],
    ['litres', 1000, 'ml'],
    ['oz', 28.349523125, 'g'],
    ['ounce', 28.349523125, 'g'],
    ['ounces', 28.349523125, 'g'],
    ['lb', 453.59237, 'g'],
    ['lbs', 453.59237, 'g'],
    ['pound', 453.59237, 'g'],
    ['pounds', 453.59237, 'g'],
    ['fl oz', 29.5735295625, 'ml'],
    ['fl. oz', 29.5735295625, 'ml'],
    ['fl.oz', 29.5735295625, 'ml'],
    ['fl ounce', 29.5735295625, 'ml'],
    ['fl ounces', 29.5735295625, 'ml'],
    ['fluid ounce', 29.5735295625, 'ml'],
    ['fluid ounces', 29.5735295625, 'ml'],
  ];

  it.each(spellings)(
    '[FD-11] every unit word parses as a measure in parseFoodLines: %s',
    (word, factor, unit) => {
      const reference = parseFoodLines(`3 ${word} food`);
      expect(
        reference.ok &&
          reference.items[0] &&
          'amount' in reference.items[0] &&
          reference.items[0].amount?.kind,
      ).toBe('measure');
      const mine = ok(extractAssistantFoodLines(fenced(`3 ${word} food`)));
      expect(mine.items[0]?.parsed.amount).toEqual({
        kind: 'measure',
        quantity: Math.floor(3 * factor + 0.5),
        unit,
      });
    },
  );
});

describe('running time on the longest answer (no regex may backtrack quadratically)', () => {
  const FULL = ASK_AI_REPLY_MAX;
  const block = (text: string): string => `\`\`\`\n${text}\n\`\`\``;
  const repeated = (unit: string, length = FULL): string =>
    unit.repeat(Math.ceil(length / unit.length)).slice(0, length);

  // Runs of brackets (the empty-bracket and link scans) and of digits with separators (the energy, milligram
  // and macro amounts). Before the fix all but '(((x', ') (' and '[x](' took 0.6 to 2.4 s in this test on the
  // loaded server (100 to 540 ms outside Vitest); after it, 0 to 20 ms.
  const quadraticBefore: Record<string, string> = {
    '(': repeated('('),
    '[': repeated('['),
    '( ': repeated('( '),
    '(((x': repeated('(((x'),
    ') (': repeated(') ('),
    '[x](': repeated('[x]('),
    'fenced (': block(repeated('(', FULL - 10)),
    'fenced [': block(repeated('[', FULL - 10)),
    'fenced ( ': block(repeated('( ', FULL - 10)),
    '1.1.1.': repeated('1.'),
    '1,1,1,': repeated('1,'),
    '1,2,3 ': repeated('1,2,3'),
    'a1.1.1.': `a${repeated('1.', FULL - 1)}`,
    '1.,1.,': repeated('1.,'),
    '.,.,1': `${repeated('.,', FULL - 1)}1`,
    'energy: 1.1.': `energy: ${repeated('1.', FULL - 8)}`,
    '~ then spaces': `~${repeated('\u00a0', FULL - 2)}1`,
    // Fix round 2: run-then-letter shapes of NAME_SPLIT, TRAILING_PUNCTUATION and startsOrEndsWithAmount.
    'fenced 1 g … a': block(`1 g ${repeated('…', FULL - 13)}a`),
    'fenced 1 g ? a': block(`1 g ${repeated('?', FULL - 13)}a`),
    'fenced 1 g ! a': block(`1 g ${repeated('!', FULL - 13)}a`),
    'fenced 1 g . a': block(`1 g ${repeated('.', FULL - 13)}a`),
    'fenced 1 g - a': block(`1 g ${repeated('-', FULL - 13)}a`),
    '1 g . a': `1 g ${repeated('.', FULL - 5)}a`,
    'a nbsp (x 1 g a': `a${repeated('\u00a0', FULL - 9)}(x 1 g a`,
    'a 1 g nbsp b': `a 1 g ${repeated('\u00a0', FULL - 7)}b`,
    'a nbsp 1 g a': `a${repeated('\u00a0', FULL - 7)} 1 g a`,
    '. a 1 g a': `${repeated('.', FULL - 7)}a 1 g a`,
    'energy 1 repeated': repeated('energy 1 '),
    'energy then spaces': `energy${repeated('\u00a0', FULL - 9)}1 a`,
    // P1: TOTAL_FIRST_WORD outer repetition capped at {0,4} so long hedge/tilde runs never drop JSC YARR to its interpreter.
    'fenced ≈ a': block(`${repeated('≈', FULL - 10)}a`),
    '≈ a': `${repeated('≈', FULL - 1)}a`,
    'fenced ~ a': block(`${repeated('~ ', FULL - 10)}a`),
  };
  // Linear before and after; a guard that the inputs themselves are not what makes the others slow.
  const linearAlways: Record<string, string> = {
    spaces: ' '.repeat(FULL),
    'many lines': repeated('rice 1 g\n'),
    'nested pairs': repeated('(', FULL / 2) + repeated(')', FULL / 2),
  };

  function medianMs(reply: string): number {
    extractAssistantFoodLines(reply);
    const runs: number[] = [];
    for (let run = 0; run < 5; run++) {
      const start = Date.now();
      extractAssistantFoodLines(reply);
      runs.push(Date.now() - start);
    }
    return runs.sort((a, b) => a - b)[2] ?? Infinity;
  }

  // Two bounds. A quadratic scan costs 180 ms to 2.4 s on these inputs on the loaded server, so the hostile
  // inputs keep the review's 100 ms budget. The always-linear ones stay far below it (1,111 short lines take
  // 15 to 60 ms), but `test:coverage` adds instrumentation to a server whose load is 25 to 35; their bound is
  // 250 ms so that overhead cannot flake them. A regression to quadratic still fails by a wide margin.
  const QUADRATIC_BOUND_MS = 100;
  const LINEAR_BOUND_MS = 250;
  // The median of five runs steadies the timing when the server's load is 25 or more.
  it.each(Object.entries(quadraticBefore))(
    '[FD-11] 10,000 characters of %s take under 100 ms (median of five runs)',
    (_name, reply) => {
      expect(reply.length).toBeLessThanOrEqual(FULL);
      expect(medianMs(reply)).toBeLessThan(QUADRATIC_BOUND_MS);
    },
  );
  it.each(Object.entries(linearAlways))(
    '[FD-11] 10,000 characters of %s take under 250 ms (median of five runs)',
    (_name, reply) => {
      expect(reply.length).toBeLessThanOrEqual(FULL);
      expect(medianMs(reply)).toBeLessThan(LINEAR_BOUND_MS);
    },
  );

  it('[FD-11] the same shapes still give an answer, never a throw', () => {
    for (const reply of Object.values(quadraticBefore)) {
      const result = extractAssistantFoodLines(reply);
      expect(typeof result.ok).toBe('boolean');
    }
  });
});

// A sweep, so the next regex change cannot bring the bug back: every character that sits in a quantified class
// of assistant-reply.ts, food-lines.ts or normalize.ts, repeated to fill the longest answer, in the four shapes
// that make a scan from each character of the run read to the end of it (a run, then something that fails).
describe('running time on the longest answer: a sweep of every repeated character', () => {
  const FULL = ASK_AI_REPLY_MAX;
  const FENCE_OVERHEAD = '```\n\n```'.length;
  const characters = [
    '.',
    '!',
    '?',
    '…',
    '-',
    '–',
    '—',
    '−',
    ',',
    ';',
    ':',
    '(',
    ')',
    '[',
    ']',
    '|',
    '~',
    '*',
    '_',
    'x',
    '×',
    ' ',
    '\t',
    '\u00a0',
    '\u202f',
    '1',
    '`',
    '>',
    '+',
    '•',
    '·',
    '/',
    '≈',
    'a',
    'g',
  ];
  const shapes: Record<string, { before: string; after: string }> = {
    'the run, then a': { before: '', after: 'a' },
    '1 g, the run, then a': { before: '1 g ', after: 'a' },
    'a, the run, then 1 g a': { before: 'a', after: ' 1 g a' },
    'a, the run, then (x 1 g a': { before: 'a', after: '(x 1 g a' },
  };
  // A linear input takes 1 to 10 ms, a quadratic one at least 180 ms: 100 ms leaves a factor of 10 each way.
  // One warm-up, then a timed run; only a run over the bound is repeated (twice at most, the fastest counts),
  // so a load spike on the server cannot fail a linear input while a quadratic one fails all three runs.
  const BOUND_MS = 100;

  function fastestMs(reply: string): number {
    extractAssistantFoodLines(reply);
    let fastest = Infinity;
    for (let attempt = 0; attempt < 3 && fastest >= BOUND_MS; attempt++) {
      const start = Date.now();
      extractAssistantFoodLines(reply);
      fastest = Math.min(fastest, Date.now() - start);
    }
    return fastest;
  }

  it.each(characters)(
    '[FD-11] 10,000 characters of %j, loose and in a code block, in four shapes: under 100 ms',
    (character) => {
      const slow: string[] = [];
      for (const fenced of [false, true]) {
        const total = fenced ? FULL - FENCE_OVERHEAD : FULL;
        for (const [name, { before, after }] of Object.entries(shapes)) {
          const text = before + character.repeat(total - before.length - after.length) + after;
          const reply = fenced ? `\`\`\`\n${text}\n\`\`\`` : text;
          expect(reply.length).toBeLessThanOrEqual(FULL);
          const result = extractAssistantFoodLines(reply);
          // Too long for the extractor would make the timing meaningless.
          expect(result.ok || result.error !== 'tooLong').toBe(true);
          const ms = fastestMs(reply);
          if (ms >= BOUND_MS) slow.push(`${fenced ? 'fenced ' : ''}${name}: ${String(ms)} ms`);
        }
      }
      expect(slow).toEqual([]);
    },
  );
});

describe('property: any answer', () => {
  const food = fc.constantFrom(
    'rice',
    'olive oil',
    'grilled chicken',
    '2% milk',
    'low-fat yogurt',
    'eggs',
  );
  const unit = fc.constantFrom('g', 'ml', 'oz', 'lb', 'kg', 'l', 'fl oz', 'grams');
  const amount = fc.oneof(
    fc.integer({ min: 0, max: 5000 }).map(String),
    fc.double({ min: 0, max: 900, noNaN: true }).map((value) => value.toFixed(2)),
  );
  const noise = fc.constantFrom(
    'Total: 500 kcal',
    '## Lunch',
    'Here is the list:',
    '(35 kcal)',
    'Soup (kcal: 180 kcal)',
    'Soup (calories 250 kcal)',
    '- steamed carrots',
    'Portions are estimates.',
    '---',
    '',
    '31 g protein, 4 g fat',
  );
  const entry = fc
    .tuple(
      food,
      amount,
      unit,
      fc.constantFrom('', '- ', '* ', '1. ', '**'),
      fc.constantFrom(
        '',
        ' (about 2 tsp)',
        ' (165 kcal)',
        ' (kcal: 180 kcal)',
        ' (calories: 250 kcal)',
        ' (energy: 690 kJ)',
        ' (calories 250 kcal)',
        ' (energy 690 kJ)',
        '.',
      ),
    )
    .map(([name, quantity, u, bullet, tail]) => `${bullet}${name} – ~${quantity} ${u}${tail}`);
  const answer = fc
    .array(fc.oneof(entry, noise, fc.string({ maxLength: 40 })), { maxLength: 20 })
    .chain((rows) =>
      fc
        .constantFrom('text', 'plain')
        .map((mode) => (mode === 'text' ? fenced(...rows) : rows.join('\n'))),
    );

  it('[FD-11] items re-parse to their parsed value, are whole numbers of 1 or more, are deterministic and hold no energy unit', () => {
    fc.assert(
      fc.property(answer, (reply) => {
        const first = extractAssistantFoodLines(reply);
        expect(extractAssistantFoodLines(reply)).toEqual(first);
        // The review lists only noAmount and unreadable lines; totals, headings and prose are never shown.
        const shown = first.skipped.filter(
          (entry) => entry.reason === 'noAmount' || entry.reason === 'unreadable',
        );
        const found = [
          ...(first.ok ? first.items : []).map((item) => item.line),
          ...shown.map((entry) => entry.text),
        ];
        for (const text of found) expect(text).not.toMatch(/\b(?:kcal|kj|calories|energy)\b/iu);
        if (!first.ok) return;
        for (const item of first.items) {
          expect(parseFoodLines(item.line)).toEqual({ ok: true, items: [item.parsed] });
          expect(Number.isInteger(item.parsed.amount.quantity)).toBe(true);
          expect(item.parsed.amount.quantity).toBeGreaterThanOrEqual(1);
          expect(item.parsed.source).toBe(item.line);
        }
      }),
      { numRuns: 200, seed: 20261207 },
    );
  });
});

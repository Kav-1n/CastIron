import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { NumberField } from './NumberField';

/**
 * LG-1: a NumberField narrower than its buttons plus its value stacks the value above the − and + buttons instead of
 * drawing the value over the + button. jsdom has no layout, so this checks the container-query wiring; the geometry is
 * measured in `e2e/logger-stepper-overlap.spec.ts`.
 */
describe('NumberField narrow layout (LG-1)', () => {
  function required<T>(node: T | null | undefined, what: string): T {
    if (node == null) throw new Error(`NumberField: no ${what}`);
    return node;
  }

  function parts(name: string) {
    const input = screen.getByRole('textbox', { name });
    const value = required(input.parentElement, 'value wrapper');
    const group = required(value.parentElement, 'group');
    const root = required(group.parentElement, 'root');
    return {
      root,
      group,
      value,
      dec: required(group.querySelector<HTMLElement>('[slot="decrement"]'), 'decrement button'),
      inc: required(group.querySelector<HTMLElement>('[slot="increment"]'), 'increment button'),
    };
  }

  it.each([
    ['default', {}, 'calc(90px+4rem)'],
    ['compact', { size: 'compact' as const }, 'calc(90px+3rem)'],
    ['with a unit', { unit: 's' }, 'calc(90px+5rem)'],
    ['compact with a unit', { size: 'compact' as const, unit: 's' }, 'calc(90px+3rem)'],
  ])('%s: the field is a size container and stacks when narrow', (_, props, width) => {
    render(<NumberField label="Reps" defaultValue={100} {...props} />);
    const { root, group, value, dec, inc } = parts('Reps');
    expect(screen.getByRole('textbox', { name: 'Reps' })).toHaveClass(`@max-[${width}]:min-w-0`);
    const at = `@max-[${width}]:`;
    expect(root).toHaveClass('@container');
    expect(group).toHaveClass(`${at}flex-wrap`);
    expect(value).toHaveClass(`${at}order-first`, `${at}basis-full`, `${at}border-b`);
    expect(dec).toHaveClass(`${at}flex-1`);
    expect(inc).toHaveClass(`${at}flex-1`, `${at}border-l-0`);
  });

  it('keeps the value wrapper unpositioned so the buttons always paint above any overflow', () => {
    render(<NumberField label="Pairs" defaultValue={4} />);
    expect(parts('Pairs').value).not.toHaveClass('relative');
  });

  it('keeps the 44 px buttons and the side-by-side order by default', () => {
    render(<NumberField label="Weight" defaultValue={80} unit="kg" />);
    const { group, dec, inc } = parts('Weight');
    expect(dec).toHaveClass('h-[44px]', 'w-[44px]');
    expect(inc).toHaveClass('h-[44px]', 'w-[44px]');
    expect([...group.children].map((el) => el.getAttribute('slot') ?? 'value')).toEqual([
      'decrement',
      'value',
      'increment',
    ]);
  });
});

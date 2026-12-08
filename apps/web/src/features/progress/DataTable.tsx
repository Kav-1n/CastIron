/** A small read-only data table on React Aria's `Table` (keyboard-navigable, with row and column headers). */
import type { FocusEvent, ReactNode, RefObject } from 'react';
import type { Selection } from 'react-aria-components';
import { Cell, Column, Row, Table, TableBody, TableHeader } from 'react-aria-components';

export interface DataColumn<T> {
  readonly id: string;
  readonly header: string;
  readonly cell: (row: T) => ReactNode;
  /** The first column is the row header by default. */
  readonly numeric?: boolean;
  /** Hides the column below the `sm` breakpoint (it stays in the DOM order for tables that reflow). */
  readonly className?: string;
}

export interface DataTableProps<T> {
  readonly label: string;
  readonly columns: readonly DataColumn<T>[];
  readonly rows: readonly T[];
  readonly rowKey: (row: T, index: number) => string;
  readonly className?: string;
  /** Max height before the body scrolls (CSS length). */
  readonly maxHeight?: string;
  /** Called when the pointer enters (the row) or leaves (`null`) a row. */
  readonly onRowHover?: (row: T | null) => void;
  /** Called with the row key when keyboard or pointer focus lands in a row (a cell or a button in it), `null` when it leaves the table. */
  readonly onRowFocus?: (key: string | null) => void;
  /**
   * Makes rows selectable (one at a time, `aria-selected` on the row). A click or Space on the selected row clears it.
   * `null` is no selection. Rows are read-only without it.
   */
  readonly selectedKey?: string | null;
  readonly onSelectedKeyChange?: (key: string | null) => void;
  /** The scrolling wrapper, for callers that scroll a row into view. */
  readonly containerRef?: RefObject<HTMLDivElement | null>;
}

const ROW_BASE =
  'border-b border-line-subtle outline-none last:border-b-0 odd:bg-surface-raised even:bg-surface-canvas focus-visible:ring-2 focus-visible:ring-focus';
/** A selected row is bold with a thick inset bar and an inset outline, so colour is never its only cue. */
const ROW_SELECTABLE =
  'scroll-my-24 cursor-pointer data-[selected]:font-semibold data-[selected]:shadow-[inset_4px_0_0_0_var(--focus-ring)] data-[selected]:outline data-[selected]:outline-2 data-[selected]:-outline-offset-2 data-[selected]:outline-[var(--focus-ring)]';

export function DataTable<T>({
  label,
  columns,
  rows,
  rowKey,
  className = '',
  maxHeight,
  onRowHover,
  onRowFocus,
  selectedKey,
  onSelectedKeyChange,
  containerRef,
}: DataTableProps<T>) {
  const selectable = selectedKey !== undefined && onSelectedKeyChange !== undefined;
  const changeSelection = (keys: Selection) => {
    if (onSelectedKeyChange === undefined) return;
    if (keys === 'all') return;
    const [first] = keys;
    onSelectedKeyChange(first === undefined ? null : String(first));
  };
  return (
    <div
      ref={containerRef}
      className={`overflow-x-auto overflow-y-auto rounded-[var(--radius-md)] border border-line-subtle ${className}`.trim()}
      style={maxHeight ? { maxHeight } : undefined}
      {...(onRowFocus
        ? {
            onFocus: (event: FocusEvent<HTMLDivElement>) => {
              const row = (event.target as HTMLElement).closest<HTMLElement>('[data-row-key]');
              onRowFocus(row?.dataset['rowKey'] ?? null);
            },
            onBlur: (event: FocusEvent<HTMLDivElement>) => {
              const next = event.relatedTarget as Node | null;
              if (next === null || !event.currentTarget.contains(next)) onRowFocus(null);
            },
          }
        : {})}
    >
      <Table
        aria-label={label}
        className="w-full border-collapse text-left text-[length:var(--text-sm)]"
        {...(selectable
          ? {
              selectionMode: 'single' as const,
              selectedKeys: selectedKey === null ? [] : [selectedKey],
              onSelectionChange: changeSelection,
            }
          : {})}
      >
        <TableHeader className="sticky top-0 bg-surface-sunken text-[length:var(--text-xs)] font-semibold text-fg-muted">
          {columns.map((column, index) => (
            <Column
              key={column.id}
              id={column.id}
              isRowHeader={index === 0}
              className={`border-b border-line-subtle px-3 py-2 ${column.numeric ? 'text-right' : ''} ${column.className ?? ''}`.trim()}
            >
              {column.header}
            </Column>
          ))}
        </TableHeader>
        <TableBody>
          {rows.map((row, rowIndex) => (
            <Row
              key={rowKey(row, rowIndex)}
              id={rowKey(row, rowIndex)}
              data-row-key={rowKey(row, rowIndex)}
              {...(onRowHover
                ? {
                    onHoverStart: () => {
                      onRowHover(row);
                    },
                    onHoverEnd: () => {
                      onRowHover(null);
                    },
                  }
                : {})}
              className={selectable ? `${ROW_BASE} ${ROW_SELECTABLE}` : ROW_BASE}
            >
              {columns.map((column, index) => (
                <Cell
                  key={column.id}
                  className={`px-3 py-2 ${index === 0 ? 'font-medium text-fg' : 'text-fg-muted'} ${column.numeric ? 'text-right tabular-nums' : ''} ${column.className ?? ''}`.trim()}
                >
                  {column.cell(row)}
                </Cell>
              ))}
            </Row>
          ))}
        </TableBody>
      </Table>
    </div>
  );
}

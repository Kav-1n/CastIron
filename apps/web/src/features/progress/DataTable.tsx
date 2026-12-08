/** A small read-only data table on React Aria's `Table` (keyboard-navigable, with row and column headers). */
import type { ReactNode } from 'react';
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
}

export function DataTable<T>({
  label,
  columns,
  rows,
  rowKey,
  className = '',
  maxHeight,
  onRowHover,
}: DataTableProps<T>) {
  return (
    <div
      className={`overflow-x-auto overflow-y-auto rounded-[var(--radius-md)] border border-line-subtle ${className}`.trim()}
      style={maxHeight ? { maxHeight } : undefined}
    >
      <Table
        aria-label={label}
        className="w-full border-collapse text-left text-[length:var(--text-sm)]"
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
              className="border-b border-line-subtle outline-none last:border-b-0 odd:bg-surface-raised even:bg-surface-canvas focus-visible:ring-2 focus-visible:ring-focus"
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

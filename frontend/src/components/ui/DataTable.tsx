import type { Key, ReactNode } from "react";
import { Skeleton } from "./Feedback";

export interface Column<T> {
  key: string;
  header: ReactNode;
  align?: "left" | "right";
  className?: string;
  render: (row: T) => ReactNode;
}

export interface DataTableProps<T> {
  columns: Column<T>[];
  rows: T[];
  rowKey: (row: T) => Key;
  loading?: boolean;
  empty?: ReactNode;
  onRowClick?: (row: T) => void;
  compact?: boolean;
  className?: string;
}

export function DataTable<T>({
  columns,
  rows,
  rowKey,
  loading = false,
  empty,
  onRowClick,
  compact = false,
  className = "",
}: DataTableProps<T>) {
  if (loading && rows.length === 0) {
    return (
      <div className={`space-y-2 p-4 ${className}`}>
        <Skeleton className="h-10 w-full" />
        <Skeleton className="h-10 w-full" />
        <Skeleton className="h-10 w-full" />
      </div>
    );
  }

  if (!loading && rows.length === 0 && empty) {
    return <div className={className}>{empty}</div>;
  }

  const cellPad = compact ? "px-3 py-2 text-xs" : "px-4 py-3 text-sm";

  return (
    <div className={`overflow-x-auto rounded-2xl border border-[var(--border-color)] bg-[var(--bg-secondary)] ${className}`}>
      <table className="w-full border-collapse text-left">
        <thead>
          <tr className="border-b border-[var(--border-color)] bg-[var(--surface-soft)]/70">
            {columns.map((col) => (
              <th
                key={col.key}
                className={`${cellPad} text-xs font-semibold uppercase tracking-wider text-[var(--text-secondary)] ${
                  col.align === "right" ? "text-right" : "text-left"
                } ${col.className ?? ""}`}
              >
                {col.header}
              </th>
            ))}
          </tr>
        </thead>
        <tbody className="divide-y divide-[var(--border-color)]">
          {rows.map((row) => (
            <tr
              key={rowKey(row)}
              onClick={onRowClick ? () => onRowClick(row) : undefined}
              className={
                onRowClick
                  ? "cursor-pointer transition-colors hover:bg-[var(--surface-soft)]/60"
                  : "transition-colors hover:bg-[var(--surface-soft)]/35"
              }
            >
              {columns.map((col) => (
                <td
                  key={col.key}
                  className={`${cellPad} text-[var(--text-primary)] ${
                    col.align === "right" ? "text-right" : "text-left"
                  } ${col.className ?? ""}`}
                >
                  {col.render(row)}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

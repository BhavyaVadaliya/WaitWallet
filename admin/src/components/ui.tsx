import { type ReactNode } from 'react';

export function Card({ children, style }: { children: ReactNode; style?: React.CSSProperties }) {
  return (
    <div className="card" style={style}>
      {children}
    </div>
  );
}

export function PageHead({
  title,
  emoji,
  subtitle,
  actions,
}: {
  title: string;
  emoji?: string;
  subtitle?: string;
  actions?: ReactNode;
}) {
  return (
    <div className="page-head">
      <div>
        <h1>
          {emoji ? `${emoji} ` : ''}
          {title}
        </h1>
        {subtitle ? <div className="page-sub">{subtitle}</div> : null}
      </div>
      {actions ? <div className="row-actions">{actions}</div> : null}
    </div>
  );
}

export function Stat({ label, value, hint }: { label: string; value: ReactNode; hint?: string }) {
  return (
    <Card>
      <div className="stat-label">{label}</div>
      <div className="stat-value">{value}</div>
      {hint ? <div className="stat-hint">{hint}</div> : null}
    </Card>
  );
}

export function Badge({
  children,
  tone = 'neutral',
}: {
  children: ReactNode;
  tone?: 'neutral' | 'green' | 'red' | 'amber' | 'blue';
}) {
  return <span className={`badge ${tone === 'neutral' ? '' : tone}`}>{children}</span>;
}

export function Banner({
  tone = 'info',
  title,
  children,
}: {
  tone?: 'info' | 'warn' | 'danger';
  title: string;
  children?: ReactNode;
}) {
  return (
    <div className={`banner ${tone === 'info' ? '' : tone}`}>
      <strong>{title}</strong>
      {children}
    </div>
  );
}

export function Loading({ label = 'Loading…' }: { label?: string }) {
  return <div className="loading">{label}</div>;
}

export function ErrorBox({ error }: { error: unknown }) {
  const message =
    error instanceof Error
      ? error.message
      : typeof error === 'object' && error !== null && 'message' in error
        ? String((error as { message: unknown }).message)
        : 'Something went wrong.';

  return (
    <div className="error-box">
      <div className="empty-emoji">⚠️</div>
      {message}
    </div>
  );
}

export function Empty({
  emoji = '📭',
  title,
  hint,
}: {
  emoji?: string;
  title: string;
  hint?: string;
}) {
  return (
    <div className="empty">
      <span className="empty-emoji">{emoji}</span>
      <div style={{ fontWeight: 700, color: 'var(--text)' }}>{title}</div>
      {hint ? <div style={{ marginTop: 4 }}>{hint}</div> : null}
    </div>
  );
}

/** A table that renders its own loading, error and empty states. */
export function DataTable<T>({
  columns,
  rows,
  isLoading,
  error,
  emptyTitle,
  emptyHint,
  keyOf,
  footer,
}: {
  columns: { header: string; width?: string; render: (row: T) => ReactNode }[];
  rows: T[] | undefined;
  isLoading?: boolean;
  error?: unknown;
  emptyTitle: string;
  emptyHint?: string;
  keyOf: (row: T) => string;
  footer?: ReactNode;
}) {
  return (
    <div className="table-wrap">
      {isLoading ? (
        <Loading />
      ) : error ? (
        <ErrorBox error={error} />
      ) : !rows || rows.length === 0 ? (
        <Empty title={emptyTitle} hint={emptyHint} />
      ) : (
        <table>
          <thead>
            <tr>
              {columns.map((column) => (
                <th key={column.header} style={column.width ? { width: column.width } : undefined}>
                  {column.header}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.map((row) => (
              <tr key={keyOf(row)}>
                {columns.map((column) => (
                  <td key={column.header}>{column.render(row)}</td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      )}
      {footer}
    </div>
  );
}

export function Pagination({
  page,
  pageSize,
  count,
  onChange,
}: {
  page: number;
  pageSize: number;
  count: number;
  onChange: (next: number) => void;
}) {
  const from = count === 0 ? 0 : page * pageSize + 1;
  const to = Math.min((page + 1) * pageSize, count);
  const hasNext = to < count;

  return (
    <div className="pagination">
      <span>
        {from}–{to} of {count}
      </span>
      <div className="row-actions">
        <button className="btn outline sm" disabled={page === 0} onClick={() => onChange(page - 1)}>
          Previous
        </button>
        <button className="btn outline sm" disabled={!hasNext} onClick={() => onChange(page + 1)}>
          Next
        </button>
      </div>
    </div>
  );
}

export function formatDate(iso: string | null | undefined): string {
  if (!iso) return '—';
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '—';
  return new Intl.DateTimeFormat(undefined, {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  }).format(date);
}

export function formatMoney(amount: number | null | undefined, currency = 'USD'): string {
  if (amount === null || amount === undefined) return '—';
  try {
    return new Intl.NumberFormat(undefined, { style: 'currency', currency }).format(amount);
  } catch {
    return `${currency} ${amount}`;
  }
}

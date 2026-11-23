import { supabase } from './supabase';

export const PAGE_SIZE = 25;

/** Row count for a table, optionally filtered. Cheap: head-only query. */
export async function countRows(
  table: string,
  filter?: (query: ReturnType<typeof baseCount>) => ReturnType<typeof baseCount>,
): Promise<number> {
  let query = baseCount(table);
  if (filter) query = filter(query);

  const { count, error } = await query;
  if (error) throw error;
  return count ?? 0;
}

function baseCount(table: string) {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  return (supabase.from(table as any) as any).select('*', { count: 'exact', head: true });
}

/** Rows created since a cutoff, for the "new this week" style stats. */
export async function countSince(table: string, column: string, since: Date): Promise<number> {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const { count, error } = await (supabase.from(table as any) as any)
    .select('*', { count: 'exact', head: true })
    .gte(column, since.toISOString());

  if (error) throw error;
  return (count as number | null) ?? 0;
}

export function daysAgo(days: number): Date {
  return new Date(Date.now() - days * 86_400_000);
}

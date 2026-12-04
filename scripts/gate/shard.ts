/**
 * Splits a list of checks over parallel CI jobs, e.g. the Lighthouse pages with
 * LIGHTHOUSE_SHARD=2/3. Without a shard, everything runs (the local gate).
 */
export type Shard = { index: number; total: number };

export function parseShard(value: string | undefined): Shard | null {
  if (!value) return null;
  const match = /^(\d+)\/(\d+)$/.exec(value);
  const index = Number(match?.[1]);
  const total = Number(match?.[2]);
  if (!match || total < 1 || index < 1 || index > total)
    throw new Error(`Invalid shard "${value}": use index/total, e.g. 2/3.`);
  return { index, total };
}

/** Round-robin, so neighbouring items (one page in two locales) land on different shards. */
export function takeShard<T>(items: readonly T[], shard: Shard | null): T[] {
  if (!shard) return [...items];
  return items.filter((_, position) => position % shard.total === shard.index - 1);
}

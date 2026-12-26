export interface FeaturablePost {
  date: Date | string | number;
  featured?: boolean;
}

const toTimestamp = (value: Date | string | number): number => {
  const date = value instanceof Date ? value : new Date(value);
  if (Number.isNaN(date.getTime())) {
    throw new Error(`Invalid date value: ${String(value)}`);
  }
  return date.getTime();
};

/* Featured essay selection (spec §4): explicit featured: true leads (newest
   first if multiple are marked), else the newest post overall. */
export const pickFeaturedPost = <T extends FeaturablePost>(
  posts: readonly T[],
): T | null => {
  if (posts.length === 0) return null;
  const sorted = [...posts].sort(
    (a, b) => toTimestamp(b.date) - toTimestamp(a.date),
  );
  return sorted.find((post) => post.featured === true) ?? sorted[0] ?? null;
};

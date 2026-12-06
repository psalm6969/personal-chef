import { normalize } from './planner.mjs';

export function prepareCatalog(entries) {
  const byName = new Map();
  for (const entry of entries) {
    const [label, ...alternatives] = Array.isArray(entry) ? entry : [entry];
    const term = normalize(label);
    if (!term) continue;
    const existing = byName.get(term);
    const aliases = [...new Set([...(existing?.aliases ?? []), ...alternatives.map(normalize)])]
      .filter((alias) => alias && alias !== term);
    byName.set(term, { label: existing?.label ?? label, term, aliases });
  }
  return [...byName.values()];
}

export function catalogMatches(catalog, query, selected, limit = 7) {
  const term = normalize(query);
  if (!term) return [];
  const used = new Set(selected.map(normalize));
  const rank = (candidate) => {
    if (candidate === term) return 0;
    if (candidate.startsWith(term)) return 1;
    if (candidate.includes(' ' + term)) return 2;
    return candidate.includes(term) ? 3 : Infinity;
  };
  return catalog.filter((entry) => !used.has(entry.term)).map((entry) => ({
    label: entry.label, rank: Math.min(rank(entry.term), ...entry.aliases.map((alias) => rank(alias) + 0.25)),
  })).filter((entry) => Number.isFinite(entry.rank)).sort((a, b) => a.rank - b.rank)
    .slice(0, limit).map((entry) => entry.label);
}

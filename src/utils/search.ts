export function getSearchTerms(query: string) {
  return query.trim().toLocaleLowerCase('id-ID').split(/\s+/).filter(Boolean);
}

export function matchesSearch(terms: readonly string[], ...fields: (string | null | undefined)[]) {
  if (!terms.length) return true;
  const values = fields.map((field) => field?.toLocaleLowerCase('id-ID') ?? '');
  return terms.every((term) => values.some((value) => value.includes(term)));
}

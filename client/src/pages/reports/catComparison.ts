// categoryId : id de l'année principale (null = sans catégorie), undefined si absente de cette année.
export type CatRow = {
  category: string;
  categoryId?: number | null;
  /** Un montant par année, année principale en premier. */
  amounts: number[];
};

type CatAmount = { category_id?: number | null; category: string; amount: number };

/** Fusionne les catégories de plusieurs années (principale en premier), triées sur la principale. */
export function buildCatComparison(byYear: CatAmount[][]): CatRow[] {
  const maps = byYear.map((rows) => new Map(rows.map((c) => [c.category, c])));
  const categories = new Set(byYear.flat().map((c) => c.category));
  return Array.from(categories)
    .map((category) => ({
      category,
      categoryId: maps[0].get(category)?.category_id,
      amounts: maps.map((m) => m.get(category)?.amount ?? 0),
    }))
    .sort((a, b) => b.amounts[0] - a.amounts[0]);
}

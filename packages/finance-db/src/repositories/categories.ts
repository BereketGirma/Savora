import { type Category, CategorySchema, type CategoryType } from '@savora/finance-models';
import type { DbDeps, SqlDriver } from '../driver';
import { NotFoundError, parseOrThrow, ValidationError } from '../errors';

interface CategoryRow {
  id: string;
  name: string;
  type: CategoryType;
  is_essential: number;
  minimum_spend_minor: number | null;
  disruption_weight: number;
}

export type CategoryInput = Omit<Category, 'id'>;

function toCategory(row: CategoryRow): Category {
  return {
    id: row.id,
    name: row.name,
    type: row.type,
    isEssential: row.is_essential === 1,
    minimumSpendMinor: row.minimum_spend_minor,
    disruptionWeight: row.disruption_weight,
  };
}

function isUniqueViolation(error: unknown): boolean {
  return error instanceof Error && /UNIQUE constraint failed/i.test(error.message);
}

export function createCategoryRepository(db: SqlDriver, deps: DbDeps) {
  return {
    async list(): Promise<Category[]> {
      const rows = await db.all<CategoryRow>(
        `SELECT * FROM categories
          ORDER BY CASE type WHEN 'expense' THEN 0 WHEN 'income' THEN 1 ELSE 2 END,
                   name COLLATE NOCASE`,
      );
      return rows.map(toCategory);
    },

    async get(id: string): Promise<Category> {
      const row = await db.first<CategoryRow>('SELECT * FROM categories WHERE id = ?', [id]);
      if (!row) throw new NotFoundError('Category');
      return toCategory(row);
    },

    async create(input: CategoryInput): Promise<Category> {
      const category = parseOrThrow(() =>
        CategorySchema.parse({ ...input, id: deps.generateId() }),
      );
      try {
        await db.run(
          `INSERT INTO categories (id, name, type, is_essential, minimum_spend_minor, disruption_weight)
           VALUES (?, ?, ?, ?, ?, ?)`,
          [
            category.id,
            category.name,
            category.type,
            category.isEssential ? 1 : 0,
            category.minimumSpendMinor,
            category.disruptionWeight,
          ],
        );
      } catch (error) {
        if (isUniqueViolation(error))
          throw new ValidationError(`"${category.name}" already exists`);
        throw error;
      }
      return category;
    },

    async update(id: string, input: CategoryInput): Promise<Category> {
      const category = parseOrThrow(() => CategorySchema.parse({ ...input, id }));
      try {
        const result = await db.run(
          `UPDATE categories
              SET name = ?, type = ?, is_essential = ?, minimum_spend_minor = ?, disruption_weight = ?
            WHERE id = ?`,
          [
            category.name,
            category.type,
            category.isEssential ? 1 : 0,
            category.minimumSpendMinor,
            category.disruptionWeight,
            id,
          ],
        );
        if (result.changes === 0) throw new NotFoundError('Category');
      } catch (error) {
        if (isUniqueViolation(error))
          throw new ValidationError(`"${category.name}" already exists`);
        throw error;
      }
      return category;
    },

    /** Transactions in the category become uncategorized (ON DELETE SET NULL). */
    async delete(id: string): Promise<void> {
      const result = await db.run('DELETE FROM categories WHERE id = ?', [id]);
      if (result.changes === 0) throw new NotFoundError('Category');
    },
  };
}

export type CategoryRepository = ReturnType<typeof createCategoryRepository>;

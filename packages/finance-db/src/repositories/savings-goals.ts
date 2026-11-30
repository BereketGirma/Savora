import {
  type GoalPriority,
  type IsoDate,
  type MinorUnits,
  type SavingsGoal,
  SavingsGoalSchema,
} from '@savora/finance-models';
import type { DbDeps, SqlDriver } from '../driver';
import { NotFoundError, parseOrThrow, ValidationError } from '../errors';

interface SavingsGoalRow {
  id: string;
  name: string;
  target_amount_minor: number;
  current_amount_minor: number;
  currency: string;
  deadline: string | null;
  priority: GoalPriority;
  monthly_contribution_minor: number | null;
  linked_account_id: string | null;
  created_at: string;
}

export interface SavingsGoalInput {
  name: string;
  targetAmountMinor: MinorUnits;
  currentAmountMinor: MinorUnits;
  currency: string;
  deadline: IsoDate | null;
  priority: GoalPriority;
  monthlyContributionMinor: MinorUnits | null;
  linkedAccountId: string | null;
}

function toGoal(row: SavingsGoalRow): SavingsGoal {
  return {
    id: row.id,
    name: row.name,
    targetAmountMinor: row.target_amount_minor,
    currentAmountMinor: row.current_amount_minor,
    currency: row.currency,
    deadline: row.deadline,
    priority: row.priority,
    monthlyContributionMinor: row.monthly_contribution_minor,
    linkedAccountId: row.linked_account_id,
    createdAt: row.created_at,
  };
}

export function createSavingsGoalRepository(db: SqlDriver, deps: DbDeps) {
  /** A linked account must exist and use the goal's currency. */
  async function checkLinkedAccount(tx: SqlDriver, goal: SavingsGoal): Promise<void> {
    if (!goal.linkedAccountId) return;
    const account = await tx.first<{ currency: string }>(
      'SELECT currency FROM accounts WHERE id = ?',
      [goal.linkedAccountId],
    );
    if (!account) throw new ValidationError('Choose an existing account to link');
    if (account.currency !== goal.currency) {
      throw new ValidationError(
        `The linked account uses ${account.currency}, but this goal uses ${goal.currency}`,
      );
    }
  }

  return {
    async list(): Promise<SavingsGoal[]> {
      const rows = await db.all<SavingsGoalRow>(
        `SELECT * FROM savings_goals
          ORDER BY CASE priority WHEN 'high' THEN 0 WHEN 'medium' THEN 1 ELSE 2 END,
                   deadline IS NULL, deadline, created_at`,
      );
      return rows.map(toGoal);
    },

    async get(id: string): Promise<SavingsGoal> {
      const row = await db.first<SavingsGoalRow>('SELECT * FROM savings_goals WHERE id = ?', [id]);
      if (!row) throw new NotFoundError('Goal');
      return toGoal(row);
    },

    async create(input: SavingsGoalInput): Promise<SavingsGoal> {
      return db.transaction(async (tx) => {
        const goal = parseOrThrow(() =>
          SavingsGoalSchema.parse({ ...input, id: deps.generateId(), createdAt: deps.now() }),
        );
        await checkLinkedAccount(tx, goal);
        await tx.run(
          `INSERT INTO savings_goals (id, name, target_amount_minor, current_amount_minor, currency,
             deadline, priority, monthly_contribution_minor, linked_account_id, created_at)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
          [
            goal.id,
            goal.name,
            goal.targetAmountMinor,
            goal.currentAmountMinor,
            goal.currency,
            goal.deadline,
            goal.priority,
            goal.monthlyContributionMinor,
            goal.linkedAccountId,
            goal.createdAt,
          ],
        );
        return goal;
      });
    },

    async update(id: string, input: SavingsGoalInput): Promise<SavingsGoal> {
      return db.transaction(async (tx) => {
        const row = await tx.first<SavingsGoalRow>('SELECT * FROM savings_goals WHERE id = ?', [
          id,
        ]);
        if (!row) throw new NotFoundError('Goal');
        const goal = parseOrThrow(() => SavingsGoalSchema.parse({ ...toGoal(row), ...input }));
        await checkLinkedAccount(tx, goal);
        await tx.run(
          `UPDATE savings_goals
              SET name = ?, target_amount_minor = ?, current_amount_minor = ?, currency = ?,
                  deadline = ?, priority = ?, monthly_contribution_minor = ?, linked_account_id = ?
            WHERE id = ?`,
          [
            goal.name,
            goal.targetAmountMinor,
            goal.currentAmountMinor,
            goal.currency,
            goal.deadline,
            goal.priority,
            goal.monthlyContributionMinor,
            goal.linkedAccountId,
            id,
          ],
        );
        return goal;
      });
    },

    async delete(id: string): Promise<void> {
      const result = await db.run('DELETE FROM savings_goals WHERE id = ?', [id]);
      if (result.changes === 0) throw new NotFoundError('Goal');
    },
  };
}

export type SavingsGoalRepository = ReturnType<typeof createSavingsGoalRepository>;

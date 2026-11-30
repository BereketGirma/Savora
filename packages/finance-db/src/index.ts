import type { DbDeps, SqlDriver } from './driver';
import { createAccountRepository } from './repositories/accounts';
import { createCategoryRepository } from './repositories/categories';
import { createImportMappingRepository } from './repositories/import-mappings';
import { createSavingsGoalRepository } from './repositories/savings-goals';
import { createSavingsScenarioRepository } from './repositories/savings-scenarios';
import { createTransactionRepository } from './repositories/transactions';

export * from './driver';
export * from './errors';
export * from './migrations';
export * from './default-categories';
export * from './repositories/accounts';
export * from './repositories/categories';
export * from './repositories/transactions';
export * from './repositories/import-mappings';
export * from './repositories/savings-goals';
export * from './repositories/savings-scenarios';

export function createRepositories(db: SqlDriver, deps: DbDeps) {
  return {
    accounts: createAccountRepository(db, deps),
    categories: createCategoryRepository(db, deps),
    transactions: createTransactionRepository(db, deps),
    importMappings: createImportMappingRepository(db, deps),
    savingsGoals: createSavingsGoalRepository(db, deps),
    savingsScenarios: createSavingsScenarioRepository(db, deps),
  };
}

export type Repositories = ReturnType<typeof createRepositories>;

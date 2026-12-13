import { createInitialDatabase } from '../data/presets';
import { AppDatabase } from '../types';

const STORAGE_KEYS = {
  db: 'datapro_v2_database',
} as const;

/**
 * Repositorio de datos desacoplado.
 * Implementa contratos asincronos listos para migrar a Supabase sin cambiar la UI ni la logica contable.
 */
export const dataRepository = {
  loadDatabaseSync(): AppDatabase {
    try {
      const raw = localStorage.getItem(STORAGE_KEYS.db);
      if (!raw) {
        const initial = createInitialDatabase();
        localStorage.setItem(STORAGE_KEYS.db, JSON.stringify(initial));
        return initial;
      }
      const parsed = JSON.parse(raw) as Partial<AppDatabase>;
      const fallback = createInitialDatabase();
      return {
        config: {
          ...fallback.config,
          ...parsed.config,
          features: {
            ...fallback.config.features,
            ...(parsed.config?.features ?? {}),
          },
        },
        products: parsed.products ?? fallback.products,
        thirdParties: parsed.thirdParties ?? fallback.thirdParties,
        invoices: parsed.invoices ?? fallback.invoices,
        purchases: parsed.purchases ?? fallback.purchases,
        cxc: parsed.cxc ?? fallback.cxc,
        cxp: parsed.cxp ?? fallback.cxp,
        expenses: parsed.expenses ?? fallback.expenses,
        registers: parsed.registers ?? fallback.registers,
        users: (parsed.users ?? fallback.users).map((u) =>
          u.id === 'u-2' && u.pin === '1111' ? { ...u, pin: '1' } : u
        ),
        invoiceTemplates: parsed.invoiceTemplates ?? fallback.invoiceTemplates,
        labelTemplates: parsed.labelTemplates ?? fallback.labelTemplates,
        webOrders: parsed.webOrders ?? fallback.webOrders ?? [],
      };
    } catch {
      const initial = createInitialDatabase();
      localStorage.setItem(STORAGE_KEYS.db, JSON.stringify(initial));
      return initial;
    }
  },

  async loadDatabase(): Promise<AppDatabase> {
    return this.loadDatabaseSync();
  },

  saveDatabaseSync(db: AppDatabase): void {
    localStorage.setItem(STORAGE_KEYS.db, JSON.stringify(db));
  },

  async saveDatabase(db: AppDatabase): Promise<void> {
    this.saveDatabaseSync(db);
  },

  async resetDatabase(): Promise<AppDatabase> {
    const fresh = createInitialDatabase();
    this.saveDatabaseSync(fresh);
    return fresh;
  },
};

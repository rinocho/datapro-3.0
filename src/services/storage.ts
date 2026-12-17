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
      const deletedClientDocs = new Set([
        'V-12345678',
        'V-77777777',
        'V-12.345.678',
        'V-99999999',
      ]);
      const baseThirdParties = (parsed.thirdParties ?? fallback.thirdParties).filter(
        (t) =>
          t.id !== 'c-1' &&
          t.id !== 'c-2' &&
          t.id !== 'pr-1' &&
          t.id !== 'pr-2' &&
          !t.name.includes('INVERSIONES EL PROGRESO') &&
          !t.name.includes('DISTRIBUIDORA MAYORISTA NACIONAL') &&
          !t.name.includes('SUMINISTROS INTEGRALES DEL CENTRO') &&
          !deletedClientDocs.has(t.rif.trim().toUpperCase())
      );
      const defaultSuppliers = fallback.thirdParties.filter((t) => t.type === 'Proveedor');
      const cleanedThirdParties = [...baseThirdParties];
      for (const sup of defaultSuppliers) {
        if (
          !cleanedThirdParties.some(
            (t) => t.type === 'Proveedor' && t.name.trim().toUpperCase() === sup.name.toUpperCase()
          )
        ) {
          cleanedThirdParties.push(sup);
        }
      }
      const cleanedInvoices = (parsed.invoices ?? fallback.invoices).filter(
        (inv) => inv.id !== 'inv-1' && inv.id !== 'inv-2'
      );
      const cleanedPurchases = (parsed.purchases ?? fallback.purchases).filter(
        (pur) => pur.id !== 'pur-1'
      );
      const cleanedCxc = (parsed.cxc ?? fallback.cxc).filter(
        (item) => item.id !== 'cxc-1' && !item.clientName.includes('INVERSIONES EL PROGRESO')
      );
      const cleanedCxp = (parsed.cxp ?? fallback.cxp).filter(
        (item) => item.id !== 'cxp-1'
      );
      const cleanedExpenses = (parsed.expenses ?? fallback.expenses).filter(
        (exp) => exp.id !== 'exp-1'
      );
      const cleanedRegisters = (parsed.registers ?? fallback.registers).map((reg) => {
        if (reg.id !== 'caja-01') return reg;
        const hasDemoSale = reg.movements.some((m) => m.id === 'm-2');
        if (!hasDemoSale) return reg;
        return {
          ...reg,
          currentUsd: Number(Math.max(0, reg.currentUsd - 45.5).toFixed(2)),
          movements: reg.movements.filter((m) => m.id !== 'm-2'),
        };
      });

      const cleanedProducts = (parsed.products ?? fallback.products).filter(
        (p) => !/^(p|b|s|f|r)-\d+$/.test(p.id)
      );

      const applyLeanDefaults = !localStorage.getItem('datapro_capibiker_lean_v1');
      if (applyLeanDefaults) {
        localStorage.setItem('datapro_capibiker_lean_v1', '1');
      }

      const migrated: AppDatabase = {
        config: {
          ...fallback.config,
          ...parsed.config,
          features: applyLeanDefaults
            ? { ...fallback.config.features }
            : {
                ...fallback.config.features,
                ...(parsed.config?.features ?? {}),
              },
        },
        products: cleanedProducts,
        thirdParties: cleanedThirdParties,
        invoices: cleanedInvoices,
        purchases: cleanedPurchases,
        cxc: cleanedCxc,
        cxp: cleanedCxp,
        expenses: cleanedExpenses,
        registers: cleanedRegisters,
        users: (parsed.users ?? fallback.users).map((u) =>
          u.id === 'u-2' && u.pin === '1111' ? { ...u, pin: '1' } : u
        ),
        invoiceTemplates: parsed.invoiceTemplates ?? fallback.invoiceTemplates,
        labelTemplates: parsed.labelTemplates ?? fallback.labelTemplates,
        webOrders: parsed.webOrders ?? fallback.webOrders ?? [],
      };
      localStorage.setItem(STORAGE_KEYS.db, JSON.stringify(migrated));
      return migrated;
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

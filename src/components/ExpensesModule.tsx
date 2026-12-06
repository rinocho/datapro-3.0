import React, { useEffect, useRef, useState } from 'react';
import { AppDatabase, Expense, ExpenseCategory, PaymentMethod } from '../types';
import { formatMoney, nowTimeStr, todayIso, uid } from '../utils/format';
import { handleFormEnterNavigation, scrollSelectedIntoView } from '../utils/keyboard';

interface ExpensesModuleProps {
  db: AppDatabase;
  onUpdateDb: (updater: (prev: AppDatabase) => AppDatabase) => void;
}

const CATEGORIES: ExpenseCategory[] = [
  'Alquiler',
  'Servicios',
  'Nomina',
  'Fletes',
  'Papeleria',
  'Mantenimiento',
  'Otros',
];

export const ExpensesModule: React.FC<ExpensesModuleProps> = ({ db, onUpdateDb }) => {
  const { config, expenses } = db;
  const f = config.features;

  const [date, setDate] = useState(todayIso());
  const [category, setCategory] = useState<ExpenseCategory>('Servicios');
  const [description, setDescription] = useState('');
  const [currency, setCurrency] = useState<'USD' | 'Bs'>('USD');
  const [amount, setAmount] = useState('');
  const [paymentMethod, setPaymentMethod] = useState<PaymentMethod>('Efectivo USD');
  const [receiptNumber, setReceiptNumber] = useState('');
  const [cursor, setCursor] = useState(0);
  const tableScrollRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    scrollSelectedIntoView(tableScrollRef.current);
  }, [cursor, expenses.length]);

  const registerExpense = (e: React.FormEvent) => {
    e.preventDefault();
    const amt = parseFloat(amount) || 0;
    if (!description.trim() || amt <= 0) return;

    const amountUsd =
      currency === 'Bs' && f.dualCurrency
        ? Number((amt / config.exchangeRate).toFixed(2))
        : Number(amt.toFixed(2));

    const newExp: Expense = {
      id: uid('exp'),
      date,
      category,
      description: description.trim().toUpperCase(),
      amountUsd,
      currency,
      amountOriginal: amt,
      paymentMethod,
      receiptNumber: receiptNumber.trim().toUpperCase() || 'S/N',
      registerId: config.activeRegisterId,
    };

    onUpdateDb((prev) => {
      const isCash = paymentMethod === 'Efectivo USD' || paymentMethod === 'Efectivo Bs';
      const updatedRegisters = prev.registers.map((r) => {
        if (!isCash || r.id !== prev.config.activeRegisterId) return r;
        const decUsd = paymentMethod === 'Efectivo USD' ? amountUsd : 0;
        const decBs = paymentMethod === 'Efectivo Bs' ? amt : 0;
        return {
          ...r,
          currentUsd: Number((r.currentUsd - decUsd).toFixed(2)),
          currentBs: Number((r.currentBs - decBs).toFixed(2)),
          movements: [
            ...r.movements,
            {
              id: uid('mov'),
              timestamp: `${date} ${nowTimeStr().slice(0, 5)}`,
              type: 'Gasto' as const,
              description: `${category.toUpperCase()}: ${newExp.description}`,
              amountUsd: -decUsd,
              amountBs: -decBs,
            },
          ],
        };
      });

      return {
        ...prev,
        expenses: [newExp, ...prev.expenses],
        registers: updatedRegisters,
      };
    });

    setDescription('');
    setAmount('');
    setReceiptNumber('');
  };

  const totalUsd = expenses.reduce((s, e) => s + e.amountUsd, 0);

  const handleKeyDown = (e: React.KeyboardEvent) => {
    const tag = (document.activeElement as HTMLElement | null)?.tagName.toLowerCase();
    const inField = tag === 'input' || tag === 'select';
    if (e.key === 'PageDown') {
      e.preventDefault();
      setCursor((c) => Math.min(c + 6, Math.max(expenses.length - 1, 0)));
    } else if (e.key === 'PageUp') {
      e.preventDefault();
      setCursor((c) => Math.max(c - 6, 0));
    } else if (!inField && e.key === 'ArrowDown') {
      e.preventDefault();
      setCursor((c) => Math.min(c + 1, Math.max(expenses.length - 1, 0)));
    } else if (!inField && e.key === 'ArrowUp') {
      e.preventDefault();
      setCursor((c) => Math.max(c - 1, 0));
    }
  };

  return (
    <div tabIndex={0} onKeyDown={handleKeyDown} className="flex h-full flex-col gap-2 overflow-hidden p-2 text-xs outline-none">
      <div className="dos-box-inner flex items-center justify-between px-3 py-1.5">
        <span className="font-bold text-[#FFFF55]">CONTROL DE GASTOS OPERATIVOS</span>
        <span className="font-bold text-[#FF5555]">
          TOTAL EGRESOS: {config.primaryCurrencySymbol}{formatMoney(totalUsd)}
        </span>
      </div>

      <form
        data-dos-form
        onKeyDown={handleFormEnterNavigation}
        onSubmit={registerExpense}
        className="dos-box grid grid-cols-1 gap-2 p-2 md:grid-cols-6"
      >
        <div>
          <label className="block text-[#55FFFF]">FECHA</label>
          <input type="date" value={date} onChange={(e) => setDate(e.target.value)} className="w-full px-1 py-1" />
        </div>
        <div>
          <label className="block text-[#55FFFF]">CATEGORIA</label>
          <select autoFocus value={category} onChange={(e) => setCategory(e.target.value as ExpenseCategory)} className="w-full px-1 py-1">
            {CATEGORIES.map((c) => (
              <option key={c} value={c}>{c.toUpperCase()}</option>
            ))}
          </select>
        </div>
        <div className="md:col-span-2">
          <label className="block text-[#55FFFF]">DESCRIPCION DEL GASTO *</label>
          <input
            required
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            placeholder="Ej: Pago electricidad, flete..."
            className="w-full px-2 py-1"
          />
        </div>
        <div>
          <label className="block text-[#55FFFF]">MONTO ({f.dualCurrency ? currency : config.primaryCurrencySymbol}) *</label>
          <div className="flex gap-1">
            {f.dualCurrency && (
              <select value={currency} onChange={(e) => setCurrency(e.target.value as 'USD' | 'Bs')} className="px-1 py-1">
                <option value="USD">{config.primaryCurrencySymbol}</option>
                <option value="Bs">{config.secondaryCurrencySymbol}</option>
              </select>
            )}
            <input
              required
              type="number"
              step="0.01"
              min="0.01"
              value={amount}
              onChange={(e) => setAmount(e.target.value)}
              className="w-full px-2 py-1 text-right"
            />
          </div>
        </div>
        <div>
          <label className="block text-[#55FFFF]">METODO / COMPROBANTE</label>
          <div className="flex gap-1">
            <select value={paymentMethod} onChange={(e) => setPaymentMethod(e.target.value as PaymentMethod)} className="w-full px-1 py-1">
              <option value="Efectivo USD">EFEC USD</option>
              {f.dualCurrency && <option value="Efectivo Bs">EFEC BS</option>}
              <option value="Transferencia">TRANSF</option>
              <option value="Pago Movil">P.MOVIL</option>
            </select>
            <input
              value={receiptNumber}
              onChange={(e) => setReceiptNumber(e.target.value)}
              placeholder="REC#"
              className="w-16 px-1 py-1"
            />
          </div>
        </div>

        <div className="flex justify-end md:col-span-6">
          <button type="submit" className="border border-[#55FF55] bg-[#00AA00] px-4 py-1 font-bold text-black">
            REGISTRAR GASTO
          </button>
        </div>
      </form>

      <div ref={tableScrollRef} className="dos-box-inner flex-1 overflow-auto">
        <table className="w-full border-collapse">
          <thead className="sticky top-0 bg-[#000080] text-[#55FFFF]">
            <tr className="border-b border-[#00AAAA]">
              <th className="px-2 py-1 text-left">FECHA</th>
              <th className="px-2 py-1 text-left">CATEGORIA</th>
              <th className="px-2 py-1 text-left">DESCRIPCION</th>
              <th className="px-2 py-1 text-left">METODO</th>
              <th className="px-2 py-1 text-left">COMPROBANTE</th>
              <th className="px-2 py-1 text-right">MONTO {config.primaryCurrencySymbol}</th>
            </tr>
          </thead>
          <tbody>
            {expenses.map((exp, idx) => (
              <tr
                key={exp.id}
                onClick={() => setCursor(idx)}
                className={`border-b border-[#003377] ${idx === cursor ? 'dos-selected-row' : 'hover:bg-[#002299]'}`}
              >
                <td className="px-2 py-1">{exp.date}</td>
                <td className="px-2 py-1 font-bold text-[#FFFF55]">{exp.category.toUpperCase()}</td>
                <td className="px-2 py-1">{exp.description}</td>
                <td className="px-2 py-1">{exp.paymentMethod}</td>
                <td className="px-2 py-1">{exp.receiptNumber}</td>
                <td className="px-2 py-1 text-right font-bold text-[#FF5555]">{formatMoney(exp.amountUsd)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
};

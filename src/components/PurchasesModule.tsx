import React, { useEffect, useRef, useState } from 'react';
import {
  AccountPayable,
  AppDatabase,
  PaymentCondition,
  Product,
  Purchase,
  PurchaseLine,
  ThirdParty,
} from '../types';
import { addDaysIso, formatMoney, nowTimeStr, todayIso, uid } from '../utils/format';
import { handleFormEnterNavigation, scrollSelectedIntoView } from '../utils/keyboard';

interface PurchasesModuleProps {
  db: AppDatabase;
  onUpdateDb: (updater: (prev: AppDatabase) => AppDatabase) => void;
  onOpenProductSearch: (cb: (p: Product) => void) => void;
  onOpenSupplierSearch: (cb: (p: ThirdParty) => void) => void;
  registerF2Handler: (fn: (() => void) | null) => void;
  registerF3Handler: (fn: (() => void) | null) => void;
  registerF5Handler: (fn: (() => void) | null) => void;
}

export const PurchasesModule: React.FC<PurchasesModuleProps> = ({
  db,
  onUpdateDb,
  onOpenProductSearch,
  onOpenSupplierSearch,
  registerF2Handler,
  registerF3Handler,
  registerF5Handler,
}) => {
  const { config, thirdParties } = db;
  const f = config.features;
  const defaultSupplier = thirdParties.find((t) => t.type === 'Proveedor');

  const [supplier, setSupplier] = useState<ThirdParty | undefined>(defaultSupplier);
  const [supplierInvoice, setSupplierInvoice] = useState('');
  const [date, setDate] = useState(todayIso());
  const [condition, setCondition] = useState<PaymentCondition>('Contado');
  const [lines, setLines] = useState<PurchaseLine[]>([]);
  const [selectedLineIdx, setSelectedLineIdx] = useState(0);
  const [msg, setMsg] = useState<string | null>(null);
  const tableScrollRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    scrollSelectedIntoView(tableScrollRef.current);
  }, [selectedLineIdx, lines.length]);

  useEffect(() => {
    registerF2Handler(() => () => onOpenProductSearch(addLine));
    registerF3Handler(() => () => onOpenSupplierSearch((s) => setSupplier(s)));
    registerF5Handler(() => () => processPurchase());
    return () => {
      registerF2Handler(null);
      registerF3Handler(null);
      registerF5Handler(null);
    };
  });

  const addLine = (p: Product) => {
    setLines((prev) => {
      if (prev.some((l) => l.productId === p.id)) return prev;
      return [
        ...prev,
        {
          productId: p.id,
          code: p.code,
          description: p.description,
          qty: 1,
          costUsd: p.costUsd,
          subtotalUsd: p.costUsd,
        },
      ];
    });
  };

  const updateLine = (idx: number, field: 'qty' | 'costUsd', value: number) => {
    setLines((prev) =>
      prev.map((l, i) => {
        if (i !== idx) return l;
        const next = { ...l, [field]: Math.max(0, value) };
        next.subtotalUsd = Number((next.qty * next.costUsd).toFixed(2));
        return next;
      })
    );
  };

  const totalUsd = lines.reduce((s, l) => s + l.subtotalUsd, 0);
  const ivaFactor = f.taxIva ? config.ivaRate / 100 : 0;
  const baseUsd = ivaFactor > 0 ? totalUsd / (1 + ivaFactor) : totalUsd;
  const ivaUsd = totalUsd - baseUsd;
  const totalBs = totalUsd * config.exchangeRate;

  const processPurchase = () => {
    if (!supplier || !supplierInvoice.trim() || lines.length === 0) {
      setMsg('COMPLETE PROVEEDOR, NRO FACTURA Y AL MENOS UN PRODUCTO.');
      return;
    }

    const purchase: Purchase = {
      id: uid('pur'),
      supplierInvoice: supplierInvoice.trim().toUpperCase(),
      date,
      supplierId: supplier.id,
      supplierRif: supplier.rif,
      supplierName: supplier.name,
      condition,
      exchangeRate: config.exchangeRate,
      ivaRate: f.taxIva ? config.ivaRate : 0,
      baseUsd: Number(baseUsd.toFixed(2)),
      ivaUsd: Number(ivaUsd.toFixed(2)),
      totalUsd: Number(totalUsd.toFixed(2)),
      totalBs: Number(totalBs.toFixed(2)),
      lines: [...lines],
    };

    onUpdateDb((prev) => {
      // Increment stock & update costUsd
      const updatedProducts = prev.products.map((p) => {
        const match = lines.find((l) => l.productId === p.id);
        if (!match) return p;
        return {
          ...p,
          stock: Number((p.stock + match.qty).toFixed(3)),
          costUsd: match.costUsd > 0 ? match.costUsd : p.costUsd,
        };
      });

      // Add CxP if Credito
      const newCxp: AccountPayable[] =
        condition === 'Credito'
          ? [
              ...prev.cxp,
              {
                id: uid('cxp'),
                purchaseId: purchase.id,
                supplierInvoice: purchase.supplierInvoice,
                supplierId: supplier.id,
                supplierRif: supplier.rif,
                supplierName: supplier.name,
                issueDate: date,
                dueDate: addDaysIso(date, 30),
                totalUsd: purchase.totalUsd,
                paidUsd: 0,
                balanceUsd: purchase.totalUsd,
                status: 'Pendiente',
                payments: [],
              },
            ]
          : prev.cxp;

      // Deduct from active register if Contado
      const updatedRegisters = prev.registers.map((r) => {
        if (r.id !== prev.config.activeRegisterId || condition === 'Credito') return r;
        return {
          ...r,
          currentUsd: Number((r.currentUsd - purchase.totalUsd).toFixed(2)),
          movements: [
            ...r.movements,
            {
              id: uid('mov'),
              timestamp: `${date} ${nowTimeStr().slice(0, 5)}`,
              type: 'Compra' as const,
              description: `COMPRA FAC ${purchase.supplierInvoice}`,
              amountUsd: -purchase.totalUsd,
              amountBs: 0,
            },
          ],
        };
      });

      return {
        ...prev,
        products: updatedProducts,
        purchases: [purchase, ...prev.purchases],
        cxp: newCxp,
        registers: updatedRegisters,
      };
    });

    setLines([]);
    setSupplierInvoice('');
    setMsg(`COMPRA ${purchase.supplierInvoice} REGISTRADA. INVENTARIO ACTUALIZADO.`);
  };

  const savePurchase = (e: React.FormEvent) => {
    e.preventDefault();
    processPurchase();
  };

  const handleFormAndTableKeyDown = (e: React.KeyboardEvent<HTMLFormElement>) => {
    const tag = (e.target as HTMLElement)?.tagName;
    if (tag !== 'INPUT' && tag !== 'SELECT' && lines.length > 0) {
      if (e.key === 'ArrowDown') {
        e.preventDefault();
        setSelectedLineIdx((i) => Math.min(i + 1, lines.length - 1));
        return;
      }
      if (e.key === 'ArrowUp') {
        e.preventDefault();
        setSelectedLineIdx((i) => Math.max(i - 1, 0));
        return;
      }
      if (e.key === 'Delete') {
        e.preventDefault();
        setLines((prev) => prev.filter((_, idx) => idx !== selectedLineIdx));
        setSelectedLineIdx((i) => Math.max(i - 1, 0));
        return;
      }
    }
    handleFormEnterNavigation(e);
  };

  return (
    <form
      data-dos-form
      onKeyDown={handleFormAndTableKeyDown}
      onSubmit={savePurchase}
      className="flex h-full flex-col gap-2 overflow-hidden p-2 text-xs"
    >
      <div className="dos-box-inner flex flex-wrap items-center justify-between gap-2 px-3 py-1.5">
        <span className="font-bold text-[#FFFF55]">INGRESO DE COMPRAS A PROVEEDORES</span>
        <button
          type="button"
          onClick={() => onOpenProductSearch(addLine)}
          className="border border-[#55FFFF] bg-[#00AAAA] px-3 py-0.5 font-bold text-black"
        >
          [F2] AGREGAR ARTICULO COMPRADO
        </button>
      </div>

      <div className="dos-box grid grid-cols-1 gap-2 p-2 md:grid-cols-4">
        <div className="md:col-span-2">
          <label className="block text-[#55FFFF]">PROVEEDOR</label>
          <div className="flex gap-1">
            <input
              readOnly
              value={supplier ? `${supplier.rif} - ${supplier.name}` : 'SIN PROVEEDOR'}
              className="flex-1 px-2 py-1"
            />
            <button
              type="button"
              onClick={() => onOpenSupplierSearch((s) => setSupplier(s))}
              className="border border-[#55FFFF] bg-[#00AAAA] px-2 font-bold text-black"
            >
              [F3]
            </button>
          </div>
        </div>
        <div>
          <label className="block text-[#55FFFF]">NRO FACTURA PROVEEDOR *</label>
          <input
            autoFocus
            required
            value={supplierInvoice}
            onChange={(e) => setSupplierInvoice(e.target.value)}
            placeholder="FAC-000123"
            className="w-full px-2 py-1"
          />
        </div>
        <div className="grid grid-cols-2 gap-1">
          <div>
            <label className="block text-[#55FFFF]">FECHA</label>
            <input type="date" value={date} onChange={(e) => setDate(e.target.value)} className="w-full px-1 py-1" />
          </div>
          <div>
            <label className="block text-[#55FFFF]">CONDICION</label>
            <select
              value={condition}
              onChange={(e) => setCondition(e.target.value as PaymentCondition)}
              className="w-full px-1 py-1"
            >
              <option value="Contado">CONTADO</option>
              <option value="Credito">CREDITO (CxP)</option>
            </select>
          </div>
        </div>
      </div>

      {msg && <div className="border border-[#55FF55] bg-[#004400] px-2 py-1 font-bold text-[#55FF55]">{msg}</div>}

      <div ref={tableScrollRef} className="dos-box-inner flex-1 overflow-auto">
        <table className="w-full border-collapse text-xs">
          <thead className="sticky top-0 bg-[#000080] text-[#55FFFF]">
            <tr className="border-b border-[#00AAAA]">
              <th className="px-2 py-1 text-left">CODIGO</th>
              <th className="px-2 py-1 text-left">DESCRIPCION</th>
              <th className="px-2 py-1 text-right">CANTIDAD</th>
              <th className="px-2 py-1 text-right">COSTO UNIT ({config.primaryCurrencySymbol})</th>
              <th className="px-2 py-1 text-right">SUBTOTAL ({config.primaryCurrencySymbol})</th>
              <th className="px-2 py-1 text-center">QUITAR</th>
            </tr>
          </thead>
          <tbody>
            {lines.length === 0 && (
              <tr>
                <td colSpan={6} className="py-8 text-center text-[#AAAAAA]">
                  AGREGUE LOS PRODUCTOS DE LA FACTURA DE COMPRA CON [F2] PARA SUMAR AL INVENTARIO.
                </td>
              </tr>
            )}
            {lines.map((l, idx) => (
              <tr
                key={l.productId}
                onClick={() => setSelectedLineIdx(idx)}
                className={`border-b border-[#003377] ${idx === selectedLineIdx ? 'dos-selected-row' : ''}`}
              >
                <td className="px-2 py-1 font-bold text-[#FFFF55]">{l.code}</td>
                <td className="px-2 py-1">{l.description}</td>
                <td className="px-2 py-1 text-right">
                  <input
                    type="number"
                    step={f.decimalQuantities ? '0.01' : '1'}
                    min="0.01"
                    value={l.qty}
                    onChange={(e) => updateLine(idx, 'qty', parseFloat(e.target.value) || 0)}
                    className="w-20 px-1 py-0.5 text-right"
                  />
                </td>
                <td className="px-2 py-1 text-right">
                  <input
                    type="number"
                    step="0.01"
                    min="0"
                    value={l.costUsd}
                    onChange={(e) => updateLine(idx, 'costUsd', parseFloat(e.target.value) || 0)}
                    className="w-24 px-1 py-0.5 text-right"
                  />
                </td>
                <td className="px-2 py-1 text-right font-bold text-[#55FF55]">{formatMoney(l.subtotalUsd)}</td>
                <td className="px-2 py-1 text-center">
                  <button
                    type="button"
                    onClick={() => setLines((prev) => prev.filter((_, i) => i !== idx))}
                    className="bg-[#AA0000] px-2 py-0.5 text-white"
                  >
                    X
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <div className="dos-box flex items-center justify-between p-2">
        <div>
          <span className="text-[#FFFF55]">TOTAL COMPRA: </span>
          <strong className="text-base text-[#55FF55]">
            {config.primaryCurrencySymbol}{formatMoney(totalUsd)}
          </strong>
          {f.dualCurrency && (
            <span className="ml-3 text-[#55FFFF]">
              ({config.secondaryCurrencySymbol} {formatMoney(totalBs)})
            </span>
          )}
        </div>
        <button type="submit" className="border border-[#55FF55] bg-[#00AA00] px-4 py-1.5 font-bold text-black">
          [F5] GUARDAR COMPRA Y SUMAR STOCK
        </button>
      </div>
    </form>
  );
};

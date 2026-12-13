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
import {
  markPurchasePaidInSupabase,
  registerPurchaseInSupabase,
} from '../services/capibikerSync';

interface PurchasesModuleProps {
  db: AppDatabase;
  onUpdateDb: (updater: (prev: AppDatabase) => AppDatabase) => void;
  onSyncCapiBiker: () => Promise<void>;
  onOpenProductSearch: (cb: (p: Product) => void) => void;
  onOpenSupplierSearch: (cb: (p: ThirdParty) => void) => void;
  registerF2Handler: (fn: (() => void) | null) => void;
  registerF3Handler: (fn: (() => void) | null) => void;
  registerF5Handler: (fn: (() => void) | null) => void;
  registerEscHandler?: (fn: (() => boolean) | null) => void;
}

export const PurchasesModule: React.FC<PurchasesModuleProps> = ({
  db,
  onUpdateDb,
  onSyncCapiBiker,
  onOpenProductSearch,
  onOpenSupplierSearch,
  registerF2Handler,
  registerF3Handler,
  registerF5Handler,
  registerEscHandler,
}) => {
  const { config, thirdParties, purchases } = db;
  const f = config.features;
  const defaultSupplier = thirdParties.find((t) => t.type === 'Proveedor');

  const [supplier, setSupplier] = useState<ThirdParty | undefined>(defaultSupplier);
  const [supplierInvoice, setSupplierInvoice] = useState('');
  const [date, setDate] = useState(todayIso());
  const [condition, setCondition] = useState<PaymentCondition>('Contado');
  const [lines, setLines] = useState<PurchaseLine[]>([]);
  const [selectedLineIdx, setSelectedLineIdx] = useState(0);
  const [msg, setMsg] = useState<{ text: string; ok: boolean } | null>(null);
  const [saving, setSaving] = useState(false);

  const [showRemoteModal, setShowRemoteModal] = useState(false);
  const [remoteCursor, setRemoteCursor] = useState(0);
  const [processingRemote, setProcessingRemote] = useState(false);

  const tableScrollRef = useRef<HTMLDivElement>(null);
  const remoteModalRef = useRef<HTMLDivElement>(null);
  const remoteScrollRef = useRef<HTMLDivElement>(null);

  const draftCount = purchases.filter((p) => !p.paid || p.status === 'borrador').length;

  useEffect(() => {
    scrollSelectedIntoView(tableScrollRef.current);
  }, [selectedLineIdx, lines.length]);

  useEffect(() => {
    if (showRemoteModal) {
      remoteModalRef.current?.focus();
      scrollSelectedIntoView(remoteScrollRef.current);
    }
  }, [showRemoteModal, remoteCursor]);

  useEffect(() => {
    registerF2Handler(() => () => onOpenProductSearch(addLine));
    registerF3Handler(() => () => onOpenSupplierSearch((s) => setSupplier(s)));
    registerF5Handler(() => () => {
      void processPurchase();
    });
    registerEscHandler?.(() => {
      if (showRemoteModal) {
        setShowRemoteModal(false);
        return true;
      }
      return false;
    });
    return () => {
      registerF2Handler(null);
      registerF3Handler(null);
      registerF5Handler(null);
      registerEscHandler?.(null);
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
          listPriceUsd: p.listPriceUsd ?? p.costUsd,
          wholesalePriceUsd: p.wholesalePriceUsd ?? p.priceUsd,
          retailPriceUsd: p.priceUsd,
          subtotalUsd: p.costUsd,
        },
      ];
    });
  };

  const updateLine = (
    idx: number,
    field: 'qty' | 'costUsd' | 'listPriceUsd' | 'wholesalePriceUsd' | 'retailPriceUsd',
    value: number
  ) => {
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

  const processPurchase = async () => {
    if (saving) return;
    if (!supplier || !supplierInvoice.trim() || lines.length === 0) {
      setMsg({ text: 'COMPLETE PROVEEDOR, NRO FACTURA Y AL MENOS UN PRODUCTO.', ok: false });
      return;
    }

    setSaving(true);
    try {
      await registerPurchaseInSupabase({
        supplierName: supplier.name,
        invoiceNumber: supplierInvoice.trim().toUpperCase(),
        date,
        paidImmediately: condition === 'Contado',
        lines,
      });
    } catch (err) {
      setSaving(false);
      setMsg({
        text: err instanceof Error ? `ERROR SUPABASE: ${err.message}` : 'ERROR REGISTRANDO COMPRA EN SUPABASE',
        ok: false,
      });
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
      paid: condition === 'Contado',
      status: condition === 'Contado' ? 'procesada' : 'borrador',
      exchangeRate: config.exchangeRate,
      ivaRate: f.taxIva ? config.ivaRate : 0,
      baseUsd: Number(baseUsd.toFixed(2)),
      ivaUsd: Number(ivaUsd.toFixed(2)),
      totalUsd: Number(totalUsd.toFixed(2)),
      totalBs: Number(totalBs.toFixed(2)),
      lines: [...lines],
    };

    onUpdateDb((prev) => {
      const updatedProducts =
        condition === 'Contado'
          ? prev.products.map((p) => {
              const match = lines.find((l) => l.productId === p.id);
              if (!match) return p;
              return {
                ...p,
                stock: Number((p.stock + match.qty).toFixed(3)),
                costUsd: match.costUsd > 0 ? match.costUsd : p.costUsd,
                listPriceUsd: match.listPriceUsd ?? p.listPriceUsd,
                wholesalePriceUsd: match.wholesalePriceUsd ?? p.wholesalePriceUsd,
                priceUsd: match.retailPriceUsd && match.retailPriceUsd > 0 ? match.retailPriceUsd : p.priceUsd,
              };
            })
          : prev.products;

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

    setSaving(false);
    setLines([]);
    setSupplierInvoice('');
    setMsg({
      text:
        condition === 'Contado'
          ? `COMPRA ${purchase.supplierInvoice} GUARDADA Y SUMADA AL INVENTARIO DE CAPIBIKER.`
          : `COMPRA ${purchase.supplierInvoice} GUARDADA COMO BORRADOR/CREDITO EN SUPABASE.`,
      ok: true,
    });
    void onSyncCapiBiker();
  };

  const handlePayRemotePurchase = async (pur: Purchase) => {
    if (processingRemote) return;
    if (pur.paid && pur.status === 'procesada') {
      setMsg({ text: `LA FACTURA ${pur.supplierInvoice} YA FUE PROCESADA.`, ok: true });
      return;
    }
    setProcessingRemote(true);
    try {
      await markPurchasePaidInSupabase({
        supplierName: pur.supplierName,
        invoiceNumber: pur.supplierInvoice,
        date: pur.date || todayIso(),
        method: 'efectivo',
      });
      await onSyncCapiBiker();
      setMsg({
        text: `FACTURA ${pur.supplierName} ${pur.supplierInvoice} PAGADA Y SUMADA AL INVENTARIO EN SUPABASE.`,
        ok: true,
      });
      setShowRemoteModal(false);
    } catch (err) {
      setMsg({
        text: err instanceof Error ? `ERROR AL PROCESAR FACTURA: ${err.message}` : 'ERROR AL PROCESAR COMPRA',
        ok: false,
      });
    } finally {
      setProcessingRemote(false);
    }
  };

  const savePurchase = (e: React.FormEvent) => {
    e.preventDefault();
    void processPurchase();
  };

  const handleFormAndTableKeyDown = (e: React.KeyboardEvent<HTMLFormElement>) => {
    if (showRemoteModal) return;
    if (e.key === 'F7') {
      e.preventDefault();
      setRemoteCursor(0);
      setShowRemoteModal(true);
      return;
    }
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

  const selectedRemote = purchases[remoteCursor];

  return (
    <form
      data-dos-form
      onKeyDown={handleFormAndTableKeyDown}
      onSubmit={savePurchase}
      className="flex h-full flex-col gap-2 overflow-hidden p-2 text-xs"
    >
      <div className="dos-box-inner flex flex-wrap items-center justify-between gap-2 px-3 py-1.5">
        <span className="font-bold text-[#FFFF55]">INGRESO DE COMPRAS A PROVEEDORES (CAPIBIKER)</span>
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => {
              setRemoteCursor(0);
              setShowRemoteModal(true);
            }}
            className={`border px-3 py-0.5 font-bold ${
              draftCount > 0
                ? 'border-[#FFFF55] bg-[#AA5500] text-white'
                : 'border-[#55FFFF] bg-[#0000AA] text-[#55FFFF]'
            }`}
          >
            [F7] FACTURAS SUPABASE ({purchases.length} | {draftCount} PEND.)
          </button>
          <button
            type="button"
            onClick={() => onOpenProductSearch(addLine)}
            className="border border-[#55FFFF] bg-[#00AAAA] px-3 py-0.5 font-bold text-black"
          >
            [F2] AGREGAR ARTICULO COMPRADO
          </button>
        </div>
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
              <option value="Contado">CONTADO (SUMA STOCK)</option>
              <option value="Credito">CREDITO (BORRADOR)</option>
            </select>
          </div>
        </div>
      </div>

      {msg && (
        <div
          className={`border px-2 py-1 font-bold ${
            msg.ok
              ? 'border-[#55FF55] bg-[#004400] text-[#55FF55]'
              : 'border-[#FF5555] bg-[#660000] text-[#FFFF55]'
          }`}
        >
          {msg.text}
        </div>
      )}

      <div ref={tableScrollRef} className="dos-box-inner flex-1 overflow-auto">
        <table className="w-full border-collapse text-xs">
          <thead className="sticky top-0 bg-[#000080] text-[#55FFFF]">
            <tr className="border-b border-[#00AAAA]">
              <th className="px-2 py-1 text-left">CODIGO</th>
              <th className="px-2 py-1 text-left">DESCRIPCION</th>
              <th className="px-2 py-1 text-right">CANT</th>
              <th className="px-2 py-1 text-right">COSTO ({config.primaryCurrencySymbol})</th>
              <th className="px-2 py-1 text-right">LISTA</th>
              <th className="px-2 py-1 text-right">MAYOR</th>
              <th className="px-2 py-1 text-right">DETAL</th>
              <th className="px-2 py-1 text-right">SUBTOTAL ({config.primaryCurrencySymbol})</th>
              <th className="px-2 py-1 text-center">QUITAR</th>
            </tr>
          </thead>
          <tbody>
            {lines.length === 0 && (
              <tr>
                <td colSpan={9} className="py-8 text-center text-[#AAAAAA]">
                  AGREGUE LOS PRODUCTOS CON [F2] PARA REGISTRAR COMPRA, O PULSE [F7] PARA PAGAR FACTURAS DE SUPABASE.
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
                    min="1"
                    value={l.qty}
                    onChange={(e) => updateLine(idx, 'qty', parseFloat(e.target.value) || 0)}
                    className="w-16 px-1 py-0.5 text-right"
                  />
                </td>
                <td className="px-2 py-1 text-right">
                  <input
                    type="number"
                    step="0.01"
                    min="0"
                    value={l.costUsd}
                    onChange={(e) => updateLine(idx, 'costUsd', parseFloat(e.target.value) || 0)}
                    className="w-20 px-1 py-0.5 text-right"
                  />
                </td>
                <td className="px-2 py-1 text-right">
                  <input
                    type="number"
                    step="0.01"
                    min="0"
                    value={l.listPriceUsd ?? 0}
                    onChange={(e) => updateLine(idx, 'listPriceUsd', parseFloat(e.target.value) || 0)}
                    className="w-20 px-1 py-0.5 text-right"
                  />
                </td>
                <td className="px-2 py-1 text-right">
                  <input
                    type="number"
                    step="0.01"
                    min="0"
                    value={l.wholesalePriceUsd ?? 0}
                    onChange={(e) => updateLine(idx, 'wholesalePriceUsd', parseFloat(e.target.value) || 0)}
                    className="w-20 px-1 py-0.5 text-right"
                  />
                </td>
                <td className="px-2 py-1 text-right">
                  <input
                    type="number"
                    step="0.01"
                    min="0"
                    value={l.retailPriceUsd ?? 0}
                    onChange={(e) => updateLine(idx, 'retailPriceUsd', parseFloat(e.target.value) || 0)}
                    className="w-20 px-1 py-0.5 text-right"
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
        <button
          type="submit"
          disabled={saving}
          className="border border-[#55FF55] bg-[#00AA00] px-4 py-1.5 font-bold text-black disabled:opacity-60"
        >
          {saving ? 'GUARDANDO EN SUPABASE...' : '[F5] GUARDAR COMPRA EN CAPIBIKER'}
        </button>
      </div>

      {/* Supabase Purchases Browser Modal */}
      {showRemoteModal && (
        <div
          ref={remoteModalRef}
          tabIndex={0}
          onKeyDown={(e) => {
            if (e.key === 'ArrowDown') {
              e.preventDefault();
              setRemoteCursor((c) => Math.min(c + 1, Math.max(purchases.length - 1, 0)));
            } else if (e.key === 'ArrowUp') {
              e.preventDefault();
              setRemoteCursor((c) => Math.max(c - 1, 0));
            } else if (e.key === 'Enter' && selectedRemote) {
              e.preventDefault();
              void handlePayRemotePurchase(selectedRemote);
            }
          }}
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4 outline-none"
        >
          <div className="dos-box flex max-h-[85vh] w-full max-w-5xl flex-col p-3 text-xs">
            <div className="mb-2 flex items-center justify-between border-b border-[#00AAAA] pb-1">
              <span className="font-bold text-[#FFFF55]">
                [F7] FACTURAS DE COMPRA EN SUPABASE (BORRADOR / PROCESADAS)
              </span>
              <button
                type="button"
                onClick={() => setShowRemoteModal(false)}
                className="bg-[#AA0000] px-2 py-0.5 font-bold text-white"
              >
                [ESC] CERRAR
              </button>
            </div>

            <div className="grid flex-1 grid-cols-1 gap-2 overflow-hidden lg:grid-cols-12">
              <div ref={remoteScrollRef} className="dos-box-inner overflow-auto lg:col-span-7">
                <table className="w-full border-collapse">
                  <thead className="sticky top-0 bg-[#000080] text-[#55FFFF]">
                    <tr className="border-b border-[#00AAAA]">
                      <th className="px-2 py-1 text-left">FECHA</th>
                      <th className="px-2 py-1 text-left">PROVEEDOR</th>
                      <th className="px-2 py-1 text-left">FACTURA</th>
                      <th className="px-2 py-1 text-right">MONTO</th>
                      <th className="px-2 py-1 text-center">ESTADO</th>
                      <th className="px-2 py-1 text-center">ACCION</th>
                    </tr>
                  </thead>
                  <tbody>
                    {purchases.length === 0 && (
                      <tr>
                        <td colSpan={6} className="py-8 text-center text-[#AAAAAA]">
                          SIN FACTURAS DE COMPRA REGISTRADAS.
                        </td>
                      </tr>
                    )}
                    {purchases.map((pur, idx) => {
                      const selected = idx === remoteCursor;
                      const isDraft = !pur.paid || pur.status === 'borrador';
                      return (
                        <tr
                          key={pur.id}
                          onClick={() => setRemoteCursor(idx)}
                          className={`cursor-pointer border-b border-[#003377] ${
                            selected ? 'dos-selected-row' : 'hover:bg-[#002299]'
                          }`}
                        >
                          <td className="px-2 py-1">{pur.date}</td>
                          <td className="px-2 py-1 font-bold">{pur.supplierName}</td>
                          <td className="px-2 py-1">{pur.supplierInvoice}</td>
                          <td className="px-2 py-1 text-right font-bold text-[#55FF55]">
                            ${formatMoney(pur.totalUsd)}
                          </td>
                          <td className="px-2 py-1 text-center">
                            <span
                              className={`px-1.5 py-0.5 font-bold ${
                                isDraft ? 'bg-[#AA5500] text-white' : 'bg-[#004400] text-[#55FF55]'
                              }`}
                            >
                              {isDraft ? 'BORRADOR' : 'PROCESADA'}
                            </span>
                          </td>
                          <td className="px-2 py-1 text-center">
                            {isDraft ? (
                              <button
                                type="button"
                                disabled={processingRemote}
                                onClick={(e) => {
                                  e.stopPropagation();
                                  void handlePayRemotePurchase(pur);
                                }}
                                className="bg-[#00AA00] px-2 py-0.5 font-bold text-black disabled:opacity-60"
                              >
                                PAGAR Y SUMAR
                              </button>
                            ) : (
                              <span className="text-[#55FF55]">OK</span>
                            )}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>

              <div className="dos-box flex flex-col overflow-hidden p-2 lg:col-span-5">
                <div className="mb-1 border-b border-[#00AAAA] pb-1 font-bold text-[#55FFFF]">
                  DETALLE DE RENGLONES ({selectedRemote?.lines.length ?? 0})
                </div>
                <div className="flex-1 overflow-auto">
                  {!selectedRemote || selectedRemote.lines.length === 0 ? (
                    <div className="py-4 text-[#AAAAAA]">SIN LINEAS DETALLADAS.</div>
                  ) : (
                    <table className="w-full border-collapse text-[11px]">
                      <thead className="bg-[#000080] text-[#55FFFF]">
                        <tr>
                          <th className="px-1 py-1 text-left">COD</th>
                          <th className="px-1 py-1 text-left">ARTICULO</th>
                          <th className="px-1 py-1 text-right">UND</th>
                          <th className="px-1 py-1 text-right">COSTO</th>
                        </tr>
                      </thead>
                      <tbody>
                        {selectedRemote.lines.map((ln, i) => (
                          <tr key={`${ln.code}-${i}`} className="border-b border-[#003377]">
                            <td className="px-1 py-0.5 font-bold text-[#FFFF55]">{ln.code}</td>
                            <td className="px-1 py-0.5">{ln.description}</td>
                            <td className="px-1 py-0.5 text-right">{ln.qty}</td>
                            <td className="px-1 py-0.5 text-right">${formatMoney(ln.costUsd)}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  )}
                </div>
              </div>
            </div>

            <div className="mt-2 flex items-center justify-between text-[#55FFFF]">
              <span>
                [ARRIBA/ABAJO] Elegir factura | [ENTER] Pagar borrador y sumar stock en Supabase | [ESC] Cerrar
              </span>
              {selectedRemote && (!selectedRemote.paid || selectedRemote.status === 'borrador') && (
                <button
                  type="button"
                  disabled={processingRemote}
                  onClick={() => void handlePayRemotePurchase(selectedRemote)}
                  className="border border-[#55FF55] bg-[#00AA00] px-3 py-1 font-bold text-black disabled:opacity-60"
                >
                  {processingRemote ? 'PROCESANDO...' : 'PAGAR Y SUMAR STOCK [ENTER]'}
                </button>
              )}
            </div>
          </div>
        </div>
      )}
    </form>
  );
};

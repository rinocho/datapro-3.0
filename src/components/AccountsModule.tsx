import React, { useEffect, useRef, useState } from 'react';
import { AccountPayment, AppDatabase, PaymentMethod } from '../types';
import { daysDiffFromToday, formatMoney, nowTimeStr, todayIso, uid } from '../utils/format';
import { handleFormEnterNavigation, scrollSelectedIntoView } from '../utils/keyboard';
import { markPurchasePaidInSupabase } from '../services/capibikerSync';

interface AccountsModuleProps {
  db: AppDatabase;
  onUpdateDb: (updater: (prev: AppDatabase) => AppDatabase) => void;
  registerEscHandler: (fn: (() => boolean) | null) => void;
}

export const AccountsModule: React.FC<AccountsModuleProps> = ({
  db,
  onUpdateDb,
  registerEscHandler,
}) => {
  const { config, cxc, cxp } = db;
  const f = config.features;

  const [tab, setTab] = useState<'cxc' | 'cxp'>(f.cxc ? 'cxc' : 'cxp');
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [payAmount, setPayAmount] = useState('');
  const [payCurrency, setPayCurrency] = useState<'USD' | 'Bs'>('USD');
  const [payMethod, setPayMethod] = useState<PaymentMethod>('Efectivo USD');
  const [payRef, setPayRef] = useState('');
  const [showPayModal, setShowPayModal] = useState(false);
  const containerRef = useRef<HTMLDivElement>(null);
  const tableScrollRef = useRef<HTMLDivElement>(null);

  const activeList = tab === 'cxc' ? cxc : cxp;
  const selectedDoc = activeList.find((d) => d.id === selectedId) ?? activeList[0] ?? null;

  useEffect(() => {
    if (!showPayModal) {
      containerRef.current?.focus();
    }
  }, [showPayModal]);

  useEffect(() => {
    scrollSelectedIntoView(tableScrollRef.current);
  }, [selectedId, tab]);

  useEffect(() => {
    registerEscHandler(() => {
      if (showPayModal) {
        setShowPayModal(false);
        return true;
      }
      return false;
    });
    return () => registerEscHandler(null);
  });

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (showPayModal) return;
    if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') {
      if (f.cxc && f.cxp) {
        e.preventDefault();
        setTab((t) => (t === 'cxc' ? 'cxp' : 'cxc'));
        setSelectedId(null);
      }
    } else if (e.key === 'ArrowDown' && activeList.length > 0) {
      e.preventDefault();
      const idx = activeList.findIndex((d) => d.id === selectedDoc?.id);
      const next = activeList[Math.min(idx + 1, activeList.length - 1)];
      if (next) setSelectedId(next.id);
    } else if (e.key === 'ArrowUp' && activeList.length > 0) {
      e.preventDefault();
      const idx = activeList.findIndex((d) => d.id === selectedDoc?.id);
      const prevItem = activeList[Math.max(idx - 1, 0)];
      if (prevItem) setSelectedId(prevItem.id);
    } else if (e.key === 'PageDown' && activeList.length > 0) {
      e.preventDefault();
      const idx = activeList.findIndex((d) => d.id === selectedDoc?.id);
      const next = activeList[Math.min(idx + 6, activeList.length - 1)];
      if (next) setSelectedId(next.id);
    } else if (e.key === 'PageUp' && activeList.length > 0) {
      e.preventDefault();
      const idx = activeList.findIndex((d) => d.id === selectedDoc?.id);
      const prevItem = activeList[Math.max(idx - 6, 0)];
      if (prevItem) setSelectedId(prevItem.id);
    } else if (e.key === 'Home' && activeList.length > 0) {
      e.preventDefault();
      setSelectedId(activeList[0].id);
    } else if (e.key === 'End' && activeList.length > 0) {
      e.preventDefault();
      setSelectedId(activeList[activeList.length - 1].id);
    } else if (e.key === 'Enter' && selectedDoc && selectedDoc.balanceUsd > 0) {
      e.preventDefault();
      openPayment(selectedDoc.id, selectedDoc.balanceUsd);
    }
  };

  const openPayment = (docId: string, balanceUsd: number) => {
    setSelectedId(docId);
    setPayCurrency('USD');
    setPayAmount(balanceUsd.toFixed(2));
    setPayMethod('Efectivo USD');
    setPayRef('');
    setShowPayModal(true);
  };

  const submitPayment = (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedDoc) return;
    const rawAmt = parseFloat(payAmount) || 0;
    if (rawAmt <= 0) return;

    const amountUsd =
      payCurrency === 'Bs' && f.dualCurrency
        ? Number((rawAmt / config.exchangeRate).toFixed(2))
        : Number(rawAmt.toFixed(2));

    const appliedUsd = Math.min(amountUsd, selectedDoc.balanceUsd);
    const payment: AccountPayment = {
      id: uid('abono'),
      date: todayIso(),
      amountUsd: appliedUsd,
      currencyPaid: payCurrency,
      amountOriginal: rawAmt,
      method: payMethod,
      reference: payRef.trim() || 'S/R',
      notes: tab === 'cxc' ? 'COBRO CLIENTE' : 'PAGO PROVEEDOR',
    };

    onUpdateDb((prev) => {
      const ts = `${todayIso()} ${nowTimeStr().slice(0, 5)}`;

      const updatedCxc =
        tab === 'cxc'
          ? prev.cxc.map((item) => {
              if (item.id !== selectedDoc.id) return item;
              const newPaid = Number((item.paidUsd + appliedUsd).toFixed(2));
              const newBal = Number(Math.max(0, item.totalUsd - newPaid).toFixed(2));
              return {
                ...item,
                paidUsd: newPaid,
                balanceUsd: newBal,
                status: newBal <= 0 ? ('Pagada' as const) : ('Parcial' as const),
                payments: [...item.payments, payment],
              };
            })
          : prev.cxc;

      const updatedCxp =
        tab === 'cxp'
          ? prev.cxp.map((item) => {
              if (item.id !== selectedDoc.id) return item;
              const newPaid = Number((item.paidUsd + appliedUsd).toFixed(2));
              const newBal = Number(Math.max(0, item.totalUsd - newPaid).toFixed(2));
              return {
                ...item,
                paidUsd: newPaid,
                balanceUsd: newBal,
                status: newBal <= 0 ? ('Pagada' as const) : ('Parcial' as const),
                payments: [...item.payments, payment],
              };
            })
          : prev.cxp;

      const updatedRegisters = prev.registers.map((r) => {
        if (r.id !== prev.config.activeRegisterId) return r;
        const isCashUsd = payMethod === 'Efectivo USD';
        const isCashBs = payMethod === 'Efectivo Bs';
        if (!isCashUsd && !isCashBs) return r;
        const sign = tab === 'cxc' ? 1 : -1;
        const deltaUsd = isCashUsd ? sign * appliedUsd : 0;
        const deltaBs = isCashBs ? sign * rawAmt : 0;
        return {
          ...r,
          currentUsd: Number((r.currentUsd + deltaUsd).toFixed(2)),
          currentBs: Number((r.currentBs + deltaBs).toFixed(2)),
          movements: [
            ...r.movements,
            {
              id: uid('mov'),
              timestamp: ts,
              type: tab === 'cxc' ? ('Abono CxC' as const) : ('Pago CxP' as const),
              description: `${tab === 'cxc' ? 'COBRO' : 'PAGO'} DOC`,
              amountUsd: deltaUsd,
              amountBs: deltaBs,
            },
          ],
        };
      });

      return {
        ...prev,
        cxc: updatedCxc,
        cxp: updatedCxp,
        registers: updatedRegisters,
      };
    });

    if (tab === 'cxp' && 'purchaseId' in selectedDoc) {
      const fullyPaid = selectedDoc.balanceUsd - appliedUsd <= 0.001;
      if (fullyPaid) {
        const linkedPurchase = db.purchases.find(
          (p) =>
            p.id === selectedDoc.purchaseId ||
            p.supplierInvoice === selectedDoc.supplierInvoice
        );
        if (linkedPurchase && !linkedPurchase.paid) {
          void markPurchasePaidInSupabase({
            supplierName: linkedPurchase.supplierName,
            invoiceNumber: linkedPurchase.supplierInvoice,
            date: linkedPurchase.date || todayIso(),
            method: payMethod,
          }).catch(() => {});
        }
      }
    }

    setShowPayModal(false);
  };

  return (
    <div
      ref={containerRef}
      tabIndex={0}
      onKeyDown={handleKeyDown}
      className="flex h-full flex-col gap-2 overflow-hidden p-2 text-xs outline-none"
    >
      <div className="dos-box-inner flex flex-wrap items-center justify-between gap-2 px-3 py-1.5">
        <div className="flex items-center gap-2">
          <span className="font-bold text-[#FFFF55]">CUENTAS ([IZQ/DER] PESTAÑA | [ARRIBA/ABAJO] | [ENTER] ABONAR)</span>
          {f.cxc && (
            <button
              type="button"
              onClick={() => setTab('cxc')}
              className={`px-3 py-0.5 font-bold ${
                tab === 'cxc' ? 'bg-[#00AAAA] text-black' : 'border border-[#00AAAA] text-[#55FFFF]'
              }`}
            >
              CUENTAS POR COBRAR (CxC)
            </button>
          )}
          {f.cxp && (
            <button
              type="button"
              onClick={() => setTab('cxp')}
              className={`px-3 py-0.5 font-bold ${
                tab === 'cxp' ? 'bg-[#00AAAA] text-black' : 'border border-[#00AAAA] text-[#55FFFF]'
              }`}
            >
              CUENTAS POR PAGAR (CxP)
            </button>
          )}
        </div>
        <div className="font-bold text-[#55FF55]">
          SALDO PENDIENTE TOTAL: {config.primaryCurrencySymbol}
          {formatMoney(activeList.reduce((s, d) => s + d.balanceUsd, 0))}
        </div>
      </div>

      <div className="grid flex-1 grid-cols-1 gap-2 overflow-hidden lg:grid-cols-12">
        <div ref={tableScrollRef} className="dos-box-inner overflow-auto lg:col-span-8">
          <table className="dos-excel-table text-xs">
            <thead className="sticky top-0">
              <tr>
                <th className="dos-excel-row-num py-1">#</th>
                <th className="px-2 py-1 text-left">DOCUMENTO</th>
                <th className="px-2 py-1 text-left">{tab === 'cxc' ? 'CLIENTE' : 'PROVEEDOR'}</th>
                <th className="px-2 py-1 text-left">VENCE</th>
                <th className="px-2 py-1 text-right">TOTAL</th>
                <th className="px-2 py-1 text-right">ABONADO</th>
                <th className="px-2 py-1 text-right">SALDO</th>
                <th className="px-2 py-1 text-center">ESTADO</th>
                <th className="px-2 py-1 text-center">ACCION</th>
              </tr>
            </thead>
            <tbody>
              {activeList.length === 0 && (
                <tr>
                  <td colSpan={9} className="py-8 text-center text-[#AAAAAA]">
                    SIN CUENTAS PENDIENTES EN ESTA PESTAÑA.
                  </td>
                </tr>
              )}
              {activeList.map((doc, idx) => {
                const isCxc = 'clientName' in doc;
                const docNum = isCxc ? doc.invoiceNumber : doc.supplierInvoice;
                const partyName = isCxc ? doc.clientName : doc.supplierName;
                const overdueDays = daysDiffFromToday(doc.dueDate);
                const selected = selectedDoc?.id === doc.id;

                return (
                  <tr
                    key={doc.id}
                    onClick={() => setSelectedId(doc.id)}
                    className={`cursor-pointer ${selected ? 'dos-selected-row' : ''}`}
                  >
                    <td className="dos-excel-row-num">{idx + 1}</td>
                    <td className="px-2 py-1 font-bold">{docNum}</td>
                    <td className="px-2 py-1">{partyName}</td>
                    <td className="px-2 py-1">
                      {doc.dueDate}
                      {doc.balanceUsd > 0 && overdueDays > 0 && (
                        <span className="ml-1 text-[#FF5555]">(+{overdueDays}d)</span>
                      )}
                    </td>
                    <td className="px-2 py-1 text-right">{formatMoney(doc.totalUsd)}</td>
                    <td className="px-2 py-1 text-right">{formatMoney(doc.paidUsd)}</td>
                    <td className="px-2 py-1 text-right font-bold">{formatMoney(doc.balanceUsd)}</td>
                    <td className="px-2 py-1 text-center">{doc.status.toUpperCase()}</td>
                    <td className="px-2 py-1 text-center">
                      {doc.balanceUsd > 0 && (
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            openPayment(doc.id, doc.balanceUsd);
                          }}
                          className="bg-[#00AA00] px-2 py-0.5 font-bold text-black"
                        >
                          {tab === 'cxc' ? 'COBRAR' : 'PAGAR'}
                        </button>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>

        {/* History panel */}
        <div className="dos-box flex flex-col overflow-hidden p-2 lg:col-span-4">
          <div className="mb-2 border-b border-[#00AAAA] pb-1 font-bold text-[#FFFF55]">
            HISTORIAL DE ABONOS
          </div>
          {!selectedDoc ? (
            <div className="text-[#AAAAAA]">SELECCIONE UN DOCUMENTO.</div>
          ) : (
            <div className="flex-1 overflow-auto space-y-1">
              <div className="mb-2 text-[#55FFFF]">
                DOC: {'invoiceNumber' in selectedDoc ? selectedDoc.invoiceNumber : selectedDoc.supplierInvoice}
              </div>
              {selectedDoc.payments.length === 0 ? (
                <div className="text-[#AAAAAA]">SIN ABONOS REGISTRADOS.</div>
              ) : (
                selectedDoc.payments.map((p) => (
                  <div key={p.id} className="dos-box-inner p-1.5">
                    <div className="flex justify-between font-bold text-[#55FF55]">
                      <span>{p.date}</span>
                      <span>
                        {config.primaryCurrencySymbol}{formatMoney(p.amountUsd)} ({p.currencyPaid})
                      </span>
                    </div>
                    <div className="text-[11px] text-[#AAAAAA]">
                      {p.method} | REF: {p.reference}
                    </div>
                  </div>
                ))
              )}
            </div>
          )}
        </div>
      </div>

      {showPayModal && selectedDoc && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4">
          <form
            data-dos-form
            onKeyDown={handleFormEnterNavigation}
            onSubmit={submitPayment}
            className="dos-box w-full max-w-md p-3"
          >
            <div className="mb-2 border-b border-[#00AAAA] pb-1 font-bold text-[#FFFF55]">
              REGISTRAR {tab === 'cxc' ? 'COBRO / ABONO' : 'PAGO A PROVEEDOR'}
            </div>
            <div className="mb-2 text-[#55FFFF]">
              SALDO PENDIENTE: {config.primaryCurrencySymbol}{formatMoney(selectedDoc.balanceUsd)}
              {f.dualCurrency && ` (${config.secondaryCurrencySymbol} ${formatMoney(selectedDoc.balanceUsd * config.exchangeRate)})`}
            </div>

            <div className="space-y-2">
              {f.dualCurrency && (
                <div>
                  <label className="block text-[#55FFFF]">MONEDA DE PAGO</label>
                  <select
                    value={payCurrency}
                    onChange={(e) => {
                      const cur = e.target.value as 'USD' | 'Bs';
                      setPayCurrency(cur);
                      setPayAmount(
                        cur === 'Bs'
                          ? (selectedDoc.balanceUsd * config.exchangeRate).toFixed(2)
                          : selectedDoc.balanceUsd.toFixed(2)
                      );
                    }}
                    className="w-full px-2 py-1"
                  >
                    <option value="USD">DOLARES ({config.primaryCurrencySymbol})</option>
                    <option value="Bs">BOLIVARES ({config.secondaryCurrencySymbol})</option>
                  </select>
                </div>
              )}

              <div>
                <label className="block text-[#55FFFF]">MONTO ({payCurrency})</label>
                <input
                  autoFocus
                  type="number"
                  step="0.01"
                  min="0.01"
                  value={payAmount}
                  onChange={(e) => setPayAmount(e.target.value)}
                  className="w-full px-2 py-1 text-right font-bold"
                />
              </div>

              <div>
                <label className="block text-[#55FFFF]">METODO DE PAGO</label>
                <select
                  value={payMethod}
                  onChange={(e) => setPayMethod(e.target.value as PaymentMethod)}
                  className="w-full px-2 py-1"
                >
                  <option value="Efectivo USD">EFECTIVO USD</option>
                  <option value="Efectivo Bs">EFECTIVO BS</option>
                  <option value="Pago Movil">PAGO MOVIL</option>
                  <option value="Transferencia">TRANSFERENCIA</option>
                  <option value="Zelle">ZELLE</option>
                  <option value="Punto de Venta">PUNTO DE VENTA</option>
                </select>
              </div>

              <div>
                <label className="block text-[#55FFFF]">REFERENCIA / COMPROBANTE</label>
                <input
                  value={payRef}
                  onChange={(e) => setPayRef(e.target.value)}
                  className="w-full px-2 py-1"
                />
              </div>
            </div>

            <div className="mt-3 flex justify-end gap-2">
              <button type="button" onClick={() => setShowPayModal(false)} className="border border-[#AAAAAA] bg-[#000080] px-3 py-1 text-white">
                CANCELAR [ESC]
              </button>
              <button type="submit" className="border border-[#55FF55] bg-[#00AA00] px-4 py-1 font-bold text-black">
                REGISTRAR ABONO
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
};

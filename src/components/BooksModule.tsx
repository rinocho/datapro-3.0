import React, { useEffect, useRef, useState } from 'react';
import { AppDatabase, PrintJob } from '../types';
import { formatMoney, todayIso } from '../utils/format';

interface BooksModuleProps {
  db: AppDatabase;
  onPrint: (job: PrintJob) => void;
  registerF5Handler: (fn: (() => void) | null) => void;
}

const BOOK_TABS: Array<'ventas' | 'compras' | 'resumen'> = ['ventas', 'compras', 'resumen'];

export const BooksModule: React.FC<BooksModuleProps> = ({ db, onPrint, registerF5Handler }) => {
  const { config, invoices, purchases, expenses, cxc, cxp } = db;
  const f = config.features;

  const [tab, setTab] = useState<'ventas' | 'compras' | 'resumen'>('ventas');
  const [dateFrom, setDateFrom] = useState(() => {
    const d = todayIso().slice(0, 8) + '01';
    return d;
  });
  const [dateTo, setDateTo] = useState(todayIso());
  const containerRef = useRef<HTMLDivElement>(null);
  const fromRef = useRef<HTMLInputElement>(null);
  const scrollRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    containerRef.current?.focus();
  }, []);

  const filteredSales = invoices.filter((i) => i.date >= dateFrom && i.date <= dateTo);
  const filteredPurchases = purchases.filter((p) => p.date >= dateFrom && p.date <= dateTo);
  const filteredExpenses = expenses.filter((e) => e.date >= dateFrom && e.date <= dateTo);

  const totalSalesUsd = filteredSales.reduce((s, i) => s + i.totalUsd, 0);
  const totalSalesIva = filteredSales.reduce((s, i) => s + i.ivaUsd, 0);
  const totalPurchasesUsd = filteredPurchases.reduce((s, p) => s + p.totalUsd, 0);
  const totalExpensesUsd = filteredExpenses.reduce((s, e) => s + e.amountUsd, 0);
  const netFlowUsd = totalSalesUsd - totalPurchasesUsd - totalExpensesUsd;

  const printCurrentBook = () => {
    if (tab === 'ventas') {
      onPrint({ type: 'sales_book', dateFrom, dateTo });
    } else if (tab === 'compras') {
      onPrint({ type: 'purchases_book', dateFrom, dateTo });
    } else {
      onPrint({ type: 'financial_summary', dateFrom, dateTo });
    }
  };

  useEffect(() => {
    registerF5Handler(() => printCurrentBook);
    return () => registerF5Handler(null);
  });

  const handleKeyDown = (e: React.KeyboardEvent) => {
    const inInput = (document.activeElement as HTMLElement | null)?.tagName.toLowerCase() === 'input';
    if (e.key === 'F7') {
      e.preventDefault();
      fromRef.current?.focus();
      return;
    }
    if (inInput) {
      if (e.key === 'Enter') {
        e.preventDefault();
        containerRef.current?.focus();
      }
      return;
    }
    if (e.key === 'ArrowRight') {
      e.preventDefault();
      setTab((t) => BOOK_TABS[(BOOK_TABS.indexOf(t) + 1) % BOOK_TABS.length]);
    } else if (e.key === 'ArrowLeft') {
      e.preventDefault();
      setTab((t) => BOOK_TABS[(BOOK_TABS.indexOf(t) - 1 + BOOK_TABS.length) % BOOK_TABS.length]);
    } else if (e.key === 'ArrowDown') {
      e.preventDefault();
      scrollRef.current?.scrollBy({ top: 32 });
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      scrollRef.current?.scrollBy({ top: -32 });
    } else if (e.key === 'PageDown') {
      e.preventDefault();
      scrollRef.current?.scrollBy({ top: 200 });
    } else if (e.key === 'PageUp') {
      e.preventDefault();
      scrollRef.current?.scrollBy({ top: -200 });
    } else if (e.key === 'Home') {
      e.preventDefault();
      if (scrollRef.current) scrollRef.current.scrollTop = 0;
    } else if (e.key === 'End') {
      e.preventDefault();
      if (scrollRef.current) scrollRef.current.scrollTop = scrollRef.current.scrollHeight;
    }
  };

  return (
    <div
      ref={containerRef}
      tabIndex={0}
      onKeyDown={handleKeyDown}
      className="flex h-full flex-col gap-2 overflow-hidden p-2 text-xs outline-none"
    >
      <div className="dos-box-inner flex flex-wrap items-center justify-between gap-2 px-3 py-1.5">
        <div className="flex flex-wrap items-center gap-2">
          <span className="font-bold text-[#FFFF55]">LIBROS ([IZQ/DER] PESTAÑA | [F7] FECHAS)</span>
          <button
            type="button"
            onClick={() => setTab('ventas')}
            className={`px-2 py-0.5 font-bold ${tab === 'ventas' ? 'bg-[#00AAAA] text-black' : 'border border-[#00AAAA] text-[#55FFFF]'}`}
          >
            LIBRO DE VENTAS
          </button>
          <button
            type="button"
            onClick={() => setTab('compras')}
            className={`px-2 py-0.5 font-bold ${tab === 'compras' ? 'bg-[#00AAAA] text-black' : 'border border-[#00AAAA] text-[#55FFFF]'}`}
          >
            LIBRO DE COMPRAS
          </button>
          <button
            type="button"
            onClick={() => setTab('resumen')}
            className={`px-2 py-0.5 font-bold ${tab === 'resumen' ? 'bg-[#00AAAA] text-black' : 'border border-[#00AAAA] text-[#55FFFF]'}`}
          >
            RESUMEN / FLUJO DE CAJA
          </button>
        </div>

        <div className="flex items-center gap-2">
          <label className="text-[#55FFFF]">DESDE:</label>
          <input ref={fromRef} type="date" value={dateFrom} onChange={(e) => setDateFrom(e.target.value)} className="px-1 py-0.5" />
          <label className="text-[#55FFFF]">HASTA:</label>
          <input type="date" value={dateTo} onChange={(e) => setDateTo(e.target.value)} className="px-1 py-0.5" />
          <button
            type="button"
            onClick={printCurrentBook}
            className="border border-[#55FF55] bg-[#00AA00] px-3 py-0.5 font-bold text-black"
          >
            [F5] IMPRIMIR REPORTE
          </button>
        </div>
      </div>

      {tab === 'ventas' && (
        <div ref={scrollRef} className="dos-box-inner flex-1 overflow-auto">
          <table className="w-full border-collapse">
            <thead className="sticky top-0 bg-[#000080] text-[#55FFFF]">
              <tr className="border-b border-[#00AAAA]">
                <th className="px-2 py-1 text-left">FECHA</th>
                <th className="px-2 py-1 text-left">FACTURA</th>
                <th className="px-2 py-1 text-left">RIF / CLIENTE</th>
                {f.taxIva && <th className="px-2 py-1 text-right">BASE IMP.</th>}
                {f.taxIva && <th className="px-2 py-1 text-right">IVA</th>}
                <th className="px-2 py-1 text-right">TOTAL {config.primaryCurrencySymbol}</th>
                {f.dualCurrency && <th className="px-2 py-1 text-right">TOTAL {config.secondaryCurrencySymbol}</th>}
              </tr>
            </thead>
            <tbody>
              {filteredSales.map((inv) => (
                <tr key={inv.id} className="border-b border-[#003377] hover:bg-[#002299]">
                  <td className="px-2 py-1">{inv.date}</td>
                  <td className="px-2 py-1 font-bold text-[#FFFF55]">{inv.number}</td>
                  <td className="px-2 py-1">{inv.clientRif} - {inv.clientName}</td>
                  {f.taxIva && <td className="px-2 py-1 text-right">{formatMoney(inv.taxableBaseUsd)}</td>}
                  {f.taxIva && <td className="px-2 py-1 text-right">{formatMoney(inv.ivaUsd)}</td>}
                  <td className="px-2 py-1 text-right font-bold text-[#55FF55]">{formatMoney(inv.totalUsd)}</td>
                  {f.dualCurrency && <td className="px-2 py-1 text-right">{formatMoney(inv.totalBs)}</td>}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {tab === 'compras' && (
        <div ref={scrollRef} className="dos-box-inner flex-1 overflow-auto">
          <table className="w-full border-collapse">
            <thead className="sticky top-0 bg-[#000080] text-[#55FFFF]">
              <tr className="border-b border-[#00AAAA]">
                <th className="px-2 py-1 text-left">FECHA</th>
                <th className="px-2 py-1 text-left">FACTURA PROV.</th>
                <th className="px-2 py-1 text-left">PROVEEDOR</th>
                {f.taxIva && <th className="px-2 py-1 text-right">BASE</th>}
                {f.taxIva && <th className="px-2 py-1 text-right">IVA</th>}
                <th className="px-2 py-1 text-right">TOTAL {config.primaryCurrencySymbol}</th>
              </tr>
            </thead>
            <tbody>
              {filteredPurchases.map((pur) => (
                <tr key={pur.id} className="border-b border-[#003377] hover:bg-[#002299]">
                  <td className="px-2 py-1">{pur.date}</td>
                  <td className="px-2 py-1 font-bold text-[#FFFF55]">{pur.supplierInvoice}</td>
                  <td className="px-2 py-1">{pur.supplierRif} - {pur.supplierName}</td>
                  {f.taxIva && <td className="px-2 py-1 text-right">{formatMoney(pur.baseUsd)}</td>}
                  {f.taxIva && <td className="px-2 py-1 text-right">{formatMoney(pur.ivaUsd)}</td>}
                  <td className="px-2 py-1 text-right font-bold">{formatMoney(pur.totalUsd)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {tab === 'resumen' && (
        <div ref={scrollRef} className="grid flex-1 grid-cols-1 gap-3 overflow-auto md:grid-cols-2">
          <div className="dos-box p-3 space-y-2">
            <div className="border-b border-[#00AAAA] pb-1 font-bold text-[#FFFF55]">
              BALANCE OPERATIVO DEL PERIODO ({dateFrom} AL {dateTo})
            </div>
            <div className="flex justify-between">
              <span>(+) TOTAL VENTAS ({filteredSales.length} DOCS):</span>
              <strong className="text-[#55FF55]">{config.primaryCurrencySymbol}{formatMoney(totalSalesUsd)}</strong>
            </div>
            {f.taxIva && (
              <div className="flex justify-between text-[#AAAAAA]">
                <span>    IVA GENERADO EN VENTAS:</span>
                <span>{config.primaryCurrencySymbol}{formatMoney(totalSalesIva)}</span>
              </div>
            )}
            <div className="flex justify-between">
              <span>(-) TOTAL COMPRAS ({filteredPurchases.length} DOCS):</span>
              <strong className="text-[#FF5555]">{config.primaryCurrencySymbol}{formatMoney(totalPurchasesUsd)}</strong>
            </div>
            <div className="flex justify-between">
              <span>(-) TOTAL GASTOS OPERATIVOS ({filteredExpenses.length}):</span>
              <strong className="text-[#FF5555]">{config.primaryCurrencySymbol}{formatMoney(totalExpensesUsd)}</strong>
            </div>
            <div className="flex justify-between border-t border-[#00AAAA] pt-2 text-sm font-bold">
              <span className="text-[#FFFF55]">FLUJO NETO DEL PERIODO:</span>
              <span className={netFlowUsd >= 0 ? 'text-[#55FF55]' : 'text-[#FF5555]'}>
                {config.primaryCurrencySymbol}{formatMoney(netFlowUsd)}
              </span>
            </div>
          </div>

          <div className="dos-box p-3 space-y-2">
            <div className="border-b border-[#00AAAA] pb-1 font-bold text-[#FFFF55]">
              ESTADO DE CARTERA Y EXISTENCIAS
            </div>
            <div className="flex justify-between">
              <span>CUENTAS POR COBRAR PENDIENTES (CxC):</span>
              <strong className="text-[#55FFFF]">
                {config.primaryCurrencySymbol}{formatMoney(cxc.reduce((s, c) => s + c.balanceUsd, 0))}
              </strong>
            </div>
            <div className="flex justify-between">
              <span>CUENTAS POR PAGAR PENDIENTES (CxP):</span>
              <strong className="text-[#FF5555]">
                {config.primaryCurrencySymbol}{formatMoney(cxp.reduce((s, c) => s + c.balanceUsd, 0))}
              </strong>
            </div>
            <div className="flex justify-between border-t border-[#00AAAA] pt-2">
              <span>VALOR INVENTARIO ACTUAL (AL COSTO):</span>
              <strong className="text-[#FFFF55]">
                {config.primaryCurrencySymbol}
                {formatMoney(db.products.reduce((s, p) => s + p.costUsd * p.stock, 0))}
              </strong>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

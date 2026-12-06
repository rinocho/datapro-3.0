import React, { useEffect, useRef, useState } from 'react';
import { AppDatabase, LabelQueueItem, PrintJob, Product } from '../types';
import { formatMoney } from '../utils/format';
import { scrollSelectedIntoView } from '../utils/keyboard';

interface LabelsModuleProps {
  db: AppDatabase;
  initialQueue?: LabelQueueItem[];
  onOpenProductSearch: (cb: (p: Product) => void) => void;
  onPrint: (job: PrintJob) => void;
  registerF2Handler: (fn: (() => void) | null) => void;
  registerF5Handler: (fn: (() => void) | null) => void;
}

export const LabelsModule: React.FC<LabelsModuleProps> = ({
  db,
  initialQueue = [],
  onOpenProductSearch,
  onPrint,
  registerF2Handler,
  registerF5Handler,
}) => {
  const { config, products, labelTemplates } = db;
  const [queue, setQueue] = useState<LabelQueueItem[]>(initialQueue);
  const [cursor, setCursor] = useState(0);
  const [selectedTplId, setSelectedTplId] = useState(labelTemplates[0]?.id ?? 'lbl-50x25');
  const containerRef = useRef<HTMLDivElement>(null);
  const tableScrollRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    containerRef.current?.focus();
  }, []);

  useEffect(() => {
    setCursor((c) => Math.min(c, Math.max(queue.length - 1, 0)));
  }, [queue.length]);

  useEffect(() => {
    scrollSelectedIntoView(tableScrollRef.current);
  }, [cursor, queue.length]);

  const addProduct = (p: Product) => {
    setQueue((prev) => {
      const idx = prev.findIndex((i) => i.productId === p.id);
      if (idx >= 0) {
        return prev.map((item, i) => (i === idx ? { ...item, copies: item.copies + 1 } : item));
      }
      return [...prev, { productId: p.id, copies: 1 }];
    });
  };

  const printQueue = () => {
    const tpl = labelTemplates.find((t) => t.id === selectedTplId) ?? labelTemplates[0];
    const resolved = queue
      .map((item) => ({
        product: products.find((p) => p.id === item.productId),
        copies: item.copies,
      }))
      .filter((x): x is { product: Product; copies: number } => Boolean(x.product) && x.copies > 0);

    if (resolved.length === 0 || !tpl) return;
    onPrint({ type: 'labels', labelItems: resolved, labelTemplate: tpl });
  };

  useEffect(() => {
    registerF2Handler(() => () => onOpenProductSearch(addProduct));
    registerF5Handler(() => printQueue);
    return () => {
      registerF2Handler(null);
      registerF5Handler(null);
    };
  });

  const handleKeyDown = (e: React.KeyboardEvent) => {
    const inInput = (document.activeElement as HTMLElement | null)?.tagName.toLowerCase() === 'input';
    if (e.key === 'F7') {
      e.preventDefault();
      const idx = labelTemplates.findIndex((t) => t.id === selectedTplId);
      const next = labelTemplates[(idx + 1) % labelTemplates.length];
      if (next) setSelectedTplId(next.id);
      return;
    }
    if (inInput) return;

    if (e.key === 'ArrowDown' && queue.length > 0) {
      e.preventDefault();
      setCursor((c) => Math.min(c + 1, queue.length - 1));
    } else if (e.key === 'ArrowUp' && queue.length > 0) {
      e.preventDefault();
      setCursor((c) => Math.max(c - 1, 0));
    } else if ((e.key === '+' || e.key === 'ArrowRight') && queue[cursor]) {
      e.preventDefault();
      const targetId = queue[cursor].productId;
      setQueue((prev) => prev.map((q) => (q.productId === targetId ? { ...q, copies: q.copies + 1 } : q)));
    } else if ((e.key === '-' || e.key === 'ArrowLeft') && queue[cursor]) {
      e.preventDefault();
      const targetId = queue[cursor].productId;
      setQueue((prev) =>
        prev.map((q) => (q.productId === targetId ? { ...q, copies: Math.max(1, q.copies - 1) } : q))
      );
    } else if (e.key === 'Delete' && queue[cursor]) {
      e.preventDefault();
      const targetId = queue[cursor].productId;
      setQueue((prev) => prev.filter((q) => q.productId !== targetId));
    }
  };

  const activeTpl = labelTemplates.find((t) => t.id === selectedTplId) ?? labelTemplates[0];

  return (
    <div
      ref={containerRef}
      tabIndex={0}
      onKeyDown={handleKeyDown}
      className="flex h-full flex-col gap-2 overflow-hidden p-2 text-xs outline-none"
    >
      <div className="dos-box-inner flex flex-wrap items-center justify-between gap-2 px-3 py-1.5">
        <span className="font-bold text-[#FFFF55]">ETIQUETAS ([F2] AGREGAR | [+/-] COPIAS | [F7] PLANTILLA | [F5] IMPRIMIR)</span>
        <div className="flex items-center gap-2">
          <label className="text-[#55FFFF]">[F7] PLANTILLA:</label>
          <select
            value={selectedTplId}
            onChange={(e) => setSelectedTplId(e.target.value)}
            className="px-2 py-0.5"
          >
            {labelTemplates.map((t) => (
              <option key={t.id} value={t.id}>
                {t.name} ({t.widthMm}x{t.heightMm}mm)
              </option>
            ))}
          </select>
          <button
            type="button"
            onClick={() => onOpenProductSearch(addProduct)}
            className="border border-[#55FFFF] bg-[#00AAAA] px-3 py-0.5 font-bold text-black"
          >
            [F2] AGREGAR PRODUCTO
          </button>
          <button
            type="button"
            onClick={printQueue}
            disabled={queue.length === 0}
            className="border border-[#55FF55] bg-[#00AA00] px-3 py-0.5 font-bold text-black disabled:opacity-40"
          >
            [F5] IMPRIMIR COLA
          </button>
        </div>
      </div>

      <div className="grid flex-1 grid-cols-1 gap-2 overflow-hidden lg:grid-cols-12">
        <div ref={tableScrollRef} className="dos-box-inner overflow-auto lg:col-span-8">
          <table className="w-full border-collapse">
            <thead className="sticky top-0 bg-[#000080] text-[#55FFFF]">
              <tr className="border-b border-[#00AAAA]">
                <th className="px-2 py-1 text-left">CODIGO</th>
                <th className="px-2 py-1 text-left">DESCRIPCION</th>
                <th className="px-2 py-1 text-right">PRECIO {config.primaryCurrencySymbol}</th>
                <th className="px-2 py-1 text-right">COPIAS</th>
                <th className="px-2 py-1 text-center">ACCION</th>
              </tr>
            </thead>
            <tbody>
              {queue.length === 0 && (
                <tr>
                  <td colSpan={5} className="py-10 text-center text-[#AAAAAA]">
                    COLA VACIA. USE [F2] PARA AGREGAR PRODUCTOS O [F6] DESDE INVENTARIO.
                  </td>
                </tr>
              )}
              {queue.map((item, idx) => {
                const p = products.find((pr) => pr.id === item.productId);
                if (!p) return null;
                return (
                  <tr
                    key={item.productId}
                    onClick={() => setCursor(idx)}
                    className={`border-b border-[#003377] ${idx === cursor ? 'dos-selected-row' : 'hover:bg-[#002299]'}`}
                  >
                    <td className="px-2 py-1 font-bold text-[#FFFF55]">{p.code}</td>
                    <td className="px-2 py-1">{p.description}</td>
                    <td className="px-2 py-1 text-right">{formatMoney(p.priceUsd)}</td>
                    <td className="px-2 py-1 text-right">
                      <input
                        type="number"
                        min="1"
                        max="500"
                        value={item.copies}
                        onChange={(e) =>
                          setQueue((prev) =>
                            prev.map((q) =>
                              q.productId === item.productId
                                ? { ...q, copies: Math.max(1, parseInt(e.target.value, 10) || 1) }
                                : q
                            )
                          )
                        }
                        className="w-16 px-1 py-0.5 text-right"
                      />
                    </td>
                    <td className="px-2 py-1 text-center">
                      <button
                        type="button"
                        onClick={() =>
                          setQueue((prev) => prev.filter((q) => q.productId !== item.productId))
                        }
                        className="bg-[#AA0000] px-2 py-0.5 text-white"
                      >
                        QUITAR
                      </button>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>

        <div className="dos-box flex flex-col p-2 lg:col-span-4">
          <div className="mb-2 border-b border-[#00AAAA] pb-1 font-bold text-[#FFFF55]">
            VISTA PREVIA DE FORMATO
          </div>
          {activeTpl && (
            <div className="space-y-1 text-[#55FFFF]">
              <div>NOMBRE: <span className="text-white">{activeTpl.name}</span></div>
              <div>MEDIDAS: <span className="text-white">{activeTpl.widthMm}mm x {activeTpl.heightMm}mm</span></div>
              <div>FUENTE: <span className="text-white">{activeTpl.fontSizePx}px</span></div>
              <div>CAMPOS ACTIVOS:</div>
              <ul className="ml-4 list-disc text-white">
                {activeTpl.showCode && <li>Codigo</li>}
                {activeTpl.showReference && <li>Referencia</li>}
                {activeTpl.showDescription && <li>Descripcion</li>}
                {activeTpl.showPriceUsd && <li>Precio {config.primaryCurrencySymbol}</li>}
                {activeTpl.showPriceBs && config.features.dualCurrency && <li>Precio {config.secondaryCurrencySymbol}</li>}
                {activeTpl.showBarcode && <li>Codigo de Barras Visual</li>}
              </ul>
            </div>
          )}
          {queue.length > 0 && (
            <button
              type="button"
              onClick={() => setQueue([])}
              className="mt-auto border border-[#FF5555] bg-[#660000] px-3 py-1 font-bold text-white"
            >
              VACIAR COLA DE IMPRESION
            </button>
          )}
        </div>
      </div>
    </div>
  );
};

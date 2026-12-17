import React, { useEffect, useRef, useState } from 'react';
import {
  adjustProductStockInSupabase,
  deleteProductFromSupabase,
  getProductImageUrl,
  saveProductToSupabase,
  uploadProductPhotoToR2,
} from '../services/capibikerSync';
import { AppDatabase, Product, UnitType, UserAccount } from '../types';
import { formatMoney, uid } from '../utils/format';
import {
  handleExcelGridKeyDown,
  handleFormEnterNavigation,
  scrollSelectedIntoView,
} from '../utils/keyboard';

interface InventoryModuleProps {
  db: AppDatabase;
  currentUser: UserAccount;
  onUpdateDb: (updater: (prev: AppDatabase) => AppDatabase) => void;
  onPrintSingleLabel: (product: Product) => void;
  registerF5Handler?: (fn: (() => void) | null) => void;
  registerF6Handler: (fn: (() => void) | null) => void;
  registerEscHandler: (fn: (() => boolean) | null) => void;
}

const EMPTY_PRODUCT: Omit<Product, 'id'> = {
  code: '',
  reference: '',
  model: '',
  category: 'Repuestos',
  location: '',
  unit: 'UND' as UnitType,
  description: '',
  costUsd: 0,
  listPriceUsd: 0,
  wholesalePriceUsd: 0,
  priceUsd: 0,
  taxExempt: false,
  stock: 0,
  minStock: 3,
  imageKey: '',
  active: true,
};

export const InventoryModule: React.FC<InventoryModuleProps> = ({
  db,
  currentUser,
  onUpdateDb,
  onPrintSingleLabel,
  registerF5Handler,
  registerF6Handler,
  registerEscHandler,
}) => {
  const { config, products } = db;
  const f = config.features;
  const canEdit = currentUser.role !== 'Cajero/Vendedor';
  const canSeeCost = currentUser.role !== 'Cajero/Vendedor';

  const [query, setQuery] = useState('');
  const [cursor, setCursor] = useState(0);
  const [excelMode, setExcelMode] = useState(canEdit);
  const [activeCell, setActiveCell] = useState<{ row: number; col: number } | null>(null);
  const [dirtyIds, setDirtyIds] = useState<string[]>([]);
  const [savingCell, setSavingCell] = useState(false);

  const [editing, setEditing] = useState<Product | null>(null);
  const [isNew, setIsNew] = useState(false);
  const [adjustTarget, setAdjustTarget] = useState<Product | null>(null);
  const [adjustVal, setAdjustVal] = useState('0');
  const [deleteTarget, setDeleteTarget] = useState<Product | null>(null);
  const [statusMsg, setStatusMsg] = useState<{ text: string; ok: boolean } | null>(null);
  const [uploadingPhoto, setUploadingPhoto] = useState(false);
  const [photoBuster, setPhotoBuster] = useState(0);

  const containerRef = useRef<HTMLDivElement>(null);
  const searchRef = useRef<HTMLInputElement>(null);
  const tableScrollRef = useRef<HTMLDivElement>(null);
  const photoInputRef = useRef<HTMLInputElement>(null);
  const dirtyRef = useRef<Set<string>>(new Set());

  useEffect(() => {
    if (!editing && !adjustTarget && !deleteTarget && !excelMode) {
      containerRef.current?.focus();
    }
  }, [editing, adjustTarget, deleteTarget, excelMode]);

  const filtered = products.filter((p) => {
    const q = query.trim().toLowerCase();
    if (!q) return true;
    return (
      p.code.toLowerCase().includes(q) ||
      p.reference.toLowerCase().includes(q) ||
      (p.model ?? '').toLowerCase().includes(q) ||
      p.category.toLowerCase().includes(q) ||
      p.description.toLowerCase().includes(q)
    );
  });

  useEffect(() => {
    setCursor((c) => Math.min(c, Math.max(filtered.length - 1, 0)));
  }, [filtered.length]);

  useEffect(() => {
    scrollSelectedIntoView(tableScrollRef.current);
  }, [cursor, filtered.length]);

  const persistRowToSupabase = async (product: Product) => {
    if (!product.code.trim() || !product.description.trim()) return;
    setSavingCell(true);
    try {
      const saved = await saveProductToSupabase(product);
      dirtyRef.current.delete(product.id);
      dirtyRef.current.delete(saved.id);
      setDirtyIds(Array.from(dirtyRef.current));
      onUpdateDb((prev) => ({
        ...prev,
        products: prev.products.map((p) =>
          p.id === product.id || p.id === saved.id ? { ...saved } : p
        ),
      }));
      setStatusMsg({ text: `CELDA GUARDADA: ${saved.code}`, ok: true });
    } catch (err) {
      setStatusMsg({
        text: err instanceof Error ? `ERROR SUPABASE: ${err.message}` : 'ERROR GUARDANDO CAMBIO',
        ok: false,
      });
    } finally {
      setSavingCell(false);
    }
  };

  const flushDirtyRows = async () => {
    const ids = Array.from(dirtyRef.current);
    if (ids.length === 0) return;
    setSavingCell(true);
    let okCount = 0;
    for (const id of ids) {
      const target = db.products.find((p) => p.id === id);
      if (!target) continue;
      try {
        await saveProductToSupabase(target);
        dirtyRef.current.delete(id);
        okCount += 1;
      } catch (err) {
        setStatusMsg({
          text: err instanceof Error ? `ERROR EN ${target.code}: ${err.message}` : 'ERROR GUARDANDO',
          ok: false,
        });
      }
    }
    setDirtyIds(Array.from(dirtyRef.current));
    setSavingCell(false);
    if (okCount > 0) {
      setStatusMsg({ text: `${okCount} FILA(S) GUARDADAS EN SUPABASE.`, ok: true });
    }
  };

  useEffect(() => {
    registerF5Handler?.(() => {
      void flushDirtyRows();
    });
    registerF6Handler(() => {
      const target = filtered[cursor];
      if (target) onPrintSingleLabel(target);
    });
    registerEscHandler(() => {
      if (editing) {
        setEditing(null);
        return true;
      }
      if (adjustTarget) {
        setAdjustTarget(null);
        return true;
      }
      if (deleteTarget) {
        setDeleteTarget(null);
        return true;
      }
      return false;
    });
    return () => {
      registerF5Handler?.(null);
      registerF6Handler(null);
      registerEscHandler(null);
    };
  });

  const handleCellEdit = (
    productId: string,
    field: 'code' | 'reference' | 'model' | 'description' | 'costUsd' | 'wholesalePriceUsd' | 'priceUsd' | 'stock',
    rawValue: string
  ) => {
    dirtyRef.current.add(productId);
    setDirtyIds(Array.from(dirtyRef.current));

    onUpdateDb((prev) => ({
      ...prev,
      products: prev.products.map((p) => {
        if (p.id !== productId) return p;
        if (field === 'code' || field === 'reference' || field === 'model' || field === 'description') {
          return { ...p, [field]: rawValue.toUpperCase() };
        }
        if (field === 'stock') {
          return { ...p, stock: Math.max(0, parseInt(rawValue, 10) || 0) };
        }
        const n = Math.max(0, parseFloat(rawValue) || 0);
        return { ...p, [field]: n };
      }),
    }));
  };

  const toggleProductActive = async (product: Product) => {
    if (!canEdit) return;
    const updated: Product = { ...product, active: product.active === false };
    onUpdateDb((prev) => ({
      ...prev,
      products: prev.products.map((p) => (p.id === product.id ? updated : p)),
    }));
    await persistRowToSupabase(updated);
  };

  const handleTableKeyDown = (e: React.KeyboardEvent<HTMLDivElement>) => {
    if (editing || adjustTarget || deleteTarget) return;

    if (e.key === 'F9' && canEdit) {
      e.preventDefault();
      setExcelMode((v) => !v);
      return;
    }

    if (e.key === '/' && document.activeElement !== searchRef.current) {
      const tag = (document.activeElement as HTMLElement | null)?.tagName;
      if (tag !== 'INPUT') {
        e.preventDefault();
        searchRef.current?.focus();
        return;
      }
    }

    if (excelMode && handleExcelGridKeyDown(e, (r, c) => {
      setCursor(r);
      setActiveCell({ row: r, col: c });
    })) {
      return;
    }

    if (document.activeElement === searchRef.current) {
      if (e.key === 'ArrowDown' || e.key === 'Enter') {
        e.preventDefault();
        if (excelMode) {
          const firstCell = tableScrollRef.current?.querySelector<HTMLElement>(
            '[data-excel-row="0"][data-excel-col="0"]'
          );
          firstCell?.focus();
        } else {
          containerRef.current?.focus();
        }
      }
      return;
    }

    if ((e.key === 'F7' || e.key === 'Insert') && canEdit) {
      e.preventDefault();
      openNew();
      return;
    }

    if (excelMode) return;

    if (e.key === 'ArrowDown') {
      e.preventDefault();
      setCursor((c) => Math.min(c + 1, Math.max(filtered.length - 1, 0)));
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      setCursor((c) => Math.max(c - 1, 0));
    } else if (e.key === 'PageDown') {
      e.preventDefault();
      setCursor((c) => Math.min(c + 8, Math.max(filtered.length - 1, 0)));
    } else if (e.key === 'PageUp') {
      e.preventDefault();
      setCursor((c) => Math.max(c - 8, 0));
    } else if (e.key === 'Home') {
      e.preventDefault();
      setCursor(0);
    } else if (e.key === 'End') {
      e.preventDefault();
      setCursor(Math.max(filtered.length - 1, 0));
    } else if (e.key === 'Enter' && canEdit && filtered[cursor]) {
      e.preventDefault();
      setIsNew(false);
      setEditing({ ...filtered[cursor] });
    } else if (e.key === 'F8' && canEdit && filtered[cursor]) {
      e.preventDefault();
      setAdjustTarget(filtered[cursor]);
      setAdjustVal(String(filtered[cursor].stock));
    } else if (e.key === 'Delete' && canEdit && filtered[cursor]) {
      e.preventDefault();
      setDeleteTarget(filtered[cursor]);
    }
  };

  const openNew = () => {
    setIsNew(true);
    setEditing({
      id: uid('prod'),
      ...EMPTY_PRODUCT,
      code: `CB-${String(products.length + 1).padStart(4, '0')}`,
    });
  };

  const saveProduct = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editing || !editing.code.trim() || !editing.description.trim()) return;
    try {
      const saved = await saveProductToSupabase(editing);
      onUpdateDb((prev) => {
        const exists = prev.products.some((p) => p.id === editing.id || p.id === saved.id);
        return {
          ...prev,
          products: exists
            ? prev.products.map((p) => (p.id === editing.id || p.id === saved.id ? saved : p))
            : [saved, ...prev.products],
        };
      });
      setStatusMsg({ text: `PRODUCTO ${saved.code} GUARDADO EN CAPIBIKER (SUPABASE).`, ok: true });
      setEditing(null);
    } catch (err) {
      setStatusMsg({
        text: err instanceof Error ? `ERROR SUPABASE: ${err.message}` : 'ERROR AL GUARDAR PRODUCTO',
        ok: false,
      });
    }
  };

  const handlePhotoUpload = async (file: File) => {
    if (!editing || !editing.code.trim()) {
      setStatusMsg({ text: 'ESCRIBA PRIMERO EL CODIGO DEL PRODUCTO PARA SUBIR SU FOTO.', ok: false });
      return;
    }
    setUploadingPhoto(true);
    try {
      const clave = await uploadProductPhotoToR2(editing.code, file);
      setEditing((prev) => (prev ? { ...prev, imageKey: clave } : prev));
      setPhotoBuster((v) => v + 1);
      onUpdateDb((prev) => ({
        ...prev,
        products: prev.products.map((p) => (p.id === editing.id ? { ...p, imageKey: clave } : p)),
      }));
      setStatusMsg({ text: `FOTO SUBIDA A R2: ${clave}`, ok: true });
    } catch (err) {
      setStatusMsg({
        text: err instanceof Error ? `ERROR R2: ${err.message}` : 'ERROR SUBIENDO FOTO A R2',
        ok: false,
      });
    } finally {
      setUploadingPhoto(false);
    }
  };

  const applyStockAdjustment = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!adjustTarget) return;
    const newQty = Math.max(0, Math.round(parseFloat(adjustVal) || 0));
    try {
      await adjustProductStockInSupabase(adjustTarget, newQty);
      onUpdateDb((prev) => ({
        ...prev,
        products: prev.products.map((p) =>
          p.id === adjustTarget.id ? { ...p, stock: newQty } : p
        ),
      }));
      setStatusMsg({ text: `STOCK DE ${adjustTarget.code} ACTUALIZADO A ${newQty}.`, ok: true });
      setAdjustTarget(null);
    } catch (err) {
      setStatusMsg({
        text: err instanceof Error ? `ERROR AJUSTE: ${err.message}` : 'ERROR ACTUALIZANDO STOCK',
        ok: false,
      });
    }
  };

  const confirmDelete = async () => {
    if (!deleteTarget) return;
    try {
      await deleteProductFromSupabase(deleteTarget);
      onUpdateDb((prev) => ({
        ...prev,
        products: prev.products.filter((p) => p.id !== deleteTarget.id),
      }));
      setStatusMsg({ text: `PRODUCTO ${deleteTarget.code} ELIMINADO DE CAPIBIKER.`, ok: true });
      setDeleteTarget(null);
    } catch (err) {
      setStatusMsg({
        text: err instanceof Error ? `ERROR ELIMINAR: ${err.message}` : 'ERROR ELIMINANDO PRODUCTO',
        ok: false,
      });
      setDeleteTarget(null);
    }
  };

  const activeProd = filtered[cursor];
  const colLetters = [
    'A',
    ...(f.extendedProductFields ? ['B'] : []),
    'C',
    'D',
    ...(canSeeCost ? ['E'] : []),
    'F',
    'G',
    'H',
  ];

  return (
    <div
      ref={containerRef}
      tabIndex={0}
      onKeyDown={handleTableKeyDown}
      className="flex h-full flex-col gap-1.5 overflow-hidden p-2 outline-none"
    >
      <div className="dos-box-inner flex flex-wrap items-center justify-between gap-2 px-3 py-1.5 text-xs">
        <span className="font-bold text-[#FFFF55]">
          INVENTARIO CAPIBIKER ({filtered.length})
        </span>
        <div className="flex flex-wrap items-center gap-2">
          <input
            ref={searchRef}
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="[/] Filtrar codigo, marca, modelo, nombre..."
            className="w-60 px-2 py-0.5 text-xs"
          />
          {canEdit && (
            <>
              <button
                type="button"
                onClick={() => setExcelMode((v) => !v)}
                className={`border px-2.5 py-0.5 font-bold ${
                  excelMode
                    ? 'border-[#FFFF55] bg-[#00AAAA] text-black'
                    : 'border-[#55FFFF] bg-[#0000AA] text-[#55FFFF]'
                }`}
              >
                [F9] MODO EXCEL: {excelMode ? 'ON' : 'OFF'}
              </button>
              {dirtyIds.length > 0 && (
                <button
                  type="button"
                  disabled={savingCell}
                  onClick={() => void flushDirtyRows()}
                  className="border border-[#FFFF55] bg-[#AA5500] px-2.5 py-0.5 font-bold text-white"
                >
                  [F5] GUARDAR ({dirtyIds.length})
                </button>
              )}
              <button
                type="button"
                onClick={openNew}
                className="border border-[#55FF55] bg-[#00AA00] px-3 py-0.5 font-bold text-black"
              >
                [F7] + NUEVO PRODUCTO
              </button>
            </>
          )}
        </div>
      </div>

      {/* Excel Formula / Active Cell Bar */}
      <div className="dos-excel-formula-bar text-xs">
        <div className="flex items-center gap-2 truncate">
          <span className="border border-[#00AAAA] bg-[#000080] px-2 py-0.5 font-bold text-[#FFFF55]">
            {activeCell
              ? `${colLetters[activeCell.col] ?? 'CEL'}${activeCell.row + 1}`
              : `FILA ${filtered.length > 0 ? cursor + 1 : 0}`}
          </span>
          <span className="text-[#55FFFF] truncate">
            {activeProd
              ? `fx: ${activeProd.code} · ${activeProd.description} (DETAL $${formatMoney(activeProd.priceUsd)} | STOCK ${activeProd.stock})`
              : 'Sin articulos en filtro'}
          </span>
        </div>
        <span className="text-[11px] text-[#AAAAAA]">
          {savingCell
            ? 'GUARDANDO EN SUPABASE...'
            : excelMode
              ? '[FLECHAS] Mover celda · [ENTER] Bajar fila · Autoguardado al salir de celda'
              : '[ARRIBA/ABAJO] Elegir · [ENTER] Abrir ficha y foto · [F9] Activar edicion Excel'}
        </span>
      </div>

      {statusMsg && (
        <div
          className={`border px-2 py-1 text-xs font-bold ${
            statusMsg.ok
              ? 'border-[#55FF55] bg-[#004400] text-[#55FF55]'
              : 'border-[#FF5555] bg-[#660000] text-[#FFFF55]'
          }`}
        >
          {statusMsg.text}
        </div>
      )}

      <div ref={tableScrollRef} data-excel-grid className="dos-box-inner flex-1 overflow-auto">
        <table className="dos-excel-table text-xs">
          <thead className="sticky top-0 z-10">
            <tr>
              <th className="dos-excel-row-num py-1">#</th>
              <th className="px-1.5 py-1 text-center w-12">FOTO</th>
              <th className="px-2 py-1 text-left w-28">A · CODIGO</th>
              {f.extendedProductFields && <th className="px-2 py-1 text-left w-24">B · MARCA</th>}
              <th className="px-2 py-1 text-left w-24">MODELO</th>
              <th className="px-2 py-1 text-left min-w-[220px]">DESCRIPCION</th>
              {canSeeCost && <th className="px-2 py-1 text-right w-20">COSTO</th>}
              <th className="px-2 py-1 text-right w-20">MAYOR</th>
              <th className="px-2 py-1 text-right w-24">DETAL {config.primaryCurrencySymbol}</th>
              {f.dualCurrency && (
                <th className="px-2 py-1 text-right w-24">DETAL {config.secondaryCurrencySymbol}</th>
              )}
              <th className="px-2 py-1 text-right w-16">STOCK</th>
              <th className="px-2 py-1 text-center w-14">CAT</th>
              <th className="px-2 py-1 text-center">ACCIONES</th>
            </tr>
          </thead>
          <tbody>
            {filtered.map((p, idx) => {
              const selected = idx === cursor;
              const low = f.lowStockAlerts && p.stock <= p.minStock;
              const imgUrl = getProductImageUrl(p.imageKey, config.r2PublicUrl, photoBuster);
              const isDirty = dirtyIds.includes(p.id);

              let colIdx = 0;
              const cCode = colIdx++;
              const cBrand = f.extendedProductFields ? colIdx++ : -1;
              const cModel = colIdx++;
              const cDesc = colIdx++;
              const cCost = canSeeCost ? colIdx++ : -1;
              const cMayor = colIdx++;
              const cDetal = colIdx++;
              const cStock = colIdx++;

              const onCellBlur = () => {
                if (dirtyRef.current.has(p.id)) {
                  void persistRowToSupabase(p);
                }
              };

              return (
                <tr
                  key={p.id}
                  onClick={() => setCursor(idx)}
                  className={`${selected ? 'dos-selected-row' : ''} ${isDirty ? 'bg-[#332200]' : ''}`}
                >
                  <td className="dos-excel-row-num">{idx + 1}</td>
                  <td className="px-1 py-0.5 text-center">
                    {imgUrl ? (
                      <img
                        src={imgUrl}
                        alt={p.code}
                        loading="lazy"
                        className="inline-block h-6 w-6 border border-[#00AAAA] bg-white object-contain"
                      />
                    ) : (
                      <span className="text-[10px] text-[#AAAAAA]">---</span>
                    )}
                  </td>

                  {excelMode && canEdit ? (
                    <>
                      <td className="dos-excel-cell">
                        <input
                          type="text"
                          data-excel-row={idx}
                          data-excel-col={cCode}
                          value={p.code}
                          onFocus={() => {
                            setCursor(idx);
                            setActiveCell({ row: idx, col: cCode });
                          }}
                          onChange={(e) => handleCellEdit(p.id, 'code', e.target.value)}
                          onBlur={onCellBlur}
                          className="dos-excel-input font-bold"
                        />
                      </td>
                      {f.extendedProductFields && (
                        <td className="dos-excel-cell">
                          <input
                            type="text"
                            data-excel-row={idx}
                            data-excel-col={cBrand}
                            value={p.reference}
                            onFocus={() => {
                              setCursor(idx);
                              setActiveCell({ row: idx, col: cBrand });
                            }}
                            onChange={(e) => handleCellEdit(p.id, 'reference', e.target.value)}
                            onBlur={onCellBlur}
                            className="dos-excel-input"
                          />
                        </td>
                      )}
                      <td className="dos-excel-cell">
                        <input
                          type="text"
                          data-excel-row={idx}
                          data-excel-col={cModel}
                          value={p.model ?? ''}
                          onFocus={() => {
                            setCursor(idx);
                            setActiveCell({ row: idx, col: cModel });
                          }}
                          onChange={(e) => handleCellEdit(p.id, 'model', e.target.value)}
                          onBlur={onCellBlur}
                          className="dos-excel-input"
                        />
                      </td>
                      <td className="dos-excel-cell">
                        <input
                          type="text"
                          data-excel-row={idx}
                          data-excel-col={cDesc}
                          value={p.description}
                          onFocus={() => {
                            setCursor(idx);
                            setActiveCell({ row: idx, col: cDesc });
                          }}
                          onChange={(e) => handleCellEdit(p.id, 'description', e.target.value)}
                          onBlur={onCellBlur}
                          className="dos-excel-input"
                        />
                      </td>
                      {canSeeCost && (
                        <td className="dos-excel-cell">
                          <input
                            type="number"
                            step="0.01"
                            min="0"
                            data-excel-row={idx}
                            data-excel-col={cCost}
                            value={p.costUsd}
                            onFocus={(e) => {
                              setCursor(idx);
                              setActiveCell({ row: idx, col: cCost });
                              e.target.select();
                            }}
                            onChange={(e) => handleCellEdit(p.id, 'costUsd', e.target.value)}
                            onBlur={onCellBlur}
                            className="dos-excel-input text-right"
                          />
                        </td>
                      )}
                      <td className="dos-excel-cell">
                        <input
                          type="number"
                          step="0.01"
                          min="0"
                          data-excel-row={idx}
                          data-excel-col={cMayor}
                          value={p.wholesalePriceUsd ?? p.priceUsd}
                          onFocus={(e) => {
                            setCursor(idx);
                            setActiveCell({ row: idx, col: cMayor });
                            e.target.select();
                          }}
                          onChange={(e) => handleCellEdit(p.id, 'wholesalePriceUsd', e.target.value)}
                          onBlur={onCellBlur}
                          className="dos-excel-input text-right"
                        />
                      </td>
                      <td className="dos-excel-cell">
                        <input
                          type="number"
                          step="0.01"
                          min="0"
                          data-excel-row={idx}
                          data-excel-col={cDetal}
                          value={p.priceUsd}
                          onFocus={(e) => {
                            setCursor(idx);
                            setActiveCell({ row: idx, col: cDetal });
                            e.target.select();
                          }}
                          onChange={(e) => handleCellEdit(p.id, 'priceUsd', e.target.value)}
                          onBlur={onCellBlur}
                          className="dos-excel-input text-right font-bold"
                        />
                      </td>
                      {f.dualCurrency && (
                        <td className="px-2 py-1 text-right text-[#55FFFF]">
                          {formatMoney(p.priceUsd * config.exchangeRate)}
                        </td>
                      )}
                      <td className="dos-excel-cell">
                        <input
                          type="number"
                          step="1"
                          min="0"
                          data-excel-row={idx}
                          data-excel-col={cStock}
                          value={p.stock}
                          onFocus={(e) => {
                            setCursor(idx);
                            setActiveCell({ row: idx, col: cStock });
                            e.target.select();
                          }}
                          onChange={(e) => handleCellEdit(p.id, 'stock', e.target.value)}
                          onBlur={onCellBlur}
                          className={`dos-excel-input text-right font-bold ${
                            low ? 'text-[#FF5555]' : 'text-[#55FF55]'
                          }`}
                        />
                      </td>
                    </>
                  ) : (
                    <>
                      <td className="px-2 py-1 font-bold">{p.code}</td>
                      {f.extendedProductFields && <td className="px-2 py-1">{p.reference}</td>}
                      <td className="px-2 py-1">{p.model || '-'}</td>
                      <td className="px-2 py-1">{p.description}</td>
                      {canSeeCost && <td className="px-2 py-1 text-right">{formatMoney(p.costUsd)}</td>}
                      <td className="px-2 py-1 text-right">{formatMoney(p.wholesalePriceUsd ?? p.priceUsd)}</td>
                      <td className="px-2 py-1 text-right font-bold">{formatMoney(p.priceUsd)}</td>
                      {f.dualCurrency && (
                        <td className="px-2 py-1 text-right">{formatMoney(p.priceUsd * config.exchangeRate)}</td>
                      )}
                      <td className={`px-2 py-1 text-right font-bold ${low ? 'text-[#FF5555]' : 'text-[#55FF55]'}`}>
                        {p.stock} {low ? '(!)' : ''}
                      </td>
                    </>
                  )}

                  <td className="px-1.5 py-0.5 text-center font-bold">
                    <button
                      type="button"
                      disabled={!canEdit}
                      onClick={(e) => {
                        e.stopPropagation();
                        void toggleProductActive(p);
                      }}
                      className={`px-1.5 py-0.5 text-[11px] font-bold ${
                        p.active === false ? 'bg-[#660000] text-[#FF5555]' : 'bg-[#004400] text-[#55FF55]'
                      }`}
                    >
                      {p.active === false ? 'OFF' : 'ON'}
                    </button>
                  </td>
                  <td className="px-1.5 py-0.5 text-center whitespace-nowrap">
                    {canEdit && (
                      <>
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            setIsNew(false);
                            setEditing({ ...p });
                          }}
                          className="mr-1 bg-[#00AAAA] px-1.5 py-0.5 text-[11px] font-bold text-black"
                        >
                          FICHA/FOTO
                        </button>
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            setDeleteTarget(p);
                          }}
                          className="mr-1 bg-[#AA0000] px-1.5 py-0.5 text-[11px] font-bold text-white"
                        >
                          X
                        </button>
                      </>
                    )}
                    {f.labelPrinting && (
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          onPrintSingleLabel(p);
                        }}
                        className="bg-[#000080] border border-[#55FFFF] px-1.5 py-0.5 text-[11px] text-[#55FFFF]"
                      >
                        [F6]
                      </button>
                    )}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      {/* Product Create/Edit Modal */}
      {editing && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4 overflow-auto">
          <form
            data-dos-form
            onKeyDown={handleFormEnterNavigation}
            onSubmit={saveProduct}
            className="dos-box w-full max-w-3xl p-3 text-xs"
          >
            <div className="mb-2 flex items-center justify-between border-b border-[#00AAAA] pb-1">
              <span className="font-bold text-[#FFFF55]">
                {isNew ? 'CREAR NUEVO PRODUCTO (CAPIBIKER / R2)' : `EDITAR PRODUCTO: ${editing.code}`}
              </span>
              <button
                type="button"
                data-skip-enter
                onClick={() => setEditing(null)}
                className="bg-[#AA0000] px-2 py-0.5 text-white"
              >
                [ESC]
              </button>
            </div>

            <div className="grid grid-cols-1 gap-2 md:grid-cols-3">
              <div>
                <label className="block text-[#55FFFF]">CODIGO / BARRA *</label>
                <input
                  autoFocus
                  required
                  value={editing.code}
                  onChange={(e) => setEditing({ ...editing, code: e.target.value.toUpperCase() })}
                  className="w-full px-2 py-1"
                />
              </div>
              <div>
                <label className="block text-[#55FFFF]">MODELO DE MOTO</label>
                <input
                  value={editing.model ?? ''}
                  onChange={(e) => setEditing({ ...editing, model: e.target.value.toUpperCase() })}
                  placeholder="CG150, GY6, BERA..."
                  className="w-full px-2 py-1"
                />
              </div>
              <div>
                <label className="block text-[#55FFFF]">MARCA / REFERENCIA</label>
                <input
                  value={editing.reference}
                  onChange={(e) => setEditing({ ...editing, reference: e.target.value.toUpperCase() })}
                  placeholder="UNIMOTO, AUTOASIA..."
                  className="w-full px-2 py-1"
                />
              </div>

              <div className="md:col-span-2">
                <label className="block text-[#55FFFF]">NOMBRE / DESCRIPCION DEL ARTICULO *</label>
                <input
                  required
                  value={editing.description}
                  onChange={(e) => setEditing({ ...editing, description: e.target.value.toUpperCase() })}
                  className="w-full px-2 py-1"
                />
              </div>
              <div>
                <label className="block text-[#55FFFF]">UBICACION / ESTANTE</label>
                <input
                  value={editing.location}
                  onChange={(e) => setEditing({ ...editing, location: e.target.value.toUpperCase() })}
                  placeholder="A-1, C-5..."
                  className="w-full px-2 py-1"
                />
              </div>

              <div>
                <label className="block text-[#55FFFF]">COSTO ({config.primaryCurrencySymbol})</label>
                <input
                  type="number"
                  step="0.01"
                  value={editing.costUsd}
                  onChange={(e) => setEditing({ ...editing, costUsd: parseFloat(e.target.value) || 0 })}
                  className="w-full px-2 py-1 text-right"
                />
              </div>
              <div>
                <label className="block text-[#55FFFF]">LISTA DIST. (lista_d)</label>
                <input
                  type="number"
                  step="0.01"
                  value={editing.listPriceUsd ?? 0}
                  onChange={(e) => setEditing({ ...editing, listPriceUsd: parseFloat(e.target.value) || 0 })}
                  className="w-full px-2 py-1 text-right"
                />
              </div>
              <div>
                <label className="block text-[#55FFFF]">VENTA MAYOR (venta_m)</label>
                <input
                  type="number"
                  step="0.01"
                  value={editing.wholesalePriceUsd ?? 0}
                  onChange={(e) => setEditing({ ...editing, wholesalePriceUsd: parseFloat(e.target.value) || 0 })}
                  className="w-full px-2 py-1 text-right"
                />
              </div>

              <div>
                <label className="block text-[#55FFFF]">VENTA DETAL (venta_d) *</label>
                <input
                  type="number"
                  step="0.01"
                  value={editing.priceUsd}
                  onChange={(e) => setEditing({ ...editing, priceUsd: parseFloat(e.target.value) || 0 })}
                  className="w-full px-2 py-1 text-right font-bold"
                />
              </div>
              <div>
                <label className="block text-[#55FFFF]">STOCK ACTUAL</label>
                <input
                  type="number"
                  step="1"
                  value={editing.stock}
                  onChange={(e) => setEditing({ ...editing, stock: parseInt(e.target.value, 10) || 0 })}
                  className="w-full px-2 py-1 text-right"
                />
              </div>
            </div>

            {/* R2 Image Manager */}
            <div className="dos-box-inner mt-2 flex flex-wrap items-center gap-3 p-2">
              <div className="flex h-16 w-16 shrink-0 items-center justify-center border border-[#00AAAA] bg-white">
                {getProductImageUrl(editing.imageKey, config.r2PublicUrl, photoBuster) ? (
                  <img
                    src={getProductImageUrl(editing.imageKey, config.r2PublicUrl, photoBuster)}
                    alt={editing.code}
                    className="max-h-full max-w-full object-contain"
                  />
                ) : (
                  <span className="text-[10px] text-black">SIN FOTO</span>
                )}
              </div>
              <div className="flex-1 min-w-[200px] space-y-1">
                <label className="block text-[#55FFFF]">CLAVE IMAGEN R2 (ej: product/CODIGO.webp)</label>
                <input
                  value={editing.imageKey ?? ''}
                  onChange={(e) => setEditing({ ...editing, imageKey: e.target.value.trim() })}
                  placeholder="product/JXW366.webp"
                  className="w-full px-2 py-1"
                />
              </div>
              <input
                ref={photoInputRef}
                type="file"
                accept="image/*"
                className="hidden"
                onChange={(e) => {
                  const file = e.target.files?.[0];
                  if (file) void handlePhotoUpload(file);
                  e.target.value = '';
                }}
              />
              <button
                type="button"
                disabled={uploadingPhoto}
                onClick={() => photoInputRef.current?.click()}
                className="border border-[#55FFFF] bg-[#000080] px-3 py-1.5 font-bold text-[#55FFFF] disabled:opacity-50"
              >
                {uploadingPhoto ? 'SUBIENDO A R2...' : 'SUBIR FOTO A R2'}
              </button>
            </div>

            <div className="mt-2 flex flex-wrap items-center gap-4">
              <label className="flex items-center gap-2 text-[#55FF55]">
                <input
                  type="checkbox"
                  checked={editing.active !== false}
                  onChange={(e) => setEditing({ ...editing, active: e.target.checked })}
                />
                VISIBLE EN CATALOGO WEB CAPIBIKER (activo)
              </label>
              {f.taxIva && (
                <label className="flex items-center gap-2 text-[#FFFF55]">
                  <input
                    type="checkbox"
                    checked={editing.taxExempt}
                    onChange={(e) => setEditing({ ...editing, taxExempt: e.target.checked })}
                  />
                  EXENTO DE IVA (0%)
                </label>
              )}
            </div>

            <div className="mt-3 flex justify-end gap-2">
              <button type="button" onClick={() => setEditing(null)} className="border border-[#AAAAAA] bg-[#000080] px-3 py-1 text-white">
                CANCELAR [ESC]
              </button>
              <button type="submit" className="border border-[#55FF55] bg-[#00AA00] px-4 py-1 font-bold text-black">
                GUARDAR EN SUPABASE [ENTER]
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Quick Stock Adjustment Modal */}
      {adjustTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4">
          <form
            data-dos-form
            onKeyDown={handleFormEnterNavigation}
            onSubmit={applyStockAdjustment}
            className="dos-box w-full max-w-md p-3 text-xs"
          >
            <div className="mb-2 border-b border-[#00AAAA] pb-1 font-bold text-[#FFFF55]">
              AJUSTE RAPIDO DE INVENTARIO (SUPABASE)
            </div>
            <p className="mb-2">{adjustTarget.description}</p>
            <label className="block text-[#55FFFF]">NUEVA EXISTENCIA FISICA ({adjustTarget.unit}):</label>
            <input
              autoFocus
              type="number"
              step="1"
              value={adjustVal}
              onChange={(e) => setAdjustVal(e.target.value)}
              className="mt-1 mb-3 w-full px-2 py-1 text-right text-base font-bold"
            />
            <div className="flex justify-end gap-2">
              <button type="button" onClick={() => setAdjustTarget(null)} className="border border-[#AAAAAA] bg-[#000080] px-3 py-1 text-white">
                CANCELAR [ESC]
              </button>
              <button type="submit" className="border border-[#55FF55] bg-[#00AA00] px-4 py-1 font-bold text-black">
                APLICAR AJUSTE [ENTER]
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Delete Confirmation Modal */}
      {deleteTarget && (
        <div
          tabIndex={0}
          autoFocus
          onKeyDown={(e) => {
            if (e.key === 'Enter') {
              e.preventDefault();
              void confirmDelete();
            }
          }}
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4 outline-none"
        >
          <div className="dos-box w-full max-w-md p-3 text-xs">
            <div className="mb-2 border-b border-[#FF5555] pb-1 font-bold text-[#FF5555]">
              CONFIRMAR ELIMINACION DE PRODUCTO
            </div>
            <p className="mb-3">
              ¿Desea eliminar permanentemente <strong className="text-[#FFFF55]">{deleteTarget.code}</strong> ({deleteTarget.description}) de CapiBiker 1.0?
            </p>
            <div className="flex justify-end gap-2">
              <button type="button" onClick={() => setDeleteTarget(null)} className="border border-[#AAAAAA] bg-[#000080] px-3 py-1 text-white">
                CANCELAR [ESC]
              </button>
              <button type="button" onClick={() => void confirmDelete()} className="border border-[#FF5555] bg-[#AA0000] px-4 py-1 font-bold text-white">
                ELIMINAR [ENTER]
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

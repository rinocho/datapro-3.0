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
import { handleFormEnterNavigation, scrollSelectedIntoView } from '../utils/keyboard';

interface InventoryModuleProps {
  db: AppDatabase;
  currentUser: UserAccount;
  onUpdateDb: (updater: (prev: AppDatabase) => AppDatabase) => void;
  onPrintSingleLabel: (product: Product) => void;
  registerF6Handler: (fn: (() => void) | null) => void;
  registerEscHandler: (fn: (() => boolean) | null) => void;
}

const UNITS: UnitType[] = ['UND', 'KG', 'LT', 'CAJA', 'PAQ', 'MT'];

const EMPTY_PRODUCT: Omit<Product, 'id'> = {
  code: '',
  reference: '',
  model: '',
  category: 'Repuestos',
  location: '',
  unit: 'UND',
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
  registerF6Handler,
  registerEscHandler,
}) => {
  const { config, products } = db;
  const f = config.features;
  const canEdit = currentUser.role !== 'Cajero/Vendedor';
  const canSeeCost = currentUser.role !== 'Cajero/Vendedor';

  const [query, setQuery] = useState('');
  const [cursor, setCursor] = useState(0);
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

  useEffect(() => {
    if (!editing && !adjustTarget && !deleteTarget) {
      containerRef.current?.focus();
    }
  }, [editing, adjustTarget, deleteTarget]);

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

  useEffect(() => {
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
      registerF6Handler(null);
      registerEscHandler(null);
    };
  });

  const handleTableKeyDown = (e: React.KeyboardEvent) => {
    if (editing || adjustTarget || deleteTarget) return;
    if (document.activeElement === searchRef.current) {
      if (e.key === 'ArrowDown' || e.key === 'Enter') {
        e.preventDefault();
        containerRef.current?.focus();
      }
      return;
    }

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
    } else if ((e.key === 'F7' || e.key === 'Insert') && canEdit) {
      e.preventDefault();
      openNew();
    } else if (e.key === 'F8' && canEdit && filtered[cursor]) {
      e.preventDefault();
      setAdjustTarget(filtered[cursor]);
      setAdjustVal(String(filtered[cursor].stock));
    } else if (e.key === 'Delete' && canEdit && filtered[cursor]) {
      e.preventDefault();
      setDeleteTarget(filtered[cursor]);
    } else if (e.key === '/') {
      e.preventDefault();
      searchRef.current?.focus();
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

  return (
    <div
      ref={containerRef}
      tabIndex={0}
      onKeyDown={handleTableKeyDown}
      className="flex h-full flex-col gap-2 overflow-hidden p-2 outline-none"
    >
      <div className="dos-box-inner flex flex-wrap items-center justify-between gap-2 px-3 py-1.5 text-xs">
        <span className="font-bold text-[#FFFF55]">
          INVENTARIO ({filtered.length}) | [ARR/ABJ] | [ENTER] EDITAR | [F7] NUEVO | [F8] STOCK | [SUPR] BORRAR | [/] FILTRAR
        </span>
        <div className="flex items-center gap-2">
          <input
            ref={searchRef}
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="[/] Filtrar codigo, marca, modelo, nombre..."
            className="w-64 px-2 py-0.5 text-xs"
          />
          {canEdit && (
            <button
              type="button"
              onClick={openNew}
              className="border border-[#55FF55] bg-[#00AA00] px-3 py-0.5 font-bold text-black"
            >
              [F7] + NUEVO PRODUCTO
            </button>
          )}
        </div>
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

      <div ref={tableScrollRef} className="dos-box-inner flex-1 overflow-auto">
        <table className="w-full border-collapse text-xs">
          <thead className="sticky top-0 bg-[#000080] text-[#55FFFF]">
            <tr className="border-b border-[#00AAAA]">
              <th className="px-2 py-1 text-center">FOTO</th>
              <th className="px-2 py-1 text-left">CODIGO</th>
              {f.extendedProductFields && <th className="px-2 py-1 text-left">MARCA</th>}
              <th className="px-2 py-1 text-left">MODELO</th>
              {f.extendedProductFields && <th className="px-2 py-1 text-left">UBIC.</th>}
              <th className="px-2 py-1 text-left">DESCRIPCION</th>
              {canSeeCost && f.extendedProductFields && <th className="px-2 py-1 text-right">COSTO</th>}
              <th className="px-2 py-1 text-right">MAYOR</th>
              <th className="px-2 py-1 text-right">DETAL {config.primaryCurrencySymbol}</th>
              {f.dualCurrency && <th className="px-2 py-1 text-right">DETAL {config.secondaryCurrencySymbol}</th>}
              <th className="px-2 py-1 text-right">STOCK</th>
              <th className="px-2 py-1 text-center">CAT</th>
              <th className="px-2 py-1 text-center">ACCIONES</th>
            </tr>
          </thead>
          <tbody>
            {filtered.map((p, idx) => {
              const selected = idx === cursor;
              const low = f.lowStockAlerts && p.stock <= p.minStock;
              const imgUrl = getProductImageUrl(p.imageKey, config.r2PublicUrl, photoBuster);
              return (
                <tr
                  key={p.id}
                  onClick={() => setCursor(idx)}
                  className={`cursor-pointer border-b border-[#003377] ${selected ? 'dos-selected-row' : 'hover:bg-[#002299]'}`}
                >
                  <td className="px-2 py-1 text-center">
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
                  <td className="px-2 py-1 font-bold">{p.code}</td>
                  {f.extendedProductFields && <td className="px-2 py-1">{p.reference}</td>}
                  <td className="px-2 py-1">{p.model || '-'}</td>
                  {f.extendedProductFields && <td className="px-2 py-1">{p.location}</td>}
                  <td className="px-2 py-1">{p.description}</td>
                  {canSeeCost && f.extendedProductFields && (
                    <td className="px-2 py-1 text-right">{formatMoney(p.costUsd)}</td>
                  )}
                  <td className="px-2 py-1 text-right">{formatMoney(p.wholesalePriceUsd ?? p.priceUsd)}</td>
                  <td className="px-2 py-1 text-right font-bold">{formatMoney(p.priceUsd)}</td>
                  {f.dualCurrency && (
                    <td className="px-2 py-1 text-right">{formatMoney(p.priceUsd * config.exchangeRate)}</td>
                  )}
                  <td className={`px-2 py-1 text-right font-bold ${low ? 'text-[#FF5555]' : 'text-[#55FF55]'}`}>
                    {p.stock} {low ? '(!)' : ''}
                  </td>
                  <td className="px-2 py-1 text-center font-bold">
                    <span className={p.active === false ? 'text-[#FF5555]' : 'text-[#55FF55]'}>
                      {p.active === false ? 'OFF' : 'ON'}
                    </span>
                  </td>
                  <td className="px-2 py-1 text-center whitespace-nowrap">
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
                          EDITAR
                        </button>
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            setAdjustTarget(p);
                            setAdjustVal(String(p.stock));
                          }}
                          className="mr-1 bg-[#FFFF55] px-1.5 py-0.5 text-[11px] font-bold text-black"
                        >
                          STOCK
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
                        [F6] ETIQ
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
              <div>
                <label className="block text-[#55FFFF]">STOCK MINIMO</label>
                <input
                  type="number"
                  step="1"
                  value={editing.minStock}
                  onChange={(e) => setEditing({ ...editing, minStock: parseInt(e.target.value, 10) || 0 })}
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

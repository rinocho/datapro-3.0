import React, { useEffect, useRef, useState } from 'react';
import { saveClientToSupabase } from '../services/capibikerSync';
import { AppDatabase, ThirdParty } from '../types';
import { formatMoney, uid } from '../utils/format';
import { handleFormEnterNavigation, scrollSelectedIntoView } from '../utils/keyboard';

interface DirectoryModuleProps {
  db: AppDatabase;
  onUpdateDb: (updater: (prev: AppDatabase) => AppDatabase) => void;
  registerEscHandler: (fn: (() => boolean) | null) => void;
}

export const DirectoryModule: React.FC<DirectoryModuleProps> = ({
  db,
  onUpdateDb,
  registerEscHandler,
}) => {
  const [tab, setTab] = useState<'Cliente' | 'Proveedor'>('Cliente');
  const [cursor, setCursor] = useState(0);
  const [editing, setEditing] = useState<ThirdParty | null>(null);
  const [query, setQuery] = useState('');
  const [syncMsg, setSyncMsg] = useState<string | null>(null);
  const containerRef = useRef<HTMLDivElement>(null);
  const searchRef = useRef<HTMLInputElement>(null);
  const tableScrollRef = useRef<HTMLDivElement>(null);

  const list = db.thirdParties.filter((t) => {
    if (t.type !== tab) return false;
    const q = query.trim().toLowerCase();
    if (!q) return true;
    return t.rif.toLowerCase().includes(q) || t.name.toLowerCase().includes(q);
  });

  useEffect(() => {
    setCursor((c) => Math.min(c, Math.max(list.length - 1, 0)));
  }, [list.length]);

  useEffect(() => {
    scrollSelectedIntoView(tableScrollRef.current);
  }, [cursor, tab, list.length]);

  useEffect(() => {
    if (!editing) {
      containerRef.current?.focus();
    }
  }, [editing]);

  useEffect(() => {
    registerEscHandler(() => {
      if (editing) {
        setEditing(null);
        return true;
      }
      return false;
    });
    return () => registerEscHandler(null);
  });

  const openNew = () => {
    setEditing({
      id: uid(tab === 'Cliente' ? 'c' : 'pr'),
      type: tab,
      rif: '',
      name: '',
      phone: '',
      address: '',
      creditLimitUsd: 100,
    });
  };

  const saveParty = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editing || !editing.rif.trim() || !editing.name.trim()) return;
    let saved = { ...editing };
    if (editing.type === 'Cliente') {
      try {
        saved = await saveClientToSupabase(editing);
        setSyncMsg(`CLIENTE ${saved.rif} SINCRONIZADO CON CAPIBIKER.`);
      } catch (err) {
        setSyncMsg(err instanceof Error ? `ERROR SUPABASE: ${err.message}` : 'ERROR GUARDANDO EN SUPABASE');
      }
    }
    onUpdateDb((prev) => {
      const exists = prev.thirdParties.some((p) => p.id === editing.id || p.id === saved.id);
      return {
        ...prev,
        thirdParties: exists
          ? prev.thirdParties.map((p) => (p.id === editing.id || p.id === saved.id ? saved : p))
          : [saved, ...prev.thirdParties],
      };
    });
    setEditing(null);
  };

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (editing) return;
    if (document.activeElement === searchRef.current) {
      if (e.key === 'ArrowDown' || e.key === 'Enter') {
        e.preventDefault();
        containerRef.current?.focus();
      }
      return;
    }

    if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') {
      e.preventDefault();
      setTab((t) => (t === 'Cliente' ? 'Proveedor' : 'Cliente'));
      setCursor(0);
    } else if (e.key === 'ArrowDown') {
      e.preventDefault();
      setCursor((c) => Math.min(c + 1, Math.max(list.length - 1, 0)));
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      setCursor((c) => Math.max(c - 1, 0));
    } else if (e.key === 'PageDown') {
      e.preventDefault();
      setCursor((c) => Math.min(c + 8, Math.max(list.length - 1, 0)));
    } else if (e.key === 'PageUp') {
      e.preventDefault();
      setCursor((c) => Math.max(c - 8, 0));
    } else if (e.key === 'Home') {
      e.preventDefault();
      setCursor(0);
    } else if (e.key === 'End') {
      e.preventDefault();
      setCursor(Math.max(list.length - 1, 0));
    } else if (e.key === 'Enter' && list[cursor]) {
      e.preventDefault();
      setEditing({ ...list[cursor] });
    } else if (e.key === 'F7' || e.key === 'Insert') {
      e.preventDefault();
      openNew();
    } else if (e.key === '/') {
      e.preventDefault();
      searchRef.current?.focus();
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
        <div className="flex items-center gap-2">
          <span className="font-bold text-[#FFFF55]">DIRECTORIO ([IZQ/DER] PESTAÑA | [ENTER] EDITAR | [F7] NUEVO)</span>
          <button
            type="button"
            onClick={() => setTab('Cliente')}
            className={`px-3 py-0.5 font-bold ${tab === 'Cliente' ? 'bg-[#00AAAA] text-black' : 'border border-[#00AAAA] text-[#55FFFF]'}`}
          >
            CLIENTES
          </button>
          <button
            type="button"
            onClick={() => setTab('Proveedor')}
            className={`px-3 py-0.5 font-bold ${tab === 'Proveedor' ? 'bg-[#00AAAA] text-black' : 'border border-[#00AAAA] text-[#55FFFF]'}`}
          >
            PROVEEDORES
          </button>
        </div>

        <div className="flex items-center gap-2">
          <input
            ref={searchRef}
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="[/] Buscar RIF o nombre..."
            className="w-52 px-2 py-0.5"
          />
          <button
            type="button"
            onClick={openNew}
            className="border border-[#55FF55] bg-[#00AA00] px-3 py-0.5 font-bold text-black"
          >
            [F7] + NUEVO {tab.toUpperCase()}
          </button>
        </div>
      </div>

      {syncMsg && (
        <div className="border border-[#55FF55] bg-[#004400] px-2 py-1 font-bold text-[#55FF55]">
          {syncMsg}
        </div>
      )}

      <div ref={tableScrollRef} className="dos-box-inner flex-1 overflow-auto">
        <table className="dos-excel-table text-xs">
          <thead className="sticky top-0">
            <tr>
              <th className="dos-excel-row-num py-1">#</th>
              <th className="px-2 py-1 text-left">CEDULA / RIF</th>
              <th className="px-2 py-1 text-left">NOMBRE / RAZON SOCIAL</th>
              <th className="px-2 py-1 text-left">TELEFONO</th>
              <th className="px-2 py-1 text-left">DIRECCION</th>
              <th className="px-2 py-1 text-right">LIM. CREDITO</th>
              <th className="px-2 py-1 text-center">ACCION</th>
            </tr>
          </thead>
          <tbody>
            {list.map((p, idx) => (
              <tr
                key={p.id}
                onClick={() => setCursor(idx)}
                className={`cursor-pointer ${idx === cursor ? 'dos-selected-row' : ''}`}
              >
                <td className="dos-excel-row-num">{idx + 1}</td>
                <td className="px-2 py-1 font-bold text-[#FFFF55]">{p.rif}</td>
                <td className="px-2 py-1">{p.name}</td>
                <td className="px-2 py-1">{p.phone}</td>
                <td className="px-2 py-1">{p.address}</td>
                <td className="px-2 py-1 text-right">{db.config.primaryCurrencySymbol}{formatMoney(p.creditLimitUsd)}</td>
                <td className="px-2 py-1 text-center">
                  <button
                    type="button"
                    onClick={() => setEditing({ ...p })}
                    className="bg-[#00AAAA] px-2 py-0.5 font-bold text-black"
                  >
                    EDITAR
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {editing && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4">
          <form
            data-dos-form
            onKeyDown={handleFormEnterNavigation}
            onSubmit={saveParty}
            className="dos-box w-full max-w-lg p-3"
          >
            <div className="mb-2 border-b border-[#00AAAA] pb-1 font-bold text-[#FFFF55]">
              DATOS DEL {editing.type.toUpperCase()}
            </div>
            <div className="space-y-2">
              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="block text-[#55FFFF]">CEDULA / RIF *</label>
                  <input
                    autoFocus
                    required
                    value={editing.rif}
                    onChange={(e) => setEditing({ ...editing, rif: e.target.value.toUpperCase() })}
                    className="w-full px-2 py-1"
                  />
                </div>
                <div>
                  <label className="block text-[#55FFFF]">TELEFONO</label>
                  <input
                    value={editing.phone}
                    onChange={(e) => setEditing({ ...editing, phone: e.target.value })}
                    className="w-full px-2 py-1"
                  />
                </div>
              </div>
              <div>
                <label className="block text-[#55FFFF]">NOMBRE / RAZON SOCIAL *</label>
                <input
                  required
                  value={editing.name}
                  onChange={(e) => setEditing({ ...editing, name: e.target.value.toUpperCase() })}
                  className="w-full px-2 py-1"
                />
              </div>
              <div>
                <label className="block text-[#55FFFF]">DIRECCION FISCAL / ENTREGA</label>
                <input
                  value={editing.address}
                  onChange={(e) => setEditing({ ...editing, address: e.target.value.toUpperCase() })}
                  className="w-full px-2 py-1"
                />
              </div>
              <div>
                <label className="block text-[#55FFFF]">LIMITE DE CREDITO ({db.config.primaryCurrencySymbol})</label>
                <input
                  type="number"
                  step="1"
                  value={editing.creditLimitUsd}
                  onChange={(e) =>
                    setEditing({ ...editing, creditLimitUsd: parseFloat(e.target.value) || 0 })
                  }
                  className="w-full px-2 py-1 text-right"
                />
              </div>
            </div>
            <div className="mt-3 flex justify-end gap-2">
              <button type="button" onClick={() => setEditing(null)} className="border border-[#AAAAAA] bg-[#000080] px-3 py-1 text-white">
                CANCELAR [ESC]
              </button>
              <button type="submit" className="border border-[#55FF55] bg-[#00AA00] px-4 py-1 font-bold text-black">
                GUARDAR [ENTER]
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
};

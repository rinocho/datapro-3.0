import React, { useEffect, useRef, useState } from 'react';
import { Product, SystemConfig, ThirdParty } from '../types';
import { formatMoney } from '../utils/format';
import { scrollSelectedIntoView } from '../utils/keyboard';

interface HelpModalProps {
  onClose: () => void;
}

export const HelpModal: React.FC<HelpModalProps> = ({ onClose }) => {
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4">
      <div className="dos-box w-full max-w-2xl p-3 text-sm">
        <div className="mb-2 flex items-center justify-between border-b border-[#00AAAA] pb-1">
          <span className="font-bold text-[#FFFF55]">╔══ AYUDA DEL SISTEMA - ATAJOS DE TECLADO DATAPRO 3.0 ══╗</span>
          <button
            type="button"
            onClick={onClose}
            className="bg-[#AA0000] px-2 py-0.5 text-xs font-bold text-white"
          >
            [ESC] CERRAR
          </button>
        </div>

        <div className="grid grid-cols-1 gap-2 md:grid-cols-2">
          <div className="dos-box-inner p-2">
            <div className="mb-1 font-bold text-[#55FFFF]">TECLAS DE FUNCION GLOBALES</div>
            <div className="space-y-1 text-xs">
              <div><span className="text-[#FFFF55]">[F1]</span> Mostrar esta ventana de ayuda</div>
              <div><span className="text-[#FFFF55]">[F2]</span> Buscador rapido de productos/articulos</div>
              <div><span className="text-[#FFFF55]">[F3]</span> Selector / Directorio Clientes y Prov.</div>
              <div><span className="text-[#FFFF55]">[F4]</span> Cambiar Tasa de Cambio (si Moneda Dual activa)</div>
              <div><span className="text-[#FFFF55]">[F5]</span> Procesar e Imprimir (POS / Libros / Etiquetas)</div>
              <div><span className="text-[#FFFF55]">[F6]</span> Enviar producto seleccionado a Etiquetas</div>
              <div><span className="text-[#FFFF55]">[F10]</span> Activador de Modulos y Funciones (ON/OFF)</div>
              <div><span className="text-[#FFFF55]">[ESC]</span> Cerrar ventana o volver al Menu Principal</div>
            </div>
          </div>

          <div className="dos-box-inner p-2">
            <div className="mb-1 font-bold text-[#55FFFF]">NAVEGACION EN FORMULARIOS Y TABLAS</div>
            <div className="space-y-1 text-xs">
              <div><span className="text-[#FFFF55]">[ARRIBA / ABAJO]</span> Mover cursor en menus y tablas</div>
              <div><span className="text-[#FFFF55]">[IZQ / DER]</span> Cambiar pestañas o activar/desactivar [F10]</div>
              <div><span className="text-[#FFFF55]">[ENTER]</span> Abrir modulo, editar fila o avanzar campo</div>
              <div><span className="text-[#FFFF55]">[F7 / F8 / F9]</span> Nuevo, Ajuste Stock, Arqueo/Cond./Pago</div>
              <div><span className="text-[#FFFF55]">[+] / [-] / [SUPR]</span> Ajustar copias/cantidades o quitar fila</div>
              <div><span className="text-[#FFFF55]">[/]</span> Enfocar buscador en Inventario y Directorio</div>
              <div><span className="text-[#FFFF55]">[1-9, 0, C, U]</span> Acceso directo en Menu Principal</div>
            </div>
          </div>
        </div>

        <div className="mt-3 flex justify-end">
          <button
            type="button"
            onClick={onClose}
            className="border border-[#55FFFF] bg-[#00AAAA] px-4 py-1 font-bold text-black"
          >
            ACEPTAR [ESC]
          </button>
        </div>
      </div>
    </div>
  );
};

interface ProductSearchModalProps {
  products: Product[];
  config: SystemConfig;
  showCost?: boolean;
  onSelect: (product: Product) => void;
  onClose: () => void;
}

export const ProductSearchModal: React.FC<ProductSearchModalProps> = ({
  products,
  config,
  showCost = false,
  onSelect,
  onClose,
}) => {
  const [query, setQuery] = useState('');
  const [cursor, setCursor] = useState(0);
  const inputRef = useRef<HTMLInputElement>(null);
  const tableScrollRef = useRef<HTMLDivElement>(null);

  const filtered = products.filter((p) => {
    const q = query.trim().toLowerCase();
    if (!q) return true;
    return (
      p.code.toLowerCase().includes(q) ||
      p.reference.toLowerCase().includes(q) ||
      (p.model ?? '').toLowerCase().includes(q) ||
      p.description.toLowerCase().includes(q) ||
      p.category.toLowerCase().includes(q)
    );
  });

  useEffect(() => {
    inputRef.current?.focus();
  }, []);

  useEffect(() => {
    setCursor(0);
  }, [query]);

  useEffect(() => {
    scrollSelectedIntoView(tableScrollRef.current);
  }, [cursor, filtered.length]);

  const handleKeyDown = (e: React.KeyboardEvent) => {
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
    } else if (e.key === 'Enter') {
      e.preventDefault();
      if (filtered[cursor]) {
        onSelect(filtered[cursor]);
      }
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4" onKeyDown={handleKeyDown}>
      <div className="dos-box flex max-h-[85vh] w-full max-w-5xl flex-col p-3">
        <div className="mb-2 flex items-center justify-between border-b border-[#00AAAA] pb-1">
          <span className="font-bold text-[#FFFF55]">[F2] BUSCADOR INSTANTANEO DE PRODUCTOS / ARTICULOS</span>
          <button type="button" onClick={onClose} className="bg-[#AA0000] px-2 py-0.5 text-xs font-bold text-white">
            [ESC] CERRAR
          </button>
        </div>

        <div className="mb-2 flex items-center gap-2">
          <label className="text-xs font-bold text-[#55FFFF]">BUSCAR (COD / MARCA / MODELO / DESC):</label>
          <input
            ref={inputRef}
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Escriba para filtrar..."
            className="flex-1 px-2 py-1 text-sm"
          />
        </div>

        <div ref={tableScrollRef} className="dos-box-inner flex-1 overflow-auto">
          <table className="dos-excel-table text-xs">
            <thead className="sticky top-0">
              <tr>
                <th className="dos-excel-row-num py-1">#</th>
                <th className="px-2 py-1 text-left">CODIGO</th>
                <th className="px-2 py-1 text-left">MARCA</th>
                <th className="px-2 py-1 text-left">MODELO</th>
                <th className="px-2 py-1 text-left">DESCRIPCION</th>
                {showCost && <th className="px-2 py-1 text-right">COSTO</th>}
                <th className="px-2 py-1 text-right">MAYOR</th>
                <th className="px-2 py-1 text-right">DETAL {config.primaryCurrencySymbol}</th>
                {config.features.dualCurrency && (
                  <th className="px-2 py-1 text-right">DETAL {config.secondaryCurrencySymbol}</th>
                )}
                <th className="px-2 py-1 text-right">STOCK</th>
              </tr>
            </thead>
            <tbody>
              {filtered.length === 0 && (
                <tr>
                  <td colSpan={10} className="py-6 text-center text-[#FF5555]">
                    NO SE ENCONTRARON ARTICULOS CON ESE CRITERIO.
                  </td>
                </tr>
              )}
              {filtered.map((p, idx) => {
                const selected = idx === cursor;
                return (
                  <tr
                    key={p.id}
                    onClick={() => setCursor(idx)}
                    onDoubleClick={() => onSelect(p)}
                    className={`cursor-pointer ${selected ? 'dos-selected-row' : ''}`}
                  >
                    <td className="dos-excel-row-num">{idx + 1}</td>
                    <td className="px-2 py-1 font-bold">{p.code}</td>
                    <td className="px-2 py-1">{p.reference}</td>
                    <td className="px-2 py-1">{p.model || '-'}</td>
                    <td className="px-2 py-1">{p.description}</td>
                    {showCost && <td className="px-2 py-1 text-right">{formatMoney(p.costUsd)}</td>}
                    <td className="px-2 py-1 text-right">{formatMoney(p.wholesalePriceUsd ?? p.priceUsd)}</td>
                    <td className="px-2 py-1 text-right font-bold">{formatMoney(p.priceUsd)}</td>
                    {config.features.dualCurrency && (
                      <td className="px-2 py-1 text-right">{formatMoney(p.priceUsd * config.exchangeRate)}</td>
                    )}
                    <td className={`px-2 py-1 text-right font-bold ${p.stock <= p.minStock ? 'text-[#FF5555]' : 'text-[#55FF55]'}`}>
                      {p.stock}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>

        <div className="mt-2 flex items-center justify-between text-xs text-[#55FFFF]">
          <span>[FLECHAS] Navegar | [ENTER] o Doble Clic Seleccionar | [ESC] Cancelar</span>
          {filtered[cursor] && (
            <button
              type="button"
              onClick={() => onSelect(filtered[cursor])}
              className="border border-[#55FFFF] bg-[#00AAAA] px-3 py-1 font-bold text-black"
            >
              SELECCIONAR [ENTER]
            </button>
          )}
        </div>
      </div>
    </div>
  );
};

interface RateModalProps {
  config: SystemConfig;
  onSave: (newRate: number) => void;
  onClose: () => void;
}

export const RateModal: React.FC<RateModalProps> = ({ config, onSave, onClose }) => {
  const [val, setVal] = useState(config.exchangeRate.toString());
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    inputRef.current?.focus();
    inputRef.current?.select();
  }, []);

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    const num = parseFloat(val);
    if (!Number.isFinite(num) || num <= 0) return;
    onSave(num);
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4">
      <form onSubmit={submit} className="dos-box w-full max-w-md p-3">
        <div className="mb-2 flex items-center justify-between border-b border-[#00AAAA] pb-1">
          <span className="font-bold text-[#FFFF55]">[F4] AJUSTAR TASA DE CAMBIO</span>
          <button type="button" onClick={onClose} className="bg-[#AA0000] px-2 py-0.5 text-xs font-bold text-white">
            [ESC]
          </button>
        </div>

        <p className="mb-2 text-xs text-white">
          Tasa actual: <span className="font-bold text-[#55FFFF]">{formatMoney(config.exchangeRate)} {config.secondaryCurrencySymbol}/{config.primaryCurrencySymbol}</span>.
          Al actualizarla, todos los precios en {config.secondaryCurrencySymbol} se recalcularan automaticamente.
        </p>

        <div className="mb-3 flex items-center gap-2">
          <label className="text-xs font-bold text-[#FFFF55]">NUEVA TASA ({config.secondaryCurrencySymbol}):</label>
          <input
            ref={inputRef}
            type="number"
            step="0.01"
            min="0.01"
            value={val}
            onChange={(e) => setVal(e.target.value)}
            className="flex-1 px-2 py-1 text-right text-base font-bold"
          />
        </div>

        <div className="flex justify-end gap-2">
          <button type="button" onClick={onClose} className="border border-[#AAAAAA] bg-[#000080] px-3 py-1 text-xs text-white">
            CANCELAR [ESC]
          </button>
          <button type="submit" className="border border-[#55FFFF] bg-[#00AAAA] px-4 py-1 text-xs font-bold text-black">
            APLICAR TASA [ENTER]
          </button>
        </div>
      </form>
    </div>
  );
};

interface ThirdPartySelectModalProps {
  parties: ThirdParty[];
  filterType: 'Cliente' | 'Proveedor';
  onSelect: (party: ThirdParty) => void;
  onClose: () => void;
}

export const ThirdPartySelectModal: React.FC<ThirdPartySelectModalProps> = ({
  parties,
  filterType,
  onSelect,
  onClose,
}) => {
  const [query, setQuery] = useState('');
  const [cursor, setCursor] = useState(0);
  const inputRef = useRef<HTMLInputElement>(null);
  const tableScrollRef = useRef<HTMLDivElement>(null);

  const filtered = parties.filter((p) => {
    if (p.type !== filterType) return false;
    const q = query.trim().toLowerCase();
    if (!q) return true;
    return p.rif.toLowerCase().includes(q) || p.name.toLowerCase().includes(q);
  });

  useEffect(() => {
    inputRef.current?.focus();
  }, []);

  useEffect(() => {
    setCursor(0);
  }, [query]);

  useEffect(() => {
    scrollSelectedIntoView(tableScrollRef.current);
  }, [cursor, filtered.length]);

  const handleKeyDown = (e: React.KeyboardEvent) => {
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
    } else if (e.key === 'Enter') {
      e.preventDefault();
      if (filtered[cursor]) onSelect(filtered[cursor]);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4" onKeyDown={handleKeyDown}>
      <div className="dos-box flex max-h-[80vh] w-full max-w-3xl flex-col p-3">
        <div className="mb-2 flex items-center justify-between border-b border-[#00AAAA] pb-1">
          <span className="font-bold text-[#FFFF55]">SELECCIONAR {filterType.toUpperCase()}</span>
          <button type="button" onClick={onClose} className="bg-[#AA0000] px-2 py-0.5 text-xs font-bold text-white">
            [ESC] CERRAR
          </button>
        </div>

        <input
          ref={inputRef}
          type="text"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder={`Buscar ${filterType} por RIF o Nombre...`}
          className="mb-2 px-2 py-1 text-sm"
        />

        <div ref={tableScrollRef} className="dos-box-inner flex-1 overflow-auto">
          <table className="dos-excel-table text-xs">
            <thead className="sticky top-0">
              <tr>
                <th className="dos-excel-row-num py-1">#</th>
                <th className="px-2 py-1 text-left">RIF / CI</th>
                <th className="px-2 py-1 text-left">RAZON SOCIAL / NOMBRE</th>
                <th className="px-2 py-1 text-left">TELEFONO</th>
                <th className="px-2 py-1 text-right">LIM. CREDITO</th>
              </tr>
            </thead>
            <tbody>
              {filtered.map((p, idx) => (
                <tr
                  key={p.id}
                  onClick={() => setCursor(idx)}
                  onDoubleClick={() => onSelect(p)}
                  className={`cursor-pointer ${idx === cursor ? 'dos-selected-row' : ''}`}
                >
                  <td className="dos-excel-row-num">{idx + 1}</td>
                  <td className="px-2 py-1 font-bold">{p.rif}</td>
                  <td className="px-2 py-1">{p.name}</td>
                  <td className="px-2 py-1">{p.phone}</td>
                  <td className="px-2 py-1 text-right">${formatMoney(p.creditLimitUsd)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
};

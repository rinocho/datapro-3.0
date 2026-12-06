import React, { useEffect, useRef, useState } from 'react';
import { BUSINESS_PROFILES } from '../data/presets';
import { AppDatabase, BusinessProfileId, FeatureFlags } from '../types';
import { scrollSelectedIntoView } from '../utils/keyboard';

interface FeaturesModuleProps {
  db: AppDatabase;
  onUpdateDb: (updater: (prev: AppDatabase) => AppDatabase) => void;
}

interface FeatureItem {
  key: keyof FeatureFlags;
  group: 'MODULOS DEL MENU' | 'FUNCIONES OPERATIVAS';
  label: string;
  description: string;
}

const FEATURE_ITEMS: FeatureItem[] = [
  {
    key: 'multiCashRegister',
    group: 'MODULOS DEL MENU',
    label: 'Multi-Caja y Arqueo de Turnos',
    description: 'Permite seleccionar entre Caja 01, Caja 02, Caja Web y exigir apertura/cierre.',
  },
  {
    key: 'purchases',
    group: 'MODULOS DEL MENU',
    label: 'Modulo de Ingreso de Compras',
    description: 'Registrar facturas de proveedores y sumar stock/costos automaticamente.',
  },
  {
    key: 'cxc',
    group: 'MODULOS DEL MENU',
    label: 'Cuentas por Cobrar (CxC)',
    description: 'Control de facturas a credito a clientes, vencimientos y abonos.',
  },
  {
    key: 'cxp',
    group: 'MODULOS DEL MENU',
    label: 'Cuentas por Pagar (CxP)',
    description: 'Control de deuda con proveedores y registro de pagos.',
  },
  {
    key: 'expenses',
    group: 'MODULOS DEL MENU',
    label: 'Control de Gastos Operativos',
    description: 'Registro de egresos (alquiler, servicios, nomina, fletes) descontando caja.',
  },
  {
    key: 'accountingBooks',
    group: 'MODULOS DEL MENU',
    label: 'Libros Contables y Flujo de Caja',
    description: 'Libro de Ventas, Libro de Compras y Balance financiero imprimible.',
  },
  {
    key: 'labelPrinting',
    group: 'MODULOS DEL MENU',
    label: 'Impresion de Etiquetas y Habladores',
    description: 'Cola de impresion de etiquetas adhesivas y habladores de estanteria.',
  },
  {
    key: 'clientsDirectory',
    group: 'MODULOS DEL MENU',
    label: 'Directorio de Clientes y Proveedores',
    description: 'Si se desactiva, factura rapido a Consumidor Final sin pedir cliente.',
  },
  {
    key: 'userRoles',
    group: 'MODULOS DEL MENU',
    label: 'Control de Usuarios y Roles (PIN)',
    description: 'Si se desactiva, entra directo como Administrador sin solicitar PIN.',
  },
  {
    key: 'dualCurrency',
    group: 'FUNCIONES OPERATIVAS',
    label: 'Moneda Dual (USD + Bs y Tasa [F4])',
    description: 'Si se desactiva, todo el sistema trabaja en una sola moneda.',
  },
  {
    key: 'taxIva',
    group: 'FUNCIONES OPERATIVAS',
    label: 'Calculo y Desglose de IVA',
    description: 'Si se desactiva, emite notas/tickets directos sin base imponible ni IVA.',
  },
  {
    key: 'creditSales',
    group: 'FUNCIONES OPERATIVAS',
    label: 'Permitir Ventas a Credito en POS',
    description: 'Habilita la condicion Credito en Facturacion (si se apaga, solo Contado).',
  },
  {
    key: 'decimalQuantities',
    group: 'FUNCIONES OPERATIVAS',
    label: 'Cantidades Decimales / Bascula (Kg, Lt)',
    description: 'Permite vender fracciones como 0.500 Kg o 1.25 Lt (ideal supermercado/bodega).',
  },
  {
    key: 'posDiscounts',
    group: 'FUNCIONES OPERATIVAS',
    label: 'Descuentos por Linea en Facturacion',
    description: 'Muestra u oculta el campo % de descuento en la caja registradora.',
  },
  {
    key: 'extendedProductFields',
    group: 'FUNCIONES OPERATIVAS',
    label: 'Campos Extendidos (Pasillo, Ref, Costo)',
    description: 'Si se apaga, simplifica el inventario para bodega rapida.',
  },
  {
    key: 'lowStockAlerts',
    group: 'FUNCIONES OPERATIVAS',
    label: 'Alertas Visuales de Stock Minimo',
    description: 'Resalta en rojo los articulos por debajo del stock minimo configurado.',
  },
];

export const FeaturesModule: React.FC<FeaturesModuleProps> = ({ db, onUpdateDb }) => {
  const { features } = db.config;
  const [cursor, setCursor] = useState(0);
  const containerRef = useRef<HTMLDivElement>(null);
  const tableScrollRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    containerRef.current?.focus();
  }, []);

  useEffect(() => {
    scrollSelectedIntoView(tableScrollRef.current);
  }, [cursor]);

  const toggleFeature = (key: keyof FeatureFlags) => {
    onUpdateDb((prev) => ({
      ...prev,
      config: {
        ...prev.config,
        features: {
          ...prev.config.features,
          [key]: !prev.config.features[key],
        },
      },
    }));
  };

  const applyPresetFlags = (profileId: BusinessProfileId) => {
    const rec = BUSINESS_PROFILES[profileId].recommendedFlags;
    onUpdateDb((prev) => ({
      ...prev,
      config: {
        ...prev.config,
        businessProfile: profileId,
        features: {
          ...prev.config.features,
          ...rec,
        },
      },
    }));
  };

  const enableAll = () => {
    const allTrue: FeatureFlags = {
      multiCashRegister: true,
      purchases: true,
      cxc: true,
      cxp: true,
      expenses: true,
      accountingBooks: true,
      labelPrinting: true,
      clientsDirectory: true,
      userRoles: true,
      dualCurrency: true,
      taxIva: true,
      creditSales: true,
      decimalQuantities: true,
      posDiscounts: true,
      extendedProductFields: true,
      lowStockAlerts: true,
    };
    onUpdateDb((prev) => ({
      ...prev,
      config: { ...prev.config, features: allTrue },
    }));
  };

  const setFeature = (key: keyof FeatureFlags, value: boolean) => {
    onUpdateDb((prev) => ({
      ...prev,
      config: {
        ...prev.config,
        features: {
          ...prev.config.features,
          [key]: value,
        },
      },
    }));
  };

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      setCursor((c) => Math.min(c + 1, FEATURE_ITEMS.length - 1));
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      setCursor((c) => Math.max(c - 1, 0));
    } else if (e.key === 'PageDown') {
      e.preventDefault();
      setCursor((c) => Math.min(c + 5, FEATURE_ITEMS.length - 1));
    } else if (e.key === 'PageUp') {
      e.preventDefault();
      setCursor((c) => Math.max(c - 5, 0));
    } else if (e.key === 'Home') {
      e.preventDefault();
      setCursor(0);
    } else if (e.key === 'End') {
      e.preventDefault();
      setCursor(FEATURE_ITEMS.length - 1);
    } else if (e.key === 'ArrowRight') {
      e.preventDefault();
      const item = FEATURE_ITEMS[cursor];
      if (item) setFeature(item.key, true);
    } else if (e.key === 'ArrowLeft') {
      e.preventDefault();
      const item = FEATURE_ITEMS[cursor];
      if (item) setFeature(item.key, false);
    } else if (e.key === ' ' || e.key === 'Enter') {
      e.preventDefault();
      const item = FEATURE_ITEMS[cursor];
      if (item) toggleFeature(item.key);
    } else if (['1', '2', '3', '4', '5'].includes(e.key)) {
      e.preventDefault();
      const profiles = Object.keys(BUSINESS_PROFILES) as BusinessProfileId[];
      const target = profiles[Number(e.key) - 1];
      if (target) applyPresetFlags(target);
    } else if (e.key.toUpperCase() === 'A') {
      e.preventDefault();
      enableAll();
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
        <span className="font-bold text-[#FFFF55]">
          [F10] ACTIVADOR DE MODULOS Y FUNCIONES (ADAPTACION MULTI-NEGOCIO)
        </span>
        <span className="text-[#55FFFF]">
          [ARR/ABJ] MOVER | [IZQ] OFF | [DER] ON | [ESPACIO/ENTER] ALTERNAR | [1-5] RUBRO | [A] TODAS
        </span>
      </div>

      {/* Quick preset bar */}
      <div className="dos-box flex flex-wrap items-center gap-2 p-2">
        <span className="font-bold text-[#FFFF55]">AJUSTE RAPIDO POR RUBRO:</span>
        {(Object.keys(BUSINESS_PROFILES) as BusinessProfileId[]).map((pid, idx) => (
          <button
            key={pid}
            type="button"
            tabIndex={-1}
            onClick={() => applyPresetFlags(pid)}
            className={`px-2 py-1 font-bold ${
              db.config.businessProfile === pid
                ? 'border border-[#FFFF55] bg-[#00AAAA] text-black'
                : 'border border-[#00AAAA] bg-[#000080] text-[#55FFFF]'
            }`}
          >
            [{idx + 1}] {BUSINESS_PROFILES[pid].label.split('/')[0].trim().toUpperCase()}
          </button>
        ))}
        <button
          type="button"
          tabIndex={-1}
          onClick={enableAll}
          className="ml-auto border border-[#55FF55] bg-[#00AA00] px-2 py-1 font-bold text-black"
        >
          [A] ACTIVAR TODAS
        </button>
      </div>

      <div ref={tableScrollRef} className="dos-box-inner flex-1 overflow-auto">
        <table className="w-full border-collapse">
          <thead className="sticky top-0 bg-[#000080] text-[#55FFFF]">
            <tr className="border-b border-[#00AAAA]">
              <th className="w-20 px-2 py-1 text-center">ESTADO</th>
              <th className="px-2 py-1 text-left">TIPO</th>
              <th className="px-2 py-1 text-left">FUNCION / MODULO</th>
              <th className="px-2 py-1 text-left">IMPACTO EN EL SISTEMA</th>
            </tr>
          </thead>
          <tbody>
            {FEATURE_ITEMS.map((item, idx) => {
              const active = features[item.key];
              const selected = idx === cursor;
              return (
                <tr
                  key={item.key}
                  onClick={() => {
                    setCursor(idx);
                    toggleFeature(item.key);
                  }}
                  className={`cursor-pointer border-b border-[#003377] ${
                    selected ? 'dos-selected-row' : 'hover:bg-[#002299]'
                  }`}
                >
                  <td className="px-2 py-1.5 text-center font-bold">
                    <span className={selected ? 'text-black' : active ? 'text-[#55FF55]' : 'text-[#FF5555]'}>
                      {active ? '[X] ON ' : '[ ] OFF'}
                    </span>
                  </td>
                  <td className="px-2 py-1.5 text-[11px]">{item.group}</td>
                  <td className="px-2 py-1.5 font-bold">{item.label}</td>
                  <td className="px-2 py-1.5">{item.description}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </div>
  );
};

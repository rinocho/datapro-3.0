import React, { useEffect, useRef, useState } from 'react';
import { BUSINESS_PROFILES, getPresetProducts } from '../data/presets';
import { AppDatabase, BusinessProfileId, InvoiceTemplate, LabelTemplate } from '../types';
import { uid } from '../utils/format';
import { handleFormEnterNavigation } from '../utils/keyboard';

interface ConfigModuleProps {
  db: AppDatabase;
  onUpdateDb: (updater: (prev: AppDatabase) => AppDatabase) => void;
  onSyncCapiBiker: () => Promise<void>;
  syncing: boolean;
  syncError: string | null;
  onResetAll: () => void;
  onOpenFeatures: () => void;
}

const CONFIG_TABS: Array<'general' | 'tpl_inv' | 'tpl_lbl'> = ['general', 'tpl_inv', 'tpl_lbl'];

export const ConfigModule: React.FC<ConfigModuleProps> = ({
  db,
  onUpdateDb,
  onSyncCapiBiker,
  syncing,
  syncError,
  onResetAll,
  onOpenFeatures,
}) => {
  const { config, invoiceTemplates, labelTemplates } = db;
  const [tab, setTab] = useState<'general' | 'tpl_inv' | 'tpl_lbl'>('general');

  const [formCfg, setFormCfg] = useState({ ...config });
  const [selectedInvTplId, setSelectedInvTplId] = useState(invoiceTemplates[0]?.id ?? '');
  const [selectedLblTplId, setSelectedLblTplId] = useState(labelTemplates[0]?.id ?? '');
  const [msg, setMsg] = useState<string | null>(null);
  const containerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    containerRef.current?.focus();
  }, []);

  const activeInvTpl =
    invoiceTemplates.find((t) => t.id === selectedInvTplId) ?? invoiceTemplates[0];
  const activeLblTpl =
    labelTemplates.find((t) => t.id === selectedLblTplId) ?? labelTemplates[0];

  const saveGeneral = (e: React.FormEvent) => {
    e.preventDefault();
    onUpdateDb((prev) => ({
      ...prev,
      config: {
        ...prev.config,
        ...formCfg,
        features: prev.config.features,
      },
    }));
    setMsg('CONFIGURACION FISCAL Y DE MONEDA GUARDADA.');
  };

  const loadCatalogPreset = (profileId: BusinessProfileId) => {
    const newProducts = getPresetProducts(profileId);
    const info = BUSINESS_PROFILES[profileId];
    onUpdateDb((prev) => ({
      ...prev,
      config: {
        ...prev.config,
        businessProfile: profileId,
        companyName: info.defaultCompany,
        features: {
          ...prev.config.features,
          ...info.recommendedFlags,
        },
      },
      products: newProducts,
    }));
    setFormCfg((prev) => ({ ...prev, businessProfile: profileId, companyName: info.defaultCompany }));
    setMsg(`PERFIL "${info.label}" Y CATALOGO BASE (10 PRODUCTOS) CARGADOS.`);
  };

  const clearCatalog = () => {
    onUpdateDb((prev) => ({ ...prev, products: [] }));
    setMsg('INVENTARIO VACIADO PARA INICIAR DESDE CERO.');
  };

  const updateInvTpl = (patch: Partial<InvoiceTemplate>) => {
    if (!activeInvTpl) return;
    onUpdateDb((prev) => ({
      ...prev,
      invoiceTemplates: prev.invoiceTemplates.map((t) =>
        t.id === activeInvTpl.id ? { ...t, ...patch } : t
      ),
    }));
  };

  const duplicateInvTpl = () => {
    if (!activeInvTpl) return;
    const copy: InvoiceTemplate = {
      ...activeInvTpl,
      id: uid('tpl'),
      name: `${activeInvTpl.name} (COPIA)`,
    };
    onUpdateDb((prev) => ({
      ...prev,
      invoiceTemplates: [...prev.invoiceTemplates, copy],
    }));
    setSelectedInvTplId(copy.id);
  };

  const updateLblTpl = (patch: Partial<LabelTemplate>) => {
    if (!activeLblTpl) return;
    onUpdateDb((prev) => ({
      ...prev,
      labelTemplates: prev.labelTemplates.map((t) =>
        t.id === activeLblTpl.id ? { ...t, ...patch } : t
      ),
    }));
  };

  const duplicateLblTpl = () => {
    if (!activeLblTpl) return;
    const copy: LabelTemplate = {
      ...activeLblTpl,
      id: uid('lbl'),
      name: `${activeLblTpl.name} (COPIA)`,
    };
    onUpdateDb((prev) => ({
      ...prev,
      labelTemplates: [...prev.labelTemplates, copy],
    }));
    setSelectedLblTplId(copy.id);
  };

  const handleKeyDown = (e: React.KeyboardEvent) => {
    const activeTag = (document.activeElement as HTMLElement | null)?.tagName.toLowerCase();
    const inInput = activeTag === 'input' || activeTag === 'select' || activeTag === 'textarea';
    if (inInput) return;

    if (e.key === 'ArrowRight') {
      e.preventDefault();
      setTab((t) => CONFIG_TABS[(CONFIG_TABS.indexOf(t) + 1) % CONFIG_TABS.length]);
    } else if (e.key === 'ArrowLeft') {
      e.preventDefault();
      setTab((t) => CONFIG_TABS[(CONFIG_TABS.indexOf(t) - 1 + CONFIG_TABS.length) % CONFIG_TABS.length]);
    } else if ((e.key === 'ArrowDown' || e.key === 'ArrowUp') && tab === 'tpl_inv' && invoiceTemplates.length > 0) {
      e.preventDefault();
      const idx = invoiceTemplates.findIndex((t) => t.id === selectedInvTplId);
      const next =
        e.key === 'ArrowDown'
          ? (idx + 1) % invoiceTemplates.length
          : (idx - 1 + invoiceTemplates.length) % invoiceTemplates.length;
      setSelectedInvTplId(invoiceTemplates[next].id);
    } else if ((e.key === 'ArrowDown' || e.key === 'ArrowUp') && tab === 'tpl_lbl' && labelTemplates.length > 0) {
      e.preventDefault();
      const idx = labelTemplates.findIndex((t) => t.id === selectedLblTplId);
      const next =
        e.key === 'ArrowDown'
          ? (idx + 1) % labelTemplates.length
          : (idx - 1 + labelTemplates.length) % labelTemplates.length;
      setSelectedLblTplId(labelTemplates[next].id);
    } else if (e.key === 'F7') {
      e.preventDefault();
      if (tab === 'tpl_inv') duplicateInvTpl();
      if (tab === 'tpl_lbl') duplicateLblTpl();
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
          <span className="font-bold text-[#FFFF55]">CONFIGURACION ([IZQ/DER] PESTAÑA)</span>
          <button
            type="button"
            onClick={() => setTab('general')}
            className={`px-2 py-0.5 font-bold ${tab === 'general' ? 'bg-[#00AAAA] text-black' : 'border border-[#00AAAA] text-[#55FFFF]'}`}
          >
            EMPRESA, TASA Y RUBRO
          </button>
          <button
            type="button"
            onClick={() => setTab('tpl_inv')}
            className={`px-2 py-0.5 font-bold ${tab === 'tpl_inv' ? 'bg-[#00AAAA] text-black' : 'border border-[#00AAAA] text-[#55FFFF]'}`}
          >
            GRUPO A: PLANTILLAS FACTURA
          </button>
          <button
            type="button"
            onClick={() => setTab('tpl_lbl')}
            className={`px-2 py-0.5 font-bold ${tab === 'tpl_lbl' ? 'bg-[#00AAAA] text-black' : 'border border-[#00AAAA] text-[#55FFFF]'}`}
          >
            GRUPO B: PLANTILLAS ETIQUETAS
          </button>
        </div>

        <button
          type="button"
          onClick={onOpenFeatures}
          className="border border-[#FFFF55] bg-[#000080] px-3 py-0.5 font-bold text-[#FFFF55]"
        >
          [F10] ACTIVAR / DESACTIVAR FUNCIONES
        </button>
      </div>

      {msg && <div className="border border-[#55FF55] bg-[#004400] px-2 py-1 font-bold text-[#55FF55]">{msg}</div>}

      {tab === 'general' && (
        <div className="grid flex-1 grid-cols-1 gap-2 overflow-auto lg:grid-cols-12">
          <form
            data-dos-form
            onKeyDown={handleFormEnterNavigation}
            onSubmit={saveGeneral}
            className="dos-box space-y-2 p-3 lg:col-span-7"
          >
            <div className="border-b border-[#00AAAA] pb-1 font-bold text-[#FFFF55]">
              DATOS FISCALES, MONEDA E IMPUESTOS
            </div>
            <div className="grid grid-cols-1 gap-2 md:grid-cols-2">
              <div className="md:col-span-2">
                <label className="block text-[#55FFFF]">NOMBRE / RAZON SOCIAL DE LA EMPRESA</label>
                <input
                  value={formCfg.companyName}
                  onChange={(e) => setFormCfg({ ...formCfg, companyName: e.target.value.toUpperCase() })}
                  className="w-full px-2 py-1"
                />
              </div>
              <div>
                <label className="block text-[#55FFFF]">RIF / NIT / ID FISCAL</label>
                <input
                  value={formCfg.rif}
                  onChange={(e) => setFormCfg({ ...formCfg, rif: e.target.value.toUpperCase() })}
                  className="w-full px-2 py-1"
                />
              </div>
              <div>
                <label className="block text-[#55FFFF]">TELEFONO</label>
                <input
                  value={formCfg.phone}
                  onChange={(e) => setFormCfg({ ...formCfg, phone: e.target.value })}
                  className="w-full px-2 py-1"
                />
              </div>
              <div className="md:col-span-2">
                <label className="block text-[#55FFFF]">DIRECCION FISCAL</label>
                <input
                  value={formCfg.address}
                  onChange={(e) => setFormCfg({ ...formCfg, address: e.target.value.toUpperCase() })}
                  className="w-full px-2 py-1"
                />
              </div>
              <div>
                <label className="block text-[#55FFFF]">SIMBOLO MONEDA PRINCIPAL</label>
                <input
                  value={formCfg.primaryCurrencySymbol}
                  onChange={(e) => setFormCfg({ ...formCfg, primaryCurrencySymbol: e.target.value })}
                  className="w-full px-2 py-1"
                />
              </div>
              <div>
                <label className="block text-[#55FFFF]">SIMBOLO MONEDA SECUNDARIA</label>
                <input
                  value={formCfg.secondaryCurrencySymbol}
                  onChange={(e) => setFormCfg({ ...formCfg, secondaryCurrencySymbol: e.target.value })}
                  className="w-full px-2 py-1"
                />
              </div>
              <div>
                <label className="block text-[#55FFFF]">TASA DE CAMBIO ({formCfg.secondaryCurrencySymbol}/{formCfg.primaryCurrencySymbol})</label>
                <input
                  type="number"
                  step="0.01"
                  value={formCfg.exchangeRate}
                  onChange={(e) => setFormCfg({ ...formCfg, exchangeRate: parseFloat(e.target.value) || 1 })}
                  className="w-full px-2 py-1 text-right font-bold"
                />
              </div>
              <div>
                <label className="block text-[#55FFFF]">PORCENTAJE IVA (%)</label>
                <input
                  type="number"
                  step="0.5"
                  value={formCfg.ivaRate}
                  onChange={(e) => setFormCfg({ ...formCfg, ivaRate: parseFloat(e.target.value) || 0 })}
                  className="w-full px-2 py-1 text-right font-bold"
                />
              </div>
              <div>
                <label className="block text-[#55FFFF]">CATALOGO PARALELO (WEB)</label>
                <input
                  value={formCfg.catalogUrl ?? 'https://capi-biker-1-0.pages.dev/'}
                  onChange={(e) => setFormCfg({ ...formCfg, catalogUrl: e.target.value })}
                  className="w-full px-2 py-1"
                />
              </div>
              <div>
                <label className="block text-[#55FFFF]">URL PUBLICA IMAGENES R2</label>
                <input
                  value={formCfg.r2PublicUrl ?? 'https://pub-5f6f58dadb034907ab52f2fda882d049.r2.dev'}
                  onChange={(e) => setFormCfg({ ...formCfg, r2PublicUrl: e.target.value })}
                  className="w-full px-2 py-1"
                />
              </div>
            </div>
            <div className="flex flex-wrap items-center justify-between gap-2 pt-2">
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => void onSyncCapiBiker()}
                  disabled={syncing}
                  className="border border-[#55FFFF] bg-[#000080] px-3 py-1 font-bold text-[#55FFFF] disabled:opacity-50"
                >
                  {syncing ? 'SINCRONIZANDO...' : 'SINCRONIZAR CON CAPIBIKER 1.0'}
                </button>
                <span className="text-[11px] text-[#AAAAAA]">
                  PROD: {db.products.length} | CLI: {db.thirdParties.filter((t) => t.type === 'Cliente').length} | PED.WEB: {db.webOrders?.length ?? 0}
                </span>
              </div>
              <button type="submit" className="border border-[#55FF55] bg-[#00AA00] px-4 py-1 font-bold text-black">
                GUARDAR CONFIGURACION
              </button>
            </div>
            {syncError && (
              <div className="border border-[#FF5555] bg-[#660000] px-2 py-1 text-[#FFFF55]">
                {syncError}
              </div>
            )}
          </form>

          <div className="dos-box flex flex-col justify-between p-3 lg:col-span-5">
            <div>
              <div className="mb-2 border-b border-[#00AAAA] pb-1 font-bold text-[#FFFF55]">
                ADAPTAR SISTEMA A RUBRO / CATALOGO EJEMPLO
              </div>
              <p className="mb-2 text-[#AAAAAA]">
                Seleccione un perfil para adaptar las funciones activas y cargar 10 productos de ejemplo segun su tipo de comercio:
              </p>
              <div className="space-y-1.5">
                {(Object.keys(BUSINESS_PROFILES) as BusinessProfileId[]).map((pid) => (
                  <div key={pid} className="dos-box-inner flex items-center justify-between gap-2 p-1.5">
                    <div>
                      <div className="font-bold text-[#55FFFF]">{BUSINESS_PROFILES[pid].label}</div>
                      <div className="text-[11px] text-[#AAAAAA]">{BUSINESS_PROFILES[pid].description}</div>
                    </div>
                    <button
                      type="button"
                      onClick={() => loadCatalogPreset(pid)}
                      className="shrink-0 bg-[#00AAAA] px-2 py-1 font-bold text-black"
                    >
                      APLICAR
                    </button>
                  </div>
                ))}
              </div>
            </div>

            <div className="mt-3 flex flex-wrap justify-between gap-2 border-t border-[#00AAAA] pt-2">
              <button
                type="button"
                onClick={clearCatalog}
                className="border border-[#FFFF55] bg-[#664400] px-2 py-1 font-bold text-[#FFFF55]"
              >
                VACIAR INVENTARIO (INICIAR LIMPIO)
              </button>
              <button
                type="button"
                onClick={onResetAll}
                className="border border-[#FF5555] bg-[#AA0000] px-2 py-1 font-bold text-white"
              >
                RESTAURAR BASE DE FABRICA
              </button>
            </div>
          </div>
        </div>
      )}

      {tab === 'tpl_inv' && activeInvTpl && (
        <div className="grid flex-1 grid-cols-1 gap-2 overflow-auto lg:grid-cols-12">
          <div className="dos-box p-2 lg:col-span-4 space-y-1">
            <div className="mb-2 flex items-center justify-between border-b border-[#00AAAA] pb-1">
              <span className="font-bold text-[#FFFF55]">FORMATOS FACTURA/NOTA</span>
              <button type="button" onClick={duplicateInvTpl} className="bg-[#00AA00] px-2 py-0.5 font-bold text-black">
                + DUPLICAR
              </button>
            </div>
            {invoiceTemplates.map((t) => (
              <div
                key={t.id}
                onClick={() => setSelectedInvTplId(t.id)}
                className={`cursor-pointer border p-1.5 ${
                  t.id === activeInvTpl.id ? 'dos-selected-row border-[#FFFF55]' : 'border-[#004488] hover:bg-[#002299]'
                }`}
              >
                {t.name} ({t.widthMm}mm)
              </div>
            ))}
          </div>

          <div className="dos-box p-3 lg:col-span-8 space-y-2">
            <div className="border-b border-[#00AAAA] pb-1 font-bold text-[#FFFF55]">
              EDITANDO PLANTILLA: {activeInvTpl.name}
            </div>
            <div className="grid grid-cols-1 gap-2 md:grid-cols-2">
              <div>
                <label className="block text-[#55FFFF]">NOMBRE DE PLANTILLA</label>
                <input value={activeInvTpl.name} onChange={(e) => updateInvTpl({ name: e.target.value })} className="w-full px-2 py-1" />
              </div>
              <div>
                <label className="block text-[#55FFFF]">ENCABEZADO (EMPRESA)</label>
                <input value={activeInvTpl.headerTitle} onChange={(e) => updateInvTpl({ headerTitle: e.target.value })} className="w-full px-2 py-1" />
              </div>
              <div>
                <label className="block text-[#55FFFF]">RIF</label>
                <input value={activeInvTpl.rif} onChange={(e) => updateInvTpl({ rif: e.target.value })} className="w-full px-2 py-1" />
              </div>
              <div>
                <label className="block text-[#55FFFF]">TELEFONO</label>
                <input value={activeInvTpl.phone} onChange={(e) => updateInvTpl({ phone: e.target.value })} className="w-full px-2 py-1" />
              </div>
              <div className="md:col-span-2">
                <label className="block text-[#55FFFF]">DIRECCION</label>
                <input value={activeInvTpl.address} onChange={(e) => updateInvTpl({ address: e.target.value })} className="w-full px-2 py-1" />
              </div>
              <div className="md:col-span-2">
                <label className="block text-[#55FFFF]">PIE DE PAGINA</label>
                <input value={activeInvTpl.footerText} onChange={(e) => updateInvTpl({ footerText: e.target.value })} className="w-full px-2 py-1" />
              </div>
              <div>
                <label className="block text-[#55FFFF]">ANCHO DE PAPEL (MM)</label>
                <input type="number" value={activeInvTpl.widthMm} onChange={(e) => updateInvTpl({ widthMm: parseInt(e.target.value, 10) || 80 })} className="w-full px-2 py-1" />
              </div>
              <div>
                <label className="block text-[#55FFFF]">TAMANO DE LETRA (PX)</label>
                <input type="number" value={activeInvTpl.fontSizePx} onChange={(e) => updateInvTpl({ fontSizePx: parseInt(e.target.value, 10) || 12 })} className="w-full px-2 py-1" />
              </div>
            </div>

            <div className="dos-box-inner grid grid-cols-2 gap-2 p-2 md:grid-cols-3">
              <label className="flex items-center gap-2"><input type="checkbox" checked={activeInvTpl.showCode} onChange={(e) => updateInvTpl({ showCode: e.target.checked })} /> MOSTRAR CODIGO</label>
              <label className="flex items-center gap-2"><input type="checkbox" checked={activeInvTpl.showReference} onChange={(e) => updateInvTpl({ showReference: e.target.checked })} /> MOSTRAR REFERENCIA</label>
              <label className="flex items-center gap-2"><input type="checkbox" checked={activeInvTpl.showUsd} onChange={(e) => updateInvTpl({ showUsd: e.target.checked })} /> MOSTRAR {config.primaryCurrencySymbol}</label>
              <label className="flex items-center gap-2"><input type="checkbox" checked={activeInvTpl.showBs} onChange={(e) => updateInvTpl({ showBs: e.target.checked })} /> MOSTRAR {config.secondaryCurrencySymbol}</label>
              <label className="flex items-center gap-2"><input type="checkbox" checked={activeInvTpl.showIva} onChange={(e) => updateInvTpl({ showIva: e.target.checked })} /> DESGLOSAR IVA</label>
            </div>
          </div>
        </div>
      )}

      {tab === 'tpl_lbl' && activeLblTpl && (
        <div className="grid flex-1 grid-cols-1 gap-2 overflow-auto lg:grid-cols-12">
          <div className="dos-box p-2 lg:col-span-4 space-y-1">
            <div className="mb-2 flex items-center justify-between border-b border-[#00AAAA] pb-1">
              <span className="font-bold text-[#FFFF55]">FORMATOS ETIQUETAS</span>
              <button type="button" onClick={duplicateLblTpl} className="bg-[#00AA00] px-2 py-0.5 font-bold text-black">
                + DUPLICAR
              </button>
            </div>
            {labelTemplates.map((t) => (
              <div
                key={t.id}
                onClick={() => setSelectedLblTplId(t.id)}
                className={`cursor-pointer border p-1.5 ${
                  t.id === activeLblTpl.id ? 'dos-selected-row border-[#FFFF55]' : 'border-[#004488] hover:bg-[#002299]'
                }`}
              >
                {t.name} ({t.widthMm}x{t.heightMm}mm)
              </div>
            ))}
          </div>

          <div className="dos-box p-3 lg:col-span-8 space-y-2">
            <div className="border-b border-[#00AAAA] pb-1 font-bold text-[#FFFF55]">
              EDITANDO ETIQUETA: {activeLblTpl.name}
            </div>
            <div className="grid grid-cols-1 gap-2 md:grid-cols-2">
              <div className="md:col-span-2">
                <label className="block text-[#55FFFF]">NOMBRE DE PLANTILLA</label>
                <input value={activeLblTpl.name} onChange={(e) => updateLblTpl({ name: e.target.value })} className="w-full px-2 py-1" />
              </div>
              <div>
                <label className="block text-[#55FFFF]">ANCHO (MM)</label>
                <input type="number" value={activeLblTpl.widthMm} onChange={(e) => updateLblTpl({ widthMm: parseInt(e.target.value, 10) || 50 })} className="w-full px-2 py-1" />
              </div>
              <div>
                <label className="block text-[#55FFFF]">ALTO (MM)</label>
                <input type="number" value={activeLblTpl.heightMm} onChange={(e) => updateLblTpl({ heightMm: parseInt(e.target.value, 10) || 25 })} className="w-full px-2 py-1" />
              </div>
              <div>
                <label className="block text-[#55FFFF]">TAMANO DE FUENTE (PX)</label>
                <input type="number" value={activeLblTpl.fontSizePx} onChange={(e) => updateLblTpl({ fontSizePx: parseInt(e.target.value, 10) || 10 })} className="w-full px-2 py-1" />
              </div>
            </div>

            <div className="dos-box-inner grid grid-cols-2 gap-2 p-2 md:grid-cols-3">
              <label className="flex items-center gap-2"><input type="checkbox" checked={activeLblTpl.showCode} onChange={(e) => updateLblTpl({ showCode: e.target.checked })} /> MOSTRAR CODIGO</label>
              <label className="flex items-center gap-2"><input type="checkbox" checked={activeLblTpl.showReference} onChange={(e) => updateLblTpl({ showReference: e.target.checked })} /> MOSTRAR REFERENCIA</label>
              <label className="flex items-center gap-2"><input type="checkbox" checked={activeLblTpl.showDescription} onChange={(e) => updateLblTpl({ showDescription: e.target.checked })} /> MOSTRAR DESCRIPCION</label>
              <label className="flex items-center gap-2"><input type="checkbox" checked={activeLblTpl.showPriceUsd} onChange={(e) => updateLblTpl({ showPriceUsd: e.target.checked })} /> MOSTRAR PRECIO {config.primaryCurrencySymbol}</label>
              <label className="flex items-center gap-2"><input type="checkbox" checked={activeLblTpl.showPriceBs} onChange={(e) => updateLblTpl({ showPriceBs: e.target.checked })} /> MOSTRAR PRECIO {config.secondaryCurrencySymbol}</label>
              <label className="flex items-center gap-2"><input type="checkbox" checked={activeLblTpl.showBarcode} onChange={(e) => updateLblTpl({ showBarcode: e.target.checked })} /> CODIGO DE BARRAS</label>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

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
import {
  handleExcelGridKeyDown,
  handleFormEnterNavigation,
  scrollSelectedIntoView,
} from '../utils/keyboard';
import {
  markPurchasePaidInSupabase,
  registerPurchaseInSupabase,
  updateDraftPurchaseInSupabase,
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

const EXCEL_COL_LABELS = [
  'A · CODIGO',
  'B · DESCRIPCION',
  'C · CANT',
  'D · COSTO',
  'E · LISTA',
  'F · MAYOR',
  'G · DETAL',
];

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
  const { config, thirdParties, purchases, products } = db;
  const f = config.features;
  const suppliersList = thirdParties.filter((t) => t.type === 'Proveedor');
  const defaultSupplier = suppliersList[0];

  const [supplier, setSupplier] = useState<ThirdParty | undefined>(defaultSupplier);
  const [showNewSupplierBox, setShowNewSupplierBox] = useState(false);
  const [newSupName, setNewSupName] = useState('');
  const [newSupRif, setNewSupRif] = useState('');
  const [newSupPhone, setNewSupPhone] = useState('');
  const [supplierInvoice, setSupplierInvoice] = useState('');
  const [date, setDate] = useState(todayIso());
  const [condition, setCondition] = useState<PaymentCondition>('Contado');
  const [lines, setLines] = useState<PurchaseLine[]>([]);
  const [selectedLineIdx, setSelectedLineIdx] = useState(0);
  const [activeCell, setActiveCell] = useState<{ row: number; col: number } | null>(null);
  const [quickCode, setQuickCode] = useState('');
  const [editingDraft, setEditingDraft] = useState<{
    remoteId: number;
    label: string;
  } | null>(null);

  const [msg, setMsg] = useState<{ text: string; ok: boolean } | null>(null);
  const [saving, setSaving] = useState(false);

  const [showRemoteModal, setShowRemoteModal] = useState(false);
  const [remoteCursor, setRemoteCursor] = useState(0);
  const [processingRemote, setProcessingRemote] = useState(false);

  const tableScrollRef = useRef<HTMLDivElement>(null);
  const remoteModalRef = useRef<HTMLDivElement>(null);
  const remoteScrollRef = useRef<HTMLDivElement>(null);
  const quickCodeRef = useRef<HTMLInputElement>(null);
  const newSupNameRef = useRef<HTMLInputElement>(null);
  const invoiceInputRef = useRef<HTMLInputElement>(null);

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
      if (showNewSupplierBox) {
        setShowNewSupplierBox(false);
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

  useEffect(() => {
    if (!supplier && suppliersList.length > 0) {
      setSupplier(suppliersList[0]);
    }
  }, [supplier, suppliersList]);

  const handleCreateNewSupplier = () => {
    const cleanName = newSupName.trim().toUpperCase();
    if (!cleanName) {
      setMsg({ text: 'ESCRIBA EL NOMBRE DEL NUEVO PROVEEDOR.', ok: false });
      newSupNameRef.current?.focus();
      return;
    }
    const existing = suppliersList.find(
      (s) => s.name.trim().toUpperCase() === cleanName
    );
    if (existing) {
      setSupplier(existing);
      setShowNewSupplierBox(false);
      setNewSupName('');
      setNewSupRif('');
      setNewSupPhone('');
      setMsg({ text: `PROVEEDOR ${existing.name} SELECCIONADO.`, ok: true });
      invoiceInputRef.current?.focus();
      return;
    }

    const created: ThirdParty = {
      id: uid('pr'),
      type: 'Proveedor',
      rif: newSupRif.trim().toUpperCase() || cleanName,
      name: cleanName,
      phone: newSupPhone.trim(),
      address: '',
      creditLimitUsd: 0,
    };
    onUpdateDb((prev) => ({
      ...prev,
      thirdParties: [...prev.thirdParties, created],
    }));
    setSupplier(created);
    setShowNewSupplierBox(false);
    setNewSupName('');
    setNewSupRif('');
    setNewSupPhone('');
    setMsg({ text: `NUEVO PROVEEDOR "${created.name}" AGREGADO Y SELECCIONADO.`, ok: true });
    setTimeout(() => invoiceInputRef.current?.focus(), 40);
  };

  const addLine = (p: Product) => {
    setLines((prev) => {
      const existingIdx = prev.findIndex(
        (l) => l.productId === p.id || l.code.toUpperCase() === p.code.toUpperCase()
      );
      if (existingIdx >= 0) {
        setSelectedLineIdx(existingIdx);
        return prev;
      }
      const next = [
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
      setSelectedLineIdx(next.length - 1);
      return next;
    });
  };

  const addBlankLine = (initialCode = '') => {
    const clean = initialCode.trim().toUpperCase();
    setLines((prev) => {
      const next = [
        ...prev,
        {
          productId: uid('manual'),
          code: clean,
          description: clean ? `ARTICULO ${clean}` : '',
          qty: 1,
          costUsd: 0,
          listPriceUsd: 0,
          wholesalePriceUsd: 0,
          retailPriceUsd: 0,
          subtotalUsd: 0,
        },
      ];
      setSelectedLineIdx(next.length - 1);
      return next;
    });
  };

  const handleQuickCodeSubmit = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key !== 'Enter') return;
    e.preventDefault();
    e.stopPropagation();
    const q = quickCode.trim().toLowerCase();
    if (!q) {
      onOpenProductSearch(addLine);
      return;
    }
    const found = products.find(
      (p) =>
        p.code.toLowerCase() === q ||
        p.reference.toLowerCase() === q ||
        p.description.toLowerCase() === q
    );
    if (found) {
      addLine(found);
      setQuickCode('');
      setMsg({ text: `AGREGADO A LA HOJA: ${found.code} - ${found.description}`, ok: true });
    } else {
      addBlankLine(quickCode);
      setQuickCode('');
      setMsg({
        text: `RENGLON NUEVO "${quickCode.trim().toUpperCase()}" AGREGADO. COMPLETE DESCRIPCION, CANTIDAD Y COSTO.`,
        ok: true,
      });
    }
  };

  const updateLineField = (
    idx: number,
    field: 'code' | 'description' | 'qty' | 'costUsd' | 'listPriceUsd' | 'wholesalePriceUsd' | 'retailPriceUsd',
    value: string | number
  ) => {
    setLines((prev) =>
      prev.map((l, i) => {
        if (i !== idx) return l;
        if (field === 'code' || field === 'description') {
          return { ...l, [field]: String(value).toUpperCase() };
        }
        const numVal = Math.max(0, Number(value) || 0);
        const next = { ...l, [field]: numVal };
        next.subtotalUsd = Number((next.qty * next.costUsd).toFixed(2));
        return next;
      })
    );
  };

  const loadDraftForEdit = (pur: Purchase) => {
    if (!pur.remoteId) {
      setMsg({ text: 'ESTE BORRADOR NO TIENE ID REMOTO EN SUPABASE PARA EDITARSE.', ok: false });
      return;
    }
    if (pur.paid && pur.status === 'procesada') {
      setMsg({ text: `LA FACTURA ${pur.supplierInvoice} YA FUE PROCESADA Y NO PUEDE EDITARSE.`, ok: false });
      return;
    }

    const supToken = (pur.supplierName || pur.supplierRif || 'PROVEEDOR').trim();
    const matchedSup = thirdParties.find(
      (t) =>
        t.type === 'Proveedor' &&
        (t.name.toUpperCase().startsWith(supToken.toUpperCase()) ||
          t.rif.toUpperCase() === supToken.toUpperCase())
    );

    setSupplier(
      matchedSup ?? {
        id: `draft-sup-${pur.remoteId}`,
        type: 'Proveedor',
        rif: supToken.toUpperCase(),
        name: supToken.toUpperCase(),
        phone: '',
        address: '',
        creditLimitUsd: 0,
      }
    );
    setSupplierInvoice(pur.supplierInvoice.startsWith('S/N-') ? '' : pur.supplierInvoice);
    setDate(pur.date || todayIso());
    setCondition('Credito');

    const loadedLines: PurchaseLine[] = pur.lines.map((l, idx) => {
      const matchedProd = products.find(
        (p) => p.code.trim().toUpperCase() === l.code.trim().toUpperCase()
      );
      return {
        productId: matchedProd?.id || l.productId || `draft-ln-${pur.remoteId}-${idx}`,
        code: l.code.toUpperCase(),
        description: (l.description || matchedProd?.description || l.code).toUpperCase(),
        qty: l.qty || 1,
        costUsd: l.costUsd || 0,
        listPriceUsd: l.listPriceUsd ?? matchedProd?.listPriceUsd ?? l.costUsd ?? 0,
        wholesalePriceUsd: l.wholesalePriceUsd ?? matchedProd?.wholesalePriceUsd ?? matchedProd?.priceUsd ?? 0,
        retailPriceUsd: l.retailPriceUsd ?? matchedProd?.priceUsd ?? 0,
        subtotalUsd: Number(((l.qty || 1) * (l.costUsd || 0)).toFixed(2)),
      };
    });

    setLines(loadedLines);
    setSelectedLineIdx(0);
    setEditingDraft({
      remoteId: pur.remoteId,
      label: `${supToken.toUpperCase()} ${pur.supplierInvoice}`,
    });
    setShowRemoteModal(false);
    setMsg({
      text: `EDITANDO BORRADOR ${supToken.toUpperCase()} ${pur.supplierInvoice}. AGREGUE/MODIFIQUE RENGLONES Y PULSE [F5] PARA GUARDAR.`,
      ok: true,
    });
  };

  const cancelDraftEdit = () => {
    setEditingDraft(null);
    setLines([]);
    setSupplierInvoice('');
    setDate(todayIso());
    setCondition('Contado');
    setMsg({ text: 'EDICION DE BORRADOR CANCELADA.', ok: true });
  };

  const totalUnits = lines.reduce((s, l) => s + (Number(l.qty) || 0), 0);
  const totalUsd = lines.reduce((s, l) => s + l.subtotalUsd, 0);
  const ivaFactor = f.taxIva ? config.ivaRate / 100 : 0;
  const baseUsd = ivaFactor > 0 ? totalUsd / (1 + ivaFactor) : totalUsd;
  const ivaUsd = totalUsd - baseUsd;
  const totalBs = totalUsd * config.exchangeRate;

  const processPurchase = async () => {
    if (saving) return;
    if (!supplier || lines.length === 0) {
      setMsg({ text: 'SELECCIONE PROVEEDOR Y AGREGUE AL MENOS UN ARTICULO.', ok: false });
      return;
    }
    if (!editingDraft && !supplierInvoice.trim()) {
      setMsg({ text: 'INDIQUE EL NUMERO DE FACTURA DEL PROVEEDOR.', ok: false });
      return;
    }
    if (lines.some((l) => !l.code.trim() || !l.description.trim())) {
      setMsg({ text: 'TODOS LOS RENGLONES DEBEN TENER CODIGO Y DESCRIPCION.', ok: false });
      return;
    }

    setSaving(true);
    try {
      if (editingDraft) {
        const { supplierToken, cleanInvoice } = await updateDraftPurchaseInSupabase({
          remoteId: editingDraft.remoteId,
          supplierName: supplier.name,
          invoiceNumber: supplierInvoice,
          date,
          lines,
        });

        if (condition === 'Contado') {
          await markPurchasePaidInSupabase({
            supplierName: supplierToken,
            invoiceNumber: cleanInvoice,
            date,
            method: 'efectivo',
          });
        }

        const wasPaidNow = condition === 'Contado';
        const label = `${supplierToken} ${cleanInvoice || `ID-${editingDraft.remoteId}`}`;
        setSaving(false);
        setEditingDraft(null);
        setLines([]);
        setSupplierInvoice('');
        setCondition('Contado');
        setMsg({
          text: wasPaidNow
            ? `BORRADOR ${label} ACTUALIZADO, PAGADO Y SUMADO AL INVENTARIO.`
            : `BORRADOR ${label} ACTUALIZADO EN SUPABASE (${lines.length} RENGLONES).`,
          ok: true,
        });
        void onSyncCapiBiker();
        return;
      }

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
              const match = lines.find(
                (l) => l.productId === p.id || l.code.toUpperCase() === p.code.toUpperCase()
              );
              if (!match) return p;
              return {
                ...p,
                stock: Number((p.stock + match.qty).toFixed(3)),
                costUsd: match.costUsd > 0 ? match.costUsd : p.costUsd,
                listPriceUsd: match.listPriceUsd ?? p.listPriceUsd,
                wholesalePriceUsd: match.wholesalePriceUsd ?? p.wholesalePriceUsd,
                priceUsd:
                  match.retailPriceUsd && match.retailPriceUsd > 0 ? match.retailPriceUsd : p.priceUsd,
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
          : `COMPRA ${purchase.supplierInvoice} GUARDADA COMO BORRADOR EN SUPABASE.`,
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
    if (handleExcelGridKeyDown(e, (r, c) => {
      setSelectedLineIdx(r);
      setActiveCell({ row: r, col: c });
    })) {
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
  const activeLine = lines[selectedLineIdx];

  return (
    <form
      data-dos-form
      onKeyDown={handleFormAndTableKeyDown}
      onSubmit={savePurchase}
      className="flex h-full flex-col gap-1.5 overflow-hidden p-2 text-xs"
    >
      {/* Top Action Header */}
      <div className="dos-box-inner flex flex-wrap items-center justify-between gap-2 px-3 py-1.5">
        <span className="font-bold text-[#FFFF55]">
          HOJA DE COMPRAS A PROVEEDORES {editingDraft ? `— EDITANDO BORRADOR: ${editingDraft.label}` : '(CAPIBIKER)'}
        </span>
        <div className="flex flex-wrap items-center gap-2">
          {editingDraft && (
            <button
              type="button"
              data-skip-enter
              onClick={cancelDraftEdit}
              className="border border-[#FF5555] bg-[#660000] px-2.5 py-0.5 font-bold text-white"
            >
              CANCELAR EDICION
            </button>
          )}
          <button
            type="button"
            data-skip-enter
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
            [F7] FACTURAS / BORRADORES ({purchases.length} | {draftCount} PEND.)
          </button>
          <button
            type="button"
            data-skip-enter
            onClick={() => onOpenProductSearch(addLine)}
            className="border border-[#55FFFF] bg-[#00AAAA] px-3 py-0.5 font-bold text-black"
          >
            [F2] BUSCAR ARTICULO
          </button>
        </div>
      </div>

      {/* Header Fields */}
      <div className="dos-box grid grid-cols-1 gap-2 p-2 md:grid-cols-4">
        <div className="md:col-span-2">
          <label className="block text-[#55FFFF]">PROVEEDOR (ACTUALES / NUEVO)</label>
          <div className="flex gap-1">
            <select
              value={supplier?.id ?? ''}
              onChange={(e) => {
                if (e.target.value === '__NEW__') {
                  setShowNewSupplierBox(true);
                  setTimeout(() => newSupNameRef.current?.focus(), 30);
                  return;
                }
                const picked = suppliersList.find((s) => s.id === e.target.value);
                if (picked) setSupplier(picked);
              }}
              className="flex-1 px-2 py-1 font-bold"
            >
              {supplier && !suppliersList.some((s) => s.id === supplier.id) && (
                <option value={supplier.id}>{supplier.name}</option>
              )}
              {suppliersList.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name}{s.rif && s.rif !== s.name ? ` (${s.rif})` : ''}
                </option>
              ))}
              <option value="__NEW__">+ INGRESAR NUEVO PROVEEDOR...</option>
            </select>
            <button
              type="button"
              data-skip-enter
              onClick={() => {
                setShowNewSupplierBox((v) => !v);
                setTimeout(() => newSupNameRef.current?.focus(), 30);
              }}
              className="border border-[#55FF55] bg-[#00AA00] px-2 font-bold text-black"
              title="Agregar nuevo proveedor"
            >
              + NUEVO
            </button>
            <button
              type="button"
              data-skip-enter
              onClick={() => onOpenSupplierSearch((s) => setSupplier(s))}
              className="border border-[#55FFFF] bg-[#00AAAA] px-2 font-bold text-black"
              title="Buscar en directorio [F3]"
            >
              [F3]
            </button>
          </div>
        </div>
        <div>
          <label className="block text-[#55FFFF]">NRO FACTURA PROVEEDOR</label>
          <input
            ref={invoiceInputRef}
            autoFocus={!editingDraft}
            required={!editingDraft}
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

      {showNewSupplierBox && (
        <div className="dos-box-inner flex flex-wrap items-end gap-2 border border-[#55FF55] p-2">
          <div className="flex-1 min-w-[180px]">
            <label className="block font-bold text-[#55FF55]">NOMBRE DEL NUEVO PROVEEDOR *</label>
            <input
              ref={newSupNameRef}
              type="text"
              data-skip-arrow-nav
              value={newSupName}
              onChange={(e) => setNewSupName(e.target.value.toUpperCase())}
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  e.preventDefault();
                  e.stopPropagation();
                  handleCreateNewSupplier();
                } else if (e.key === 'Escape') {
                  e.preventDefault();
                  e.stopPropagation();
                  setShowNewSupplierBox(false);
                }
              }}
              placeholder="Ej: HONGJU, AUTOASIA, MOTOPARTES..."
              className="w-full px-2 py-1 font-bold"
            />
          </div>
          <div className="w-36">
            <label className="block text-[#55FFFF]">RIF / CEDULA (OPC.)</label>
            <input
              type="text"
              data-skip-arrow-nav
              value={newSupRif}
              onChange={(e) => setNewSupRif(e.target.value.toUpperCase())}
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  e.preventDefault();
                  e.stopPropagation();
                  handleCreateNewSupplier();
                }
              }}
              placeholder="J-00000000-0"
              className="w-full px-2 py-1"
            />
          </div>
          <div className="w-36">
            <label className="block text-[#55FFFF]">TELEFONO (OPC.)</label>
            <input
              type="text"
              data-skip-arrow-nav
              value={newSupPhone}
              onChange={(e) => setNewSupPhone(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  e.preventDefault();
                  e.stopPropagation();
                  handleCreateNewSupplier();
                }
              }}
              placeholder="0414-0000000"
              className="w-full px-2 py-1"
            />
          </div>
          <button
            type="button"
            data-skip-enter
            onClick={handleCreateNewSupplier}
            className="border border-[#55FF55] bg-[#00AA00] px-3 py-1 font-bold text-black"
          >
            CREAR Y USAR [ENTER]
          </button>
          <button
            type="button"
            data-skip-enter
            onClick={() => setShowNewSupplierBox(false)}
            className="border border-[#AAAAAA] bg-[#AA0000] px-2.5 py-1 font-bold text-white"
          >
            CANCELAR
          </button>
        </div>
      )}

      {editingDraft && (
        <div className="border border-[#FFFF55] bg-[#663300] px-2.5 py-1 font-bold text-[#FFFF55]">
          MODO EDICION DE BORRADOR #{editingDraft.remoteId} ({editingDraft.label}) · AGREGUE O EDITE CELDAS Y PULSE [F5] PARA GUARDAR CAMBIOS
        </div>
      )}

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

      {/* Excel Formula / Quick Add Bar */}
      <div className="dos-excel-formula-bar">
        <div className="flex flex-wrap items-center gap-2">
          <span className="border border-[#00AAAA] bg-[#000080] px-2 py-0.5 font-bold text-[#FFFF55]">
            {activeCell
              ? `CELDA: ${EXCEL_COL_LABELS[activeCell.col]?.split(' ')[0] ?? ''}${activeCell.row + 1}`
              : `FILA: ${lines.length > 0 ? selectedLineIdx + 1 : 0}`}
          </span>
          <span className="text-[#55FFFF] truncate max-w-md">
            fx: {activeLine ? `${activeLine.code} = ${activeLine.qty} x $${formatMoney(activeLine.costUsd)} -> $${formatMoney(activeLine.subtotalUsd)}` : 'Escriba un codigo abajo o pulse [F2]'}
          </span>
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          <input
            ref={quickCodeRef}
            type="text"
            value={quickCode}
            onChange={(e) => setQuickCode(e.target.value)}
            onKeyDown={handleQuickCodeSubmit}
            placeholder="Codigo rapido + [ENTER]..."
            className="w-48 px-2 py-0.5 text-xs"
          />
          <button
            type="button"
            data-skip-enter
            onClick={() => addBlankLine('')}
            className="border border-[#55FF55] bg-[#004400] px-2 py-0.5 font-bold text-[#55FF55]"
          >
            + RENGLON
          </button>
        </div>
      </div>

      {/* Excel Spreadsheet Table */}
      <div ref={tableScrollRef} data-excel-grid className="dos-box-inner flex-1 overflow-auto">
        <table className="dos-excel-table text-xs">
          <thead className="sticky top-0 z-10">
            <tr>
              <th className="dos-excel-row-num py-1">#</th>
              <th className="px-2 py-1 text-left w-28">A · CODIGO</th>
              <th className="px-2 py-1 text-left min-w-[210px]">B · DESCRIPCION</th>
              <th className="px-2 py-1 text-right w-20">C · CANT</th>
              <th className="px-2 py-1 text-right w-24">D · COSTO {config.primaryCurrencySymbol}</th>
              <th className="px-2 py-1 text-right w-24">E · LISTA</th>
              <th className="px-2 py-1 text-right w-24">F · MAYOR</th>
              <th className="px-2 py-1 text-right w-24">G · DETAL</th>
              <th className="px-2 py-1 text-right w-28">H · SUBTOTAL</th>
              <th className="px-2 py-1 text-center w-14">DEL</th>
            </tr>
          </thead>
          <tbody>
            {lines.length === 0 && (
              <tr>
                <td colSpan={10} className="py-10 text-center text-[#AAAAAA]">
                  HOJA VACIA. AGREGUE ARTICULOS CON [F2], ESCRIBA CODIGO RAPIDO ARRIBA O PULSE [F7] PARA EDITAR UN BORRADOR DE SUPABASE.
                </td>
              </tr>
            )}
            {lines.map((l, idx) => (
              <tr
                key={l.productId || `row-${idx}`}
                onClick={() => setSelectedLineIdx(idx)}
                className={idx === selectedLineIdx ? 'dos-selected-row' : ''}
              >
                <td className="dos-excel-row-num">{idx + 1}</td>
                <td className="dos-excel-cell">
                  <input
                    type="text"
                    data-excel-row={idx}
                    data-excel-col={0}
                    value={l.code}
                    onFocus={() => {
                      setSelectedLineIdx(idx);
                      setActiveCell({ row: idx, col: 0 });
                    }}
                    onChange={(e) => updateLineField(idx, 'code', e.target.value)}
                    className="dos-excel-input font-bold text-[#FFFF55]"
                  />
                </td>
                <td className="dos-excel-cell">
                  <input
                    type="text"
                    data-excel-row={idx}
                    data-excel-col={1}
                    value={l.description}
                    onFocus={() => {
                      setSelectedLineIdx(idx);
                      setActiveCell({ row: idx, col: 1 });
                    }}
                    onChange={(e) => updateLineField(idx, 'description', e.target.value)}
                    className="dos-excel-input"
                  />
                </td>
                <td className="dos-excel-cell">
                  <input
                    type="number"
                    step={f.decimalQuantities ? '0.01' : '1'}
                    min="1"
                    data-excel-row={idx}
                    data-excel-col={2}
                    value={l.qty}
                    onFocus={(e) => {
                      setSelectedLineIdx(idx);
                      setActiveCell({ row: idx, col: 2 });
                      e.target.select();
                    }}
                    onChange={(e) => updateLineField(idx, 'qty', parseFloat(e.target.value) || 0)}
                    className="dos-excel-input text-right font-bold"
                  />
                </td>
                <td className="dos-excel-cell">
                  <input
                    type="number"
                    step="0.01"
                    min="0"
                    data-excel-row={idx}
                    data-excel-col={3}
                    value={l.costUsd}
                    onFocus={(e) => {
                      setSelectedLineIdx(idx);
                      setActiveCell({ row: idx, col: 3 });
                      e.target.select();
                    }}
                    onChange={(e) => updateLineField(idx, 'costUsd', parseFloat(e.target.value) || 0)}
                    className="dos-excel-input text-right"
                  />
                </td>
                <td className="dos-excel-cell">
                  <input
                    type="number"
                    step="0.01"
                    min="0"
                    data-excel-row={idx}
                    data-excel-col={4}
                    value={l.listPriceUsd ?? 0}
                    onFocus={(e) => {
                      setSelectedLineIdx(idx);
                      setActiveCell({ row: idx, col: 4 });
                      e.target.select();
                    }}
                    onChange={(e) => updateLineField(idx, 'listPriceUsd', parseFloat(e.target.value) || 0)}
                    className="dos-excel-input text-right"
                  />
                </td>
                <td className="dos-excel-cell">
                  <input
                    type="number"
                    step="0.01"
                    min="0"
                    data-excel-row={idx}
                    data-excel-col={5}
                    value={l.wholesalePriceUsd ?? 0}
                    onFocus={(e) => {
                      setSelectedLineIdx(idx);
                      setActiveCell({ row: idx, col: 5 });
                      e.target.select();
                    }}
                    onChange={(e) =>
                      updateLineField(idx, 'wholesalePriceUsd', parseFloat(e.target.value) || 0)
                    }
                    className="dos-excel-input text-right"
                  />
                </td>
                <td className="dos-excel-cell">
                  <input
                    type="number"
                    step="0.01"
                    min="0"
                    data-excel-row={idx}
                    data-excel-col={6}
                    value={l.retailPriceUsd ?? 0}
                    onFocus={(e) => {
                      setSelectedLineIdx(idx);
                      setActiveCell({ row: idx, col: 6 });
                      e.target.select();
                    }}
                    onChange={(e) =>
                      updateLineField(idx, 'retailPriceUsd', parseFloat(e.target.value) || 0)
                    }
                    className="dos-excel-input text-right"
                  />
                </td>
                <td className="px-2 py-1 text-right font-bold text-[#55FF55]">
                  {formatMoney(l.subtotalUsd)}
                </td>
                <td className="px-1 py-0.5 text-center">
                  <button
                    type="button"
                    data-skip-enter
                    onClick={() => setLines((prev) => prev.filter((_, i) => i !== idx))}
                    className="bg-[#AA0000] px-2 py-0.5 font-bold text-white"
                  >
                    X
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
          {lines.length > 0 && (
            <tfoot className="sticky bottom-0 bg-[#000066] font-bold text-[#FFFF55]">
              <tr>
                <td className="dos-excel-row-num">Σ</td>
                <td className="px-2 py-1" colSpan={2}>
                  TOTALES DE LA HOJA ({lines.length} RENGLONES)
                </td>
                <td className="px-2 py-1 text-right text-[#55FFFF]">{totalUnits}</td>
                <td className="px-2 py-1" colSpan={4} />
                <td className="px-2 py-1 text-right text-[#55FF55]">
                  {config.primaryCurrencySymbol}{formatMoney(totalUsd)}
                </td>
                <td />
              </tr>
            </tfoot>
          )}
        </table>
      </div>

      {/* Bottom Total & Save */}
      <div className="dos-box flex flex-wrap items-center justify-between gap-2 p-2">
        <div className="flex flex-wrap items-center gap-3">
          <span>
            <span className="text-[#FFFF55]">TOTAL COMPRA: </span>
            <strong className="text-base text-[#55FF55]">
              {config.primaryCurrencySymbol}{formatMoney(totalUsd)}
            </strong>
          </span>
          {f.dualCurrency && (
            <span className="text-[#55FFFF]">
              ({config.secondaryCurrencySymbol} {formatMoney(totalBs)})
            </span>
          )}
          <span className="text-[#AAAAAA]">
            [FLECHAS] Mover celda · [ENTER] Bajar fila · [F2] Buscar · [F7] Borradores
          </span>
        </div>
        <button
          type="submit"
          disabled={saving}
          className="border border-[#55FF55] bg-[#00AA00] px-4 py-1.5 font-bold text-black disabled:opacity-60"
        >
          {saving
            ? 'GUARDANDO EN SUPABASE...'
            : editingDraft
              ? condition === 'Contado'
                ? '[F5] GUARDAR, PAGAR Y SUMAR STOCK'
                : '[F5] GUARDAR CAMBIOS EN BORRADOR'
              : '[F5] GUARDAR COMPRA EN CAPIBIKER'}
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
            } else if (
              (e.key === 'e' || e.key === 'E') &&
              selectedRemote &&
              (!selectedRemote.paid || selectedRemote.status === 'borrador')
            ) {
              e.preventDefault();
              loadDraftForEdit(selectedRemote);
            } else if (e.key === 'Enter' && selectedRemote) {
              e.preventDefault();
              void handlePayRemotePurchase(selectedRemote);
            }
          }}
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4 outline-none"
        >
          <div className="dos-box flex max-h-[85vh] w-full max-w-6xl flex-col p-3 text-xs">
            <div className="mb-2 flex items-center justify-between border-b border-[#00AAAA] pb-1">
              <span className="font-bold text-[#FFFF55]">
                [F7] FACTURAS DE COMPRA EN SUPABASE (EDITAR BORRADOR / PAGAR Y SUMAR STOCK)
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
                <table className="dos-excel-table text-xs">
                  <thead className="sticky top-0">
                    <tr>
                      <th className="dos-excel-row-num py-1">#</th>
                      <th className="px-2 py-1 text-left">FECHA</th>
                      <th className="px-2 py-1 text-left">PROVEEDOR</th>
                      <th className="px-2 py-1 text-left">FACTURA</th>
                      <th className="px-2 py-1 text-right">MONTO</th>
                      <th className="px-2 py-1 text-center">ESTADO</th>
                      <th className="px-2 py-1 text-center">ACCIONES</th>
                    </tr>
                  </thead>
                  <tbody>
                    {purchases.length === 0 && (
                      <tr>
                        <td colSpan={7} className="py-8 text-center text-[#AAAAAA]">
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
                          onDoubleClick={() => {
                            if (isDraft) loadDraftForEdit(pur);
                          }}
                          className={`cursor-pointer ${selected ? 'dos-selected-row' : ''}`}
                        >
                          <td className="dos-excel-row-num">{idx + 1}</td>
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
                          <td className="px-2 py-1 text-center whitespace-nowrap">
                            {isDraft ? (
                              <div className="inline-flex items-center gap-1">
                                <button
                                  type="button"
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    loadDraftForEdit(pur);
                                  }}
                                  className="bg-[#00AAAA] px-2 py-0.5 font-bold text-black"
                                >
                                  EDITAR
                                </button>
                                <button
                                  type="button"
                                  disabled={processingRemote}
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    void handlePayRemotePurchase(pur);
                                  }}
                                  className="bg-[#00AA00] px-2 py-0.5 font-bold text-black disabled:opacity-60"
                                >
                                  PAGAR
                                </button>
                              </div>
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
                    <table className="dos-excel-table text-[11px]">
                      <thead>
                        <tr>
                          <th className="dos-excel-row-num py-1">#</th>
                          <th className="px-1.5 py-1 text-left">COD</th>
                          <th className="px-1.5 py-1 text-left">ARTICULO</th>
                          <th className="px-1.5 py-1 text-right">UND</th>
                          <th className="px-1.5 py-1 text-right">COSTO</th>
                        </tr>
                      </thead>
                      <tbody>
                        {selectedRemote.lines.map((ln, i) => (
                          <tr key={`${ln.code}-${i}`}>
                            <td className="dos-excel-row-num">{i + 1}</td>
                            <td className="px-1.5 py-0.5 font-bold text-[#FFFF55]">{ln.code}</td>
                            <td className="px-1.5 py-0.5">{ln.description}</td>
                            <td className="px-1.5 py-0.5 text-right">{ln.qty}</td>
                            <td className="px-1.5 py-0.5 text-right">${formatMoney(ln.costUsd)}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  )}
                </div>
              </div>
            </div>

            <div className="mt-2 flex flex-wrap items-center justify-between gap-2 text-[#55FFFF]">
              <span>
                [ARRIBA/ABAJO] Elegir | [E] Editar borrador | [ENTER] Pagar y sumar stock | [ESC] Cerrar
              </span>
              {selectedRemote && (!selectedRemote.paid || selectedRemote.status === 'borrador') && (
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => loadDraftForEdit(selectedRemote)}
                    className="border border-[#55FFFF] bg-[#00AAAA] px-3 py-1 font-bold text-black"
                  >
                    [E] EDITAR BORRADOR
                  </button>
                  <button
                    type="button"
                    disabled={processingRemote}
                    onClick={() => void handlePayRemotePurchase(selectedRemote)}
                    className="border border-[#55FF55] bg-[#00AA00] px-3 py-1 font-bold text-black disabled:opacity-60"
                  >
                    {processingRemote ? 'PROCESANDO...' : 'PAGAR Y SUMAR STOCK [ENTER]'}
                  </button>
                </div>
              )}
            </div>
          </div>
        </div>
      )}
    </form>
  );
};

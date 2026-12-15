import React, { useEffect, useRef, useState } from 'react';
import {
  AccountReceivable,
  AppDatabase,
  CashRegister,
  Invoice,
  InvoiceLine,
  PaymentCondition,
  PaymentMethod,
  PrintJob,
  Product,
  ThirdParty,
  UserAccount,
  WebOrder,
} from '../types';
import { addDaysIso, formatMoney, nowTimeStr, todayIso, uid } from '../utils/format';
import { handleFormEnterNavigation, scrollSelectedIntoView } from '../utils/keyboard';
import {
  createSaleInSupabase,
  updateWebOrderStatusInSupabase,
} from '../services/capibikerSync';

interface PosModuleProps {
  db: AppDatabase;
  currentUser: UserAccount;
  onUpdateDb: (updater: (prev: AppDatabase) => AppDatabase) => void;
  onSyncCapiBiker: () => Promise<void>;
  onPrint: (job: PrintJob) => void;
  onOpenProductSearch: (cb: (p: Product) => void) => void;
  onOpenClientSearch: (cb: (c: ThirdParty) => void) => void;
  registerF2Handler: (fn: (() => void) | null) => void;
  registerF3Handler: (fn: (() => void) | null) => void;
  registerF5Handler: (fn: (() => void) | null) => void;
  registerF6Handler?: (fn: (() => void) | null) => void;
  registerEscHandler: (fn: (() => boolean) | null) => void;
}

const CASH_METHODS: PaymentMethod[] = [
  'Efectivo USD',
  'Efectivo Bs',
  'Pago Movil',
  'Punto de Venta',
  'Transferencia',
  'Zelle',
];

type PriceTier = 'detal' | 'mayor' | 'lista';

function getTierPrice(product: Product, tier: PriceTier): number {
  if (tier === 'mayor' && product.wholesalePriceUsd && product.wholesalePriceUsd > 0) {
    return product.wholesalePriceUsd;
  }
  if (tier === 'lista' && product.listPriceUsd && product.listPriceUsd > 0) {
    return product.listPriceUsd;
  }
  return product.priceUsd;
}

export const PosModule: React.FC<PosModuleProps> = ({
  db,
  currentUser,
  onUpdateDb,
  onSyncCapiBiker,
  onPrint,
  onOpenProductSearch,
  onOpenClientSearch,
  registerF2Handler,
  registerF3Handler,
  registerF5Handler,
  registerF6Handler,
  registerEscHandler,
}) => {
  const { config, products, thirdParties, registers, invoiceTemplates } = db;
  const webOrders = db.webOrders ?? [];
  const f = config.features;

  const activeRegister: CashRegister =
    registers.find((r) => r.id === config.activeRegisterId) ?? registers[0];

  const [lines, setLines] = useState<InvoiceLine[]>([]);
  const [selectedLineIdx, setSelectedLineIdx] = useState(0);
  const [selectedClient, setSelectedClient] = useState<ThirdParty>(
    () => thirdParties.find((t) => t.type === 'Cliente') ?? {
      id: 'c-0',
      type: 'Cliente',
      rif: 'V-00000000-0',
      name: 'CONSUMIDOR FINAL / MOSTRADOR',
      phone: '',
      address: '',
      creditLimitUsd: 0,
    }
  );
  const [codeInput, setCodeInput] = useState('');
  const [qtyInput, setQtyInput] = useState('1');
  const [discInput, setDiscInput] = useState('0');
  const [priceTier, setPriceTier] = useState<PriceTier>('detal');
  const [condition, setCondition] = useState<PaymentCondition>('Contado');
  const [paymentMethod, setPaymentMethod] = useState<PaymentMethod>('Efectivo USD');
  const [statusMsg, setStatusMsg] = useState<{ text: string; type: 'ok' | 'err' } | null>(null);
  const [submittingSale, setSubmittingSale] = useState(false);
  const [activeWebOrderId, setActiveWebOrderId] = useState<string | null>(null);

  const [showTemplateModal, setShowTemplateModal] = useState(false);
  const [selectedTplId, setSelectedTplId] = useState(invoiceTemplates[0]?.id ?? 'tpl-80mm');
  const [showArqueoModal, setShowArqueoModal] = useState(false);
  const [showWebOrdersModal, setShowWebOrdersModal] = useState(false);
  const [webOrderCursor, setWebOrderCursor] = useState(0);
  const [openUsdInput, setOpenUsdInput] = useState('100');
  const [openBsInput, setOpenBsInput] = useState('0');

  const codeRef = useRef<HTMLInputElement>(null);
  const qtyRef = useRef<HTMLInputElement>(null);
  const tplModalRef = useRef<HTMLDivElement>(null);
  const webOrdersModalRef = useRef<HTMLDivElement>(null);
  const webOrdersScrollRef = useRef<HTMLDivElement>(null);
  const tableScrollRef = useRef<HTMLDivElement>(null);

  const pendingWebOrdersCount = webOrders.filter(
    (o) => o.status.toLowerCase() === 'pendiente'
  ).length;

  useEffect(() => {
    codeRef.current?.focus();
  }, []);

  useEffect(() => {
    if (showTemplateModal) {
      tplModalRef.current?.focus();
    } else if (showWebOrdersModal) {
      webOrdersModalRef.current?.focus();
    } else if (!showArqueoModal) {
      codeRef.current?.focus();
    }
  }, [showTemplateModal, showArqueoModal, showWebOrdersModal]);

  useEffect(() => {
    setSelectedLineIdx((i) => Math.min(i, Math.max(lines.length - 1, 0)));
  }, [lines.length]);

  useEffect(() => {
    scrollSelectedIntoView(tableScrollRef.current);
  }, [selectedLineIdx, lines.length]);

  useEffect(() => {
    if (showWebOrdersModal) {
      scrollSelectedIntoView(webOrdersScrollRef.current);
    }
  }, [webOrderCursor, showWebOrdersModal]);

  // Calculate totals
  const exemptUsd = lines
    .filter((l) => l.taxExempt || !f.taxIva)
    .reduce((s, l) => s + l.subtotalUsd, 0);
  const taxableGrossUsd = lines
    .filter((l) => !l.taxExempt && f.taxIva)
    .reduce((s, l) => s + l.subtotalUsd, 0);

  const ivaFactor = f.taxIva ? config.ivaRate / 100 : 0;
  const taxableBaseUsd = ivaFactor > 0 ? taxableGrossUsd / (1 + ivaFactor) : taxableGrossUsd;
  const ivaUsd = taxableGrossUsd - taxableBaseUsd;
  const totalUsd = exemptUsd + taxableGrossUsd;
  const totalBs = totalUsd * config.exchangeRate;

  const addProductToCart = (product: Product, customQty?: number) => {
    const qtyRaw = customQty ?? parseFloat(qtyInput);
    const qty = f.decimalQuantities ? Math.max(0.001, qtyRaw || 1) : Math.max(1, Math.round(qtyRaw || 1));
    const disc = f.posDiscounts ? Math.min(100, Math.max(0, parseFloat(discInput) || 0)) : 0;
    const unitPrice = getTierPrice(product, priceTier);

    if (product.stock < qty) {
      setStatusMsg({
        text: `STOCK INSUFICIENTE PARA ${product.description}. DISPONIBLE: ${product.stock}`,
        type: 'err',
      });
      return;
    }

    setLines((prev) => {
      const existingIdx = prev.findIndex(
        (l) => l.productId === product.id && l.discountPct === disc && l.unitPriceUsd === unitPrice
      );
      if (existingIdx >= 0) {
        const updated = [...prev];
        const nextQty = Number((updated[existingIdx].qty + qty).toFixed(3));
        if (nextQty > product.stock) {
          setStatusMsg({ text: `STOCK MAXIMO ALCANZADO (${product.stock})`, type: 'err' });
          return prev;
        }
        updated[existingIdx] = {
          ...updated[existingIdx],
          qty: nextQty,
          subtotalUsd: Number((nextQty * unitPrice * (1 - disc / 100)).toFixed(2)),
        };
        return updated;
      }
      return [
        ...prev,
        {
          productId: product.id,
          code: product.code,
          reference: product.reference,
          description: product.description,
          unit: product.unit,
          qty,
          unitPriceUsd: unitPrice,
          discountPct: disc,
          taxExempt: product.taxExempt,
          subtotalUsd: Number((qty * unitPrice * (1 - disc / 100)).toFixed(2)),
        },
      ];
    });

    setCodeInput('');
    setQtyInput('1');
    setDiscInput('0');
    setStatusMsg({ text: `AGREGADO: ${product.description}`, type: 'ok' });
    codeRef.current?.focus();
  };

  const loadWebOrderIntoPos = (order: WebOrder) => {
    const matchedClient = thirdParties.find(
      (t) => t.type === 'Cliente' && t.rif.toLowerCase() === order.doc.trim().toLowerCase()
    );
    setSelectedClient(
      matchedClient ?? {
        id: `wo-c-${order.id}`,
        type: 'Cliente',
        rif: order.doc || 'V-00000000-0',
        name: order.customerName || 'CLIENTE CATALOGO WEB',
        phone: order.phone || '',
        address: '',
        creditLimitUsd: 0,
      }
    );

    const newLines: InvoiceLine[] = order.items.map((it) => {
      const matchedProd = products.find(
        (p) =>
          (it.productId && p.remoteId === it.productId) ||
          (it.code && p.code.toLowerCase() === it.code.toLowerCase())
      );
      const code = matchedProd?.code || it.code || String(it.productId || '');
      const unitPrice = it.priceUsd || matchedProd?.priceUsd || 0;
      const qty = Math.max(1, it.qty || 1);
      return {
        productId: matchedProd?.id || `wo-p-${it.id}`,
        code,
        reference: matchedProd?.reference || '',
        description: matchedProd?.description || it.name || code,
        unit: matchedProd?.unit || 'UND',
        qty,
        unitPriceUsd: unitPrice,
        discountPct: 0,
        taxExempt: matchedProd?.taxExempt ?? false,
        subtotalUsd: Number((qty * unitPrice).toFixed(2)),
      };
    });

    setLines(newLines);
    setActiveWebOrderId(order.id);
    setShowWebOrdersModal(false);
    setStatusMsg({
      text: `PEDIDO WEB DE ${order.customerName} CARGADO EN CAJA (${newLines.length} ITEMS).`,
      type: 'ok',
    });
  };

  const handleCodeSubmit = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key !== 'Enter') return;
    e.preventDefault();
    const q = codeInput.trim().toLowerCase();
    if (!q) {
      onOpenProductSearch((p) => addProductToCart(p));
      return;
    }
    const found = products.find(
      (p) =>
        p.code.toLowerCase() === q ||
        p.reference.toLowerCase() === q ||
        p.description.toLowerCase().includes(q)
    );
    if (found) {
      addProductToCart(found);
    } else {
      setStatusMsg({ text: `CODIGO O ARTICULO "${codeInput}" NO ENCONTRADO. USE [F2].`, type: 'err' });
    }
  };

  const removeLine = (idx: number) => {
    setLines((prev) => prev.filter((_, i) => i !== idx));
  };

  const triggerProcessModal = () => {
    if (f.multiCashRegister && !activeRegister.isOpen) {
      setStatusMsg({
        text: `LA ${activeRegister.name} ESTA CERRADA. REALICE APERTURA DE CAJA PRIMERO.`,
        type: 'err',
      });
      setShowArqueoModal(true);
      return;
    }
    if (lines.length === 0) {
      setStatusMsg({ text: 'AGREGUE AL MENOS UN PRODUCTO PARA FACTURAR.', type: 'err' });
      return;
    }
    setShowTemplateModal(true);
  };

  useEffect(() => {
    registerF2Handler(() => () => onOpenProductSearch((p) => addProductToCart(p)));
    registerF3Handler(() => () => onOpenClientSearch((c) => setSelectedClient(c)));
    registerF5Handler(() => triggerProcessModal);
    registerF6Handler?.(() => () => {
      setWebOrderCursor(0);
      setShowWebOrdersModal(true);
    });
    registerEscHandler(() => {
      if (showTemplateModal) {
        setShowTemplateModal(false);
        return true;
      }
      if (showArqueoModal) {
        setShowArqueoModal(false);
        return true;
      }
      if (showWebOrdersModal) {
        setShowWebOrdersModal(false);
        return true;
      }
      return false;
    });
    return () => {
      registerF2Handler(null);
      registerF3Handler(null);
      registerF5Handler(null);
      registerF6Handler?.(null);
      registerEscHandler(null);
    };
  });

  const handlePosKeyDown = (e: React.KeyboardEvent) => {
    if (showTemplateModal || showArqueoModal || showWebOrdersModal) return;

    if (e.key === 'F7' && f.multiCashRegister) {
      e.preventDefault();
      setShowArqueoModal(true);
      return;
    }
    if (e.key === 'F8') {
      e.preventDefault();
      if (f.creditSales) {
        setCondition((c) => (c === 'Contado' ? 'Credito' : 'Contado'));
      }
      return;
    }
    if (e.key === 'F9') {
      e.preventDefault();
      setCondition('Contado');
      setPaymentMethod((m) => {
        const idx = CASH_METHODS.indexOf(m);
        return CASH_METHODS[(idx + 1) % CASH_METHODS.length];
      });
      return;
    }

    const activeTag = (document.activeElement as HTMLElement | null)?.tagName.toLowerCase();
    const inInput = activeTag === 'input' || activeTag === 'select';

    if (e.key === 'ArrowDown' && lines.length > 0 && (!inInput || document.activeElement === codeRef.current)) {
      e.preventDefault();
      setSelectedLineIdx((i) => Math.min(i + 1, lines.length - 1));
    } else if (e.key === 'ArrowUp' && lines.length > 0 && (!inInput || document.activeElement === codeRef.current)) {
      e.preventDefault();
      setSelectedLineIdx((i) => Math.max(i - 1, 0));
    } else if (e.key === 'Delete' && lines.length > 0 && document.activeElement !== codeRef.current) {
      e.preventDefault();
      removeLine(selectedLineIdx);
    } else if (!inInput && (e.key === '+' || e.key === '-') && lines[selectedLineIdx]) {
      e.preventDefault();
      const delta = e.key === '+' ? 1 : -1;
      const line = lines[selectedLineIdx];
      const prod = products.find((p) => p.id === line.productId);
      const nextQty = Number((line.qty + delta).toFixed(3));
      if (nextQty <= 0) {
        removeLine(selectedLineIdx);
      } else if (!prod || nextQty <= prod.stock) {
        setLines((prev) =>
          prev.map((l, i) =>
            i === selectedLineIdx
              ? { ...l, qty: nextQty, subtotalUsd: Number((nextQty * l.unitPriceUsd * (1 - l.discountPct / 100)).toFixed(2)) }
              : l
          )
        );
      }
    }
  };

  const finalizeSale = async () => {
    if (submittingSale) return;
    setSubmittingSale(true);

    const dateStr = todayIso();
    const timeStr = nowTimeStr();
    const finalCondition: PaymentCondition = f.creditSales ? condition : 'Contado';
    const finalMethod: PaymentMethod = finalCondition === 'Credito' ? 'Credito' : paymentMethod;

    let invNum = String(config.nextInvoiceNumber).padStart(8, '0');
    try {
      const sbRes = await createSaleInSupabase({
        clientRif: selectedClient.rif,
        clientName: selectedClient.name,
        clientPhone: selectedClient.phone,
        clientAddress: selectedClient.address,
        paymentMethod: finalMethod,
        subtotalUsd: totalUsd,
        discountUsd: 0,
        items: lines.map((l) => {
          const prod = products.find((p) => p.id === l.productId || p.code === l.code);
          return {
            code: l.code,
            description: l.description,
            qty: l.qty,
            unitPriceUsd: l.unitPriceUsd * (1 - l.discountPct / 100),
            listPriceUsd: prod?.listPriceUsd,
            wholesalePriceUsd: prod?.wholesalePriceUsd,
          };
        }),
      });
      if (sbRes.factura) {
        invNum = sbRes.factura;
      }

      if (activeWebOrderId) {
        try {
          await updateWebOrderStatusInSupabase(activeWebOrderId, 'completado');
        } catch {
          // Do not block receipt printing if order status update fails
        }
      }
    } catch (err) {
      setSubmittingSale(false);
      setShowTemplateModal(false);
      setStatusMsg({
        text: err instanceof Error ? `ERROR SUPABASE AL FACTURAR: ${err.message}` : 'ERROR REGISTRANDO VENTA EN SUPABASE',
        type: 'err',
      });
      return;
    }

    const newInvoice: Invoice = {
      id: uid('inv'),
      number: invNum,
      date: dateStr,
      time: timeStr,
      registerId: activeRegister.id,
      registerName: activeRegister.name,
      cashierName: currentUser.fullName,
      clientId: selectedClient.id,
      clientRif: selectedClient.rif,
      clientName: selectedClient.name,
      condition: finalCondition,
      paymentMethod: finalMethod,
      exchangeRate: config.exchangeRate,
      ivaRate: f.taxIva ? config.ivaRate : 0,
      exemptUsd: Number(exemptUsd.toFixed(2)),
      taxableBaseUsd: Number(taxableBaseUsd.toFixed(2)),
      ivaUsd: Number(ivaUsd.toFixed(2)),
      totalUsd: Number(totalUsd.toFixed(2)),
      totalBs: Number(totalBs.toFixed(2)),
      lines: [...lines],
      templateId: selectedTplId,
    };

    onUpdateDb((prev) => {
      const updatedProducts = prev.products.map((p) => {
        const soldQty = lines
          .filter((l) => l.productId === p.id || l.code === p.code)
          .reduce((s, l) => s + l.qty, 0);
        if (soldQty <= 0) return p;
        return { ...p, stock: Number(Math.max(0, p.stock - soldQty).toFixed(3)) };
      });

      const updatedRegisters = prev.registers.map((r) => {
        if (r.id !== activeRegister.id) return r;
        if (finalCondition === 'Credito') return r;
        const addUsd = finalMethod === 'Efectivo USD' ? newInvoice.totalUsd : 0;
        const addBs = finalMethod === 'Efectivo Bs' ? newInvoice.totalBs : 0;
        return {
          ...r,
          currentUsd: Number((r.currentUsd + addUsd).toFixed(2)),
          currentBs: Number((r.currentBs + addBs).toFixed(2)),
          movements: [
            ...r.movements,
            {
              id: uid('mov'),
              timestamp: `${dateStr} ${timeStr.slice(0, 5)}`,
              type: 'Venta' as const,
              description: `DOC #${invNum} (${finalMethod})`,
              amountUsd: finalMethod === 'Efectivo Bs' ? 0 : newInvoice.totalUsd,
              amountBs: finalMethod === 'Efectivo Bs' ? newInvoice.totalBs : 0,
            },
          ],
        };
      });

      const newCxc: AccountReceivable[] =
        finalCondition === 'Credito'
          ? [
              ...prev.cxc,
              {
                id: uid('cxc'),
                invoiceId: newInvoice.id,
                invoiceNumber: invNum,
                clientId: selectedClient.id,
                clientRif: selectedClient.rif,
                clientName: selectedClient.name,
                issueDate: dateStr,
                dueDate: addDaysIso(dateStr, 15),
                totalUsd: newInvoice.totalUsd,
                paidUsd: 0,
                balanceUsd: newInvoice.totalUsd,
                status: 'Pendiente',
                payments: [],
              },
            ]
          : prev.cxc;

      return {
        ...prev,
        config: {
          ...prev.config,
          nextInvoiceNumber: prev.config.nextInvoiceNumber + 1,
        },
        products: updatedProducts,
        invoices: [newInvoice, ...prev.invoices],
        registers: updatedRegisters,
        cxc: newCxc,
      };
    });

    setSubmittingSale(false);
    setShowTemplateModal(false);
    setLines([]);
    setActiveWebOrderId(null);
    setCondition('Contado');
    setPaymentMethod('Efectivo USD');
    setStatusMsg({ text: `DOCUMENTO #${invNum} FACTURADO Y DESCONTADO EN CAPIBIKER.`, type: 'ok' });

    onPrint({ type: 'invoice', invoice: newInvoice });
    void onSyncCapiBiker();
    setTimeout(() => codeRef.current?.focus(), 100);
  };

  const handleOpenCloseRegister = () => {
    const oUsd = parseFloat(openUsdInput) || 0;
    const oBs = parseFloat(openBsInput) || 0;
    const ts = `${todayIso()} ${nowTimeStr().slice(0, 5)}`;

    onUpdateDb((prev) => ({
      ...prev,
      registers: prev.registers.map((r) => {
        if (r.id !== activeRegister.id) return r;
        if (!r.isOpen) {
          return {
            ...r,
            isOpen: true,
            openedAt: ts,
            openedBy: currentUser.fullName,
            openingUsd: oUsd,
            openingBs: oBs,
            currentUsd: oUsd,
            currentBs: oBs,
            movements: [
              ...r.movements,
              {
                id: uid('mov'),
                timestamp: ts,
                type: 'Apertura',
                description: `APERTURA TURNO POR ${currentUser.fullName}`,
                amountUsd: oUsd,
                amountBs: oBs,
              },
            ],
          };
        }
        return {
          ...r,
          isOpen: false,
          movements: [
            ...r.movements,
            {
              id: uid('mov'),
              timestamp: ts,
              type: 'Cierre',
              description: `CIERRE/ARQUEO POR ${currentUser.fullName}`,
              amountUsd: r.currentUsd,
              amountBs: r.currentBs,
            },
          ],
        };
      }),
    }));
    setShowArqueoModal(false);
  };

  return (
    <div onKeyDown={handlePosKeyDown} className="flex h-full flex-col gap-2 overflow-hidden p-2">
      {/* Header strip */}
      <div className="dos-box-inner flex flex-wrap items-center justify-between gap-2 px-3 py-1.5 text-xs">
        <div className="flex flex-wrap items-center gap-4">
          <span className="font-bold text-[#FFFF55]">FACTURACION RAPIDA (POS)</span>
          <span>
            DOC NRO: <strong className="text-[#55FFFF]">{String(config.nextInvoiceNumber).padStart(8, '0')}</strong>
          </span>
          {f.multiCashRegister && (
            <div className="flex items-center gap-2">
              <span>CAJA:</span>
              <select
                value={activeRegister.id}
                onChange={(e) =>
                  onUpdateDb((prev) => ({
                    ...prev,
                    config: { ...prev.config, activeRegisterId: e.target.value },
                  }))
                }
                className="px-1 py-0.5 text-xs"
              >
                {registers.map((r) => (
                  <option key={r.id} value={r.id}>
                    {r.name} ({r.isOpen ? 'ABIERTA' : 'CERRADA'})
                  </option>
                ))}
              </select>
              <button
                type="button"
                onClick={() => setShowArqueoModal(true)}
                className="border border-[#55FFFF] bg-[#0000AA] px-2 py-0.5 text-xs text-[#55FFFF] hover:bg-[#00AAAA] hover:text-black"
              >
                [F7] ARQUEO / TURNO
              </button>
            </div>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => {
              setWebOrderCursor(0);
              setShowWebOrdersModal(true);
            }}
            className={`border px-2 py-0.5 font-bold ${
              pendingWebOrdersCount > 0
                ? 'border-[#FFFF55] bg-[#AA5500] text-white'
                : 'border-[#55FFFF] bg-[#0000AA] text-[#55FFFF]'
            }`}
          >
            [F6] PEDIDOS WEB ({pendingWebOrdersCount})
          </button>
          <span>CLIENTE:</span>
          <span className="font-bold text-[#FFFF55]">
            {selectedClient.rif} - {selectedClient.name}
          </span>
          {f.clientsDirectory && (
            <button
              type="button"
              onClick={() => onOpenClientSearch((c) => setSelectedClient(c))}
              className="border border-[#55FFFF] bg-[#00AAAA] px-2 py-0.5 font-bold text-black"
            >
              [F3] CAMBIAR
            </button>
          )}
        </div>
      </div>

      {/* Product input bar */}
      <div
        data-dos-form
        onKeyDown={handleFormEnterNavigation}
        className="dos-box flex flex-wrap items-end gap-2 p-2 text-xs"
      >
        <div className="flex-1 min-w-[200px]">
          <label className="mb-0.5 block font-bold text-[#55FFFF]">CODIGO / DESCRIPCION ([ENTER] AGREGAR | [F2] BUSCAR)</label>
          <input
            ref={codeRef}
            type="text"
            data-skip-arrow-nav={lines.length > 0 ? 'true' : undefined}
            value={codeInput}
            onChange={(e) => setCodeInput(e.target.value)}
            onKeyDown={handleCodeSubmit}
            placeholder="Escanee codigo o escriba..."
            className="w-full px-2 py-1 text-sm"
          />
        </div>

        <div className="w-24">
          <label className="mb-0.5 block font-bold text-[#55FFFF]">CANTIDAD</label>
          <input
            ref={qtyRef}
            type="number"
            step={f.decimalQuantities ? '0.01' : '1'}
            min={f.decimalQuantities ? '0.01' : '1'}
            value={qtyInput}
            onChange={(e) => setQtyInput(e.target.value)}
            className="w-full px-2 py-1 text-right text-sm"
          />
        </div>

        {f.posDiscounts && (
          <div className="w-20">
            <label className="mb-0.5 block font-bold text-[#55FFFF]">DESC %</label>
            <input
              type="number"
              min="0"
              max="100"
              value={discInput}
              onChange={(e) => setDiscInput(e.target.value)}
              className="w-full px-2 py-1 text-right text-sm"
            />
          </div>
        )}

        <div className="w-28">
          <label className="mb-0.5 block font-bold text-[#55FFFF]">TARIFA</label>
          <select
            value={priceTier}
            onChange={(e) => setPriceTier(e.target.value as PriceTier)}
            className="w-full px-1 py-1 text-sm"
          >
            <option value="detal">DETAL</option>
            <option value="mayor">MAYOR</option>
            <option value="lista">LISTA</option>
          </select>
        </div>

        <button
          type="button"
          onClick={() => onOpenProductSearch((p) => addProductToCart(p))}
          className="border border-[#55FFFF] bg-[#00AAAA] px-3 py-1.5 font-bold text-black"
        >
          [F2] BUSCAR ARTICULO
        </button>
      </div>

      {statusMsg && (
        <div
          className={`border px-2 py-1 text-xs font-bold ${
            statusMsg.type === 'err'
              ? 'border-[#FF5555] bg-[#660000] text-[#FFFF55]'
              : 'border-[#55FF55] bg-[#004400] text-[#55FF55]'
          }`}
        >
          {statusMsg.text}
        </div>
      )}

      {/* Items table */}
      <div ref={tableScrollRef} className="dos-box-inner flex-1 overflow-auto">
        <table className="w-full border-collapse text-xs">
          <thead className="sticky top-0 bg-[#000080] text-[#55FFFF]">
            <tr className="border-b border-[#00AAAA]">
              <th className="px-2 py-1 text-left">#</th>
              <th className="px-2 py-1 text-left">CODIGO</th>
              <th className="px-2 py-1 text-left">DESCRIPCION</th>
              <th className="px-2 py-1 text-left">UND</th>
              <th className="px-2 py-1 text-right">CANT</th>
              <th className="px-2 py-1 text-right">P.UNIT {config.primaryCurrencySymbol}</th>
              {f.dualCurrency && <th className="px-2 py-1 text-right">P.UNIT {config.secondaryCurrencySymbol}</th>}
              {f.posDiscounts && <th className="px-2 py-1 text-right">DESC%</th>}
              {f.taxIva && <th className="px-2 py-1 text-center">IVA</th>}
              <th className="px-2 py-1 text-right">SUBTOTAL {config.primaryCurrencySymbol}</th>
              <th className="px-2 py-1 text-center">ACCION</th>
            </tr>
          </thead>
          <tbody>
            {lines.length === 0 && (
              <tr>
                <td colSpan={11} className="py-10 text-center text-[#AAAAAA]">
                  CAJA LISTA. INGRESE UN CODIGO DE PRODUCTO O PULSE [F2] PARA BUSCAR.
                </td>
              </tr>
            )}
            {lines.map((line, idx) => (
              <tr
                key={`${line.productId}-${idx}`}
                onClick={() => setSelectedLineIdx(idx)}
                className={`border-b border-[#003377] ${idx === selectedLineIdx ? 'dos-selected-row' : 'hover:bg-[#002299]'}`}
              >
                <td className="px-2 py-1">{idx + 1}</td>
                <td className="px-2 py-1 font-bold text-[#FFFF55]">{line.code}</td>
                <td className="px-2 py-1">{line.description}</td>
                <td className="px-2 py-1">{line.unit}</td>
                <td className="px-2 py-1 text-right font-bold">{line.qty}</td>
                <td className="px-2 py-1 text-right">{formatMoney(line.unitPriceUsd)}</td>
                {f.dualCurrency && (
                  <td className="px-2 py-1 text-right">{formatMoney(line.unitPriceUsd * config.exchangeRate)}</td>
                )}
                {f.posDiscounts && <td className="px-2 py-1 text-right">{line.discountPct}%</td>}
                {f.taxIva && (
                  <td className="px-2 py-1 text-center">{line.taxExempt ? 'EX' : `${config.ivaRate}%`}</td>
                )}
                <td className="px-2 py-1 text-right font-bold text-[#55FF55]">{formatMoney(line.subtotalUsd)}</td>
                <td className="px-2 py-1 text-center">
                  <button
                    type="button"
                    onClick={() => removeLine(idx)}
                    className="bg-[#AA0000] px-2 py-0.5 text-[11px] font-bold text-white"
                  >
                    QUITAR
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {/* Bottom Payment & Totals Panel */}
      <div className="grid grid-cols-1 gap-2 lg:grid-cols-12">
        <div className="dos-box flex flex-wrap items-center gap-3 p-2 text-xs lg:col-span-7">
          <div>
            <label className="mb-0.5 block font-bold text-[#55FFFF]">[F8] CONDICION</label>
            <select
              value={condition}
              onChange={(e) => setCondition(e.target.value as PaymentCondition)}
              className="px-2 py-1 text-xs"
            >
              <option value="Contado">CONTADO</option>
              {f.creditSales && <option value="Credito">CREDITO (CxC)</option>}
            </select>
          </div>

          {condition === 'Contado' && (
            <div>
              <label className="mb-0.5 block font-bold text-[#55FFFF]">[F9] FORMA DE PAGO</label>
              <select
                value={paymentMethod}
                onChange={(e) => setPaymentMethod(e.target.value as PaymentMethod)}
                className="px-2 py-1 text-xs"
              >
                {CASH_METHODS.map((m) => (
                  <option key={m} value={m}>
                    {m.toUpperCase()}
                  </option>
                ))}
              </select>
            </div>
          )}

          <div className="ml-auto flex items-center gap-2">
            <button
              type="button"
              onClick={() => setLines([])}
              className="border border-[#FF5555] bg-[#660000] px-3 py-2 font-bold text-white"
            >
              LIMPIAR FACTURA
            </button>
            <button
              type="button"
              onClick={triggerProcessModal}
              className="border border-[#55FF55] bg-[#00AA00] px-4 py-2 font-bold text-black"
            >
              [F5] PROCESAR E IMPRIMIR
            </button>
          </div>
        </div>

        <div className="dos-box-inner flex flex-col justify-between p-2 text-xs lg:col-span-5">
          {f.taxIva && (
            <div className="flex justify-between text-[#AAAAAA]">
              <span>EXENTO: {config.primaryCurrencySymbol}{formatMoney(exemptUsd)}</span>
              <span>BASE: {config.primaryCurrencySymbol}{formatMoney(taxableBaseUsd)}</span>
              <span>IVA ({config.ivaRate}%): {config.primaryCurrencySymbol}{formatMoney(ivaUsd)}</span>
            </div>
          )}
          <div className="mt-1 flex items-baseline justify-between border-t border-[#00AAAA] pt-1">
            <span className="text-sm font-bold text-[#FFFF55]">TOTAL A PAGAR:</span>
            <div className="text-right">
              <div className="text-lg font-bold text-[#55FF55]">
                {config.primaryCurrencySymbol} {formatMoney(totalUsd)}
              </div>
              {f.dualCurrency && (
                <div className="text-sm font-bold text-[#55FFFF]">
                  {config.secondaryCurrencySymbol} {formatMoney(totalBs)}
                </div>
              )}
            </div>
          </div>
        </div>
      </div>

      {/* Print Template Selector Modal */}
      {showTemplateModal && (
        <div
          ref={tplModalRef}
          tabIndex={0}
          onKeyDown={(e) => {
            if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
              e.preventDefault();
              const idx = invoiceTemplates.findIndex((t) => t.id === selectedTplId);
              const nextIdx =
                e.key === 'ArrowDown'
                  ? (idx + 1) % invoiceTemplates.length
                  : (idx - 1 + invoiceTemplates.length) % invoiceTemplates.length;
              setSelectedTplId(invoiceTemplates[nextIdx].id);
            } else if (e.key === 'Enter') {
              e.preventDefault();
              finalizeSale();
            }
          }}
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4 outline-none"
        >
          <div className="dos-box w-full max-w-md p-3 text-xs">
            <div className="mb-2 border-b border-[#00AAAA] pb-1 font-bold text-[#FFFF55]">
              [F5] SELECCIONAR FORMATO DE IMPRESION ([ARRIBA/ABAJO])
            </div>
            <div className="mb-3 space-y-1">
              {invoiceTemplates.map((tpl) => (
                <label
                  key={tpl.id}
                  className={`flex cursor-pointer items-center justify-between border px-2 py-1.5 ${
                    selectedTplId === tpl.id
                      ? 'border-[#FFFF55] bg-[#00AAAA] font-bold text-black'
                      : 'border-[#004488] bg-[#000080] text-white'
                  }`}
                >
                  <span>{tpl.name} ({tpl.widthMm}mm)</span>
                  <input
                    type="radio"
                    name="tpl"
                    checked={selectedTplId === tpl.id}
                    onChange={() => setSelectedTplId(tpl.id)}
                  />
                </label>
              ))}
            </div>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setShowTemplateModal(false)}
                className="border border-[#AAAAAA] bg-[#000080] px-3 py-1 text-white"
              >
                CANCELAR [ESC]
              </button>
              <button
                type="button"
                disabled={submittingSale}
                onClick={finalizeSale}
                className="border border-[#55FF55] bg-[#00AA00] px-4 py-1 font-bold text-black disabled:opacity-60"
              >
                {submittingSale ? 'PROCESANDO EN SUPABASE...' : 'CONFIRMAR E IMPRIMIR [ENTER]'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Arqueo / Shift Modal */}
      {showArqueoModal && (
        <div
          tabIndex={0}
          autoFocus={activeRegister.isOpen}
          onKeyDown={(e) => {
            if (e.key === 'Enter' && (e.target as HTMLElement)?.tagName !== 'INPUT') {
              e.preventDefault();
              handleOpenCloseRegister();
            }
          }}
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4 outline-none"
        >
          <div className="dos-box w-full max-w-2xl p-3 text-xs">
            <div className="mb-2 flex items-center justify-between border-b border-[#00AAAA] pb-1">
              <span className="font-bold text-[#FFFF55]">CONTROL Y ARQUEO DE {activeRegister.name}</span>
              <button
                type="button"
                onClick={() => setShowArqueoModal(false)}
                className="bg-[#AA0000] px-2 py-0.5 text-white"
              >
                [ESC]
              </button>
            </div>

            <div className="mb-2 grid grid-cols-2 gap-2">
              <div className="dos-box-inner p-2">
                <div className="text-[#55FFFF]">ESTADO ACTUAL: <strong className={activeRegister.isOpen ? 'text-[#55FF55]' : 'text-[#FF5555]'}>{activeRegister.isOpen ? 'ABIERTA' : 'CERRADA'}</strong></div>
                <div>APERTURA: {config.primaryCurrencySymbol}{formatMoney(activeRegister.openingUsd)}</div>
                <div className="font-bold text-[#FFFF55]">SALDO ACTUAL {config.primaryCurrencySymbol}: {formatMoney(activeRegister.currentUsd)}</div>
              </div>
              {f.dualCurrency && (
                <div className="dos-box-inner p-2">
                  <div className="text-[#55FFFF]">EFECTIVO {config.secondaryCurrencySymbol}</div>
                  <div>APERTURA: {config.secondaryCurrencySymbol} {formatMoney(activeRegister.openingBs)}</div>
                  <div className="font-bold text-[#55FF55]">SALDO ACTUAL {config.secondaryCurrencySymbol}: {formatMoney(activeRegister.currentBs)}</div>
                </div>
              )}
            </div>

            {!activeRegister.isOpen && (
              <div
                data-dos-form
                onKeyDown={handleFormEnterNavigation}
                className="mb-2 grid grid-cols-2 gap-2 dos-box-inner p-2"
              >
                <div>
                  <label className="block text-[#FFFF55]">FONDO APERTURA ({config.primaryCurrencySymbol}):</label>
                  <input
                    autoFocus
                    type="number"
                    value={openUsdInput}
                    onChange={(e) => setOpenUsdInput(e.target.value)}
                    className="mt-1 w-full px-2 py-1"
                  />
                </div>
                {f.dualCurrency && (
                  <div>
                    <label className="block text-[#FFFF55]">FONDO APERTURA ({config.secondaryCurrencySymbol}):</label>
                    <input
                      type="number"
                      value={openBsInput}
                      onChange={(e) => setOpenBsInput(e.target.value)}
                      className="mt-1 w-full px-2 py-1"
                    />
                  </div>
                )}
              </div>
            )}

            <div className="dos-box-inner mb-3 max-h-48 overflow-auto">
              <table className="w-full border-collapse text-xs">
                <thead className="bg-[#000080] text-[#55FFFF]">
                  <tr>
                    <th className="px-2 py-1 text-left">HORA</th>
                    <th className="px-2 py-1 text-left">TIPO</th>
                    <th className="px-2 py-1 text-left">DETALLE</th>
                    <th className="px-2 py-1 text-right">{config.primaryCurrencySymbol}</th>
                    {f.dualCurrency && <th className="px-2 py-1 text-right">{config.secondaryCurrencySymbol}</th>}
                  </tr>
                </thead>
                <tbody>
                  {activeRegister.movements.slice().reverse().map((m) => (
                    <tr key={m.id} className="border-t border-[#003377]">
                      <td className="px-2 py-1">{m.timestamp}</td>
                      <td className="px-2 py-1">{m.type}</td>
                      <td className="px-2 py-1">{m.description}</td>
                      <td className="px-2 py-1 text-right">{formatMoney(m.amountUsd)}</td>
                      {f.dualCurrency && <td className="px-2 py-1 text-right">{formatMoney(m.amountBs)}</td>}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={handleOpenCloseRegister}
                className={`px-4 py-1 font-bold text-black ${
                  activeRegister.isOpen ? 'bg-[#FF5555] text-white' : 'bg-[#55FF55]'
                }`}
              >
                {activeRegister.isOpen ? 'CERRAR CAJA Y GENERAR ARQUEO' : 'ABRIR CAJA CON FONDO'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Web Orders Modal (CapiBiker Catalog) */}
      {showWebOrdersModal && (
        <div
          ref={webOrdersModalRef}
          tabIndex={0}
          onKeyDown={(e) => {
            if (e.key === 'ArrowDown') {
              e.preventDefault();
              setWebOrderCursor((c) => Math.min(c + 1, Math.max(webOrders.length - 1, 0)));
            } else if (e.key === 'ArrowUp') {
              e.preventDefault();
              setWebOrderCursor((c) => Math.max(c - 1, 0));
            } else if (e.key === 'Enter' && webOrders[webOrderCursor]) {
              e.preventDefault();
              loadWebOrderIntoPos(webOrders[webOrderCursor]);
            }
          }}
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4 outline-none"
        >
          <div className="dos-box flex max-h-[82vh] w-full max-w-4xl flex-col p-3 text-xs">
            <div className="mb-2 flex items-center justify-between border-b border-[#00AAAA] pb-1">
              <span className="font-bold text-[#FFFF55]">
                [F6] PEDIDOS DEL CATALOGO WEB ({config.catalogUrl || 'capi-biker-1-0.pages.dev'})
              </span>
              <button
                type="button"
                onClick={() => setShowWebOrdersModal(false)}
                className="bg-[#AA0000] px-2 py-0.5 font-bold text-white"
              >
                [ESC] CERRAR
              </button>
            </div>

            <div ref={webOrdersScrollRef} className="dos-box-inner flex-1 overflow-auto">
              <table className="w-full border-collapse">
                <thead className="sticky top-0 bg-[#000080] text-[#55FFFF]">
                  <tr className="border-b border-[#00AAAA]">
                    <th className="px-2 py-1 text-left">FECHA</th>
                    <th className="px-2 py-1 text-left">CEDULA/RIF</th>
                    <th className="px-2 py-1 text-left">CLIENTE</th>
                    <th className="px-2 py-1 text-left">TELEFONO</th>
                    <th className="px-2 py-1 text-right">ITEMS</th>
                    <th className="px-2 py-1 text-right">TOTAL USD</th>
                    <th className="px-2 py-1 text-center">ESTADO</th>
                    <th className="px-2 py-1 text-center">ACCION</th>
                  </tr>
                </thead>
                <tbody>
                  {webOrders.length === 0 && (
                    <tr>
                      <td colSpan={8} className="py-8 text-center text-[#AAAAAA]">
                        NO HAY PEDIDOS WEB REGISTRADOS TODAVIA EN SUPABASE.
                      </td>
                    </tr>
                  )}
                  {webOrders.map((ord, idx) => {
                    const selected = idx === webOrderCursor;
                    return (
                      <tr
                        key={ord.id}
                        onClick={() => setWebOrderCursor(idx)}
                        onDoubleClick={() => loadWebOrderIntoPos(ord)}
                        className={`cursor-pointer border-b border-[#003377] ${
                          selected ? 'dos-selected-row' : 'hover:bg-[#002299]'
                        }`}
                      >
                        <td className="px-2 py-1">{ord.createdAt ? ord.createdAt.slice(0, 10) : '-'}</td>
                        <td className="px-2 py-1 font-bold">{ord.doc}</td>
                        <td className="px-2 py-1">{ord.customerName}</td>
                        <td className="px-2 py-1">{ord.phone}</td>
                        <td className="px-2 py-1 text-right">{ord.items.length}</td>
                        <td className="px-2 py-1 text-right font-bold text-[#55FF55]">
                          {formatMoney(ord.totalUsd)}
                        </td>
                        <td className="px-2 py-1 text-center">
                          <span
                            className={`px-1.5 py-0.5 font-bold ${
                              ord.status.toLowerCase() === 'pendiente'
                                ? 'bg-[#AA5500] text-white'
                                : 'bg-[#004400] text-[#55FF55]'
                            }`}
                          >
                            {ord.status.toUpperCase()}
                          </span>
                        </td>
                        <td className="px-2 py-1 text-center">
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              loadWebOrderIntoPos(ord);
                            }}
                            className="bg-[#00AAAA] px-2 py-0.5 font-bold text-black"
                          >
                            CARGAR [ENTER]
                          </button>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>

            <div className="mt-2 flex items-center justify-between text-[#55FFFF]">
              <span>[ARRIBA/ABAJO] Elegir pedido | [ENTER] Cargar en Caja POS | [ESC] Cerrar</span>
              {webOrders[webOrderCursor] && (
                <button
                  type="button"
                  onClick={() => loadWebOrderIntoPos(webOrders[webOrderCursor])}
                  className="border border-[#55FF55] bg-[#00AA00] px-3 py-1 font-bold text-black"
                >
                  CARGAR PEDIDO A CAJA [ENTER]
                </button>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AccountsModule } from './components/AccountsModule';
import { BooksModule } from './components/BooksModule';
import { ConfigModule } from './components/ConfigModule';
import { DirectoryModule } from './components/DirectoryModule';
import { ExpensesModule } from './components/ExpensesModule';
import { FeaturesModule } from './components/FeaturesModule';
import {
  HelpModal,
  ProductSearchModal,
  RateModal,
  ThirdPartySelectModal,
} from './components/GlobalModals';
import { InventoryModule } from './components/InventoryModule';
import { LabelsModule } from './components/LabelsModule';
import { LoginScreen } from './components/LoginScreen';
import { PosModule } from './components/PosModule';
import { PrintArea } from './components/PrintArea';
import { PurchasesModule } from './components/PurchasesModule';
import { UsersModule } from './components/UsersModule';
import { BUSINESS_PROFILES } from './data/presets';
import { fetchAllFromCapiBiker } from './services/capibikerSync';
import { dataRepository } from './services/storage';
import {
  AppDatabase,
  LabelQueueItem,
  ModuleId,
  PrintJob,
  Product,
  RoleType,
  ThirdParty,
  UserAccount,
} from './types';
import { formatMoney, todayIso } from './utils/format';
import { scrollSelectedIntoView } from './utils/keyboard';

interface MenuOption {
  id: ModuleId;
  keyHint: string;
  label: string;
  description: string;
  roles: RoleType[];
  visible: (db: AppDatabase) => boolean;
}

const MENU_OPTIONS: MenuOption[] = [
  {
    id: 'pos',
    keyHint: '1',
    label: '1. FACTURACION (POS)',
    description: 'Caja, pedidos web [F6] y tickets',
    roles: ['Administrador', 'Cajero/Vendedor'],
    visible: () => true,
  },
  {
    id: 'inventory',
    keyHint: '2',
    label: '2. INVENTARIO Y FOTOS',
    description: 'Productos, precios, stock y R2',
    roles: ['Administrador', 'Cajero/Vendedor', 'Almacenista'],
    visible: () => true,
  },
  {
    id: 'purchases',
    keyHint: '3',
    label: '3. COMPRAS',
    description: 'Facturas de proveedor y stock',
    roles: ['Administrador', 'Almacenista'],
    visible: (db) => db.config.features.purchases,
  },
  {
    id: 'cxc_cxp',
    keyHint: '4',
    label: '4. CUENTAS (CxC / CxP)',
    description: 'Cobros, deudas y abonos',
    roles: ['Administrador'],
    visible: (db) => db.config.features.cxc || db.config.features.cxp,
  },
  {
    id: 'expenses',
    keyHint: '5',
    label: '5. GASTOS',
    description: 'Egresos operativos',
    roles: ['Administrador'],
    visible: (db) => db.config.features.expenses,
  },
  {
    id: 'books',
    keyHint: '6',
    label: '6. LIBROS CONTABLES',
    description: 'Ventas, compras y balance',
    roles: ['Administrador'],
    visible: (db) => db.config.features.accountingBooks,
  },
  {
    id: 'labels',
    keyHint: '7',
    label: '7. ETIQUETAS',
    description: 'Codigos de barra y precios',
    roles: ['Administrador', 'Almacenista'],
    visible: (db) => db.config.features.labelPrinting,
  },
  {
    id: 'directory',
    keyHint: '8',
    label: '8. CLIENTES Y PROVEEDORES',
    description: 'Directorio sincronizado',
    roles: ['Administrador', 'Cajero/Vendedor'],
    visible: (db) => db.config.features.clientsDirectory,
  },
  {
    id: 'users',
    keyHint: '9',
    label: '9. USUARIOS',
    description: 'Operadores y claves PIN',
    roles: ['Administrador'],
    visible: (db) => db.config.features.userRoles,
  },
  {
    id: 'features',
    keyHint: 'F10',
    label: '0. MODULOS [F10]',
    description: 'Activar o desactivar funciones',
    roles: ['Administrador'],
    visible: () => true,
  },
  {
    id: 'config',
    keyHint: 'C',
    label: 'C. CONFIGURACION',
    description: 'Empresa, tasa Bs/USD y tickets',
    roles: ['Administrador'],
    visible: () => true,
  },
];

export default function App() {
  const [db, setDb] = useState<AppDatabase>(() => dataRepository.loadDatabaseSync());
  const [currentUser, setCurrentUser] = useState<UserAccount | null>(() => {
    const initial = dataRepository.loadDatabaseSync();
    if (!initial.config.features.userRoles) {
      return initial.users.find((u) => u.role === 'Administrador') ?? initial.users[0];
    }
    return null;
  });

  const [activeModule, setActiveModule] = useState<ModuleId>('menu');
  const [menuCursor, setMenuCursor] = useState(0);
  const [now, setNow] = useState(() => new Date());

  // Global overlays
  const [showHelp, setShowHelp] = useState(false);
  const [showRateModal, setShowRateModal] = useState(false);
  const [productSearchCb, setProductSearchCb] = useState<((p: Product) => void) | null>(null);
  const [thirdPartyModal, setThirdPartyModal] = useState<{
    type: 'Cliente' | 'Proveedor';
    cb: (p: ThirdParty) => void;
  } | null>(null);

  const [labelInitialQueue, setLabelInitialQueue] = useState<LabelQueueItem[]>([]);
  const [printJob, setPrintJob] = useState<PrintJob | null>(null);

  const f2HandlerRef = useRef<(() => void) | null>(null);
  const f3HandlerRef = useRef<(() => void) | null>(null);
  const f5HandlerRef = useRef<(() => void) | null>(null);
  const f6HandlerRef = useRef<(() => void) | null>(null);
  const escHandlerRef = useRef<(() => boolean) | null>(null);
  const menuContainerRef = useRef<HTMLDivElement>(null);
  const menuListRef = useRef<HTMLDivElement>(null);
  const [syncing, setSyncing] = useState(false);
  const [syncError, setSyncError] = useState<string | null>(null);

  const updateDb = useCallback((updater: (prev: AppDatabase) => AppDatabase) => {
    setDb((prev) => {
      const next = updater(prev);
      dataRepository.saveDatabaseSync(next);
      return next;
    });
  }, []);

  const syncCapiBiker = useCallback(async () => {
    setSyncing(true);
    setSyncError(null);
    try {
      const snapshot = await fetchAllFromCapiBiker(db);
      updateDb((prev) => {
        const localSuppliers = [...prev.thirdParties.filter((t) => t.type === 'Proveedor')];
        for (const pur of snapshot.purchases) {
          const supName = (pur.supplierName || '').trim().toUpperCase();
          if (!supName || supName === 'PROVEEDOR') continue;
          const exists = localSuppliers.some(
            (s) =>
              s.name.trim().toUpperCase() === supName ||
              s.name.trim().toUpperCase().startsWith(`${supName} `)
          );
          if (!exists) {
            localSuppliers.push({
              id: `sb-sup-${supName.toLowerCase().replace(/[^a-z0-9]+/g, '-')}`,
              type: 'Proveedor',
              rif: supName,
              name: supName,
              phone: '',
              address: '',
              creditLimitUsd: 0,
            });
          }
        }
        const defaultWalkin =
          prev.thirdParties.find((t) => t.id === 'c-0') ?? {
            id: 'c-0',
            type: 'Cliente' as const,
            rif: 'V-00000000-0',
            name: 'CONSUMIDOR FINAL / MOSTRADOR',
            phone: '',
            address: '',
            creditLimitUsd: 0,
          };
        const mergedClients = [
          defaultWalkin,
          ...snapshot.clients.filter((c) => c.rif !== defaultWalkin.rif),
        ];

        const remoteInvNums = new Set(snapshot.invoices.map((i) => i.number));
        const localOnlyInvoices = prev.invoices.filter(
          (i) => !i.id.startsWith('sb-v-') && !remoteInvNums.has(i.number)
        );

        const remotePurIds = new Set(snapshot.purchases.map((p) => p.id));
        const localOnlyPurchases = prev.purchases.filter(
          (p) => !p.id.startsWith('sb-pur-') && !remotePurIds.has(p.id)
        );

        const nextCompany =
          prev.config.companyName === 'COMERCIAL DATAPRO, C.A.' ||
          prev.config.companyName === 'REPUESTOS Y PARTES UNIVERSALES, C.A.'
            ? 'CAPIBIKER 1.0'
            : prev.config.companyName;

        return {
          ...prev,
          config: {
            ...prev.config,
            companyName: nextCompany,
            catalogUrl: prev.config.catalogUrl || 'https://capi-biker-1-0.pages.dev/',
            r2PublicUrl: prev.config.r2PublicUrl || 'https://pub-5f6f58dadb034907ab52f2fda882d049.r2.dev',
          },
          products: snapshot.products,
          thirdParties: [...mergedClients, ...localSuppliers],
          invoices: [...snapshot.invoices, ...localOnlyInvoices],
          purchases: [...snapshot.purchases, ...localOnlyPurchases],
          webOrders: snapshot.webOrders,
        };
      });
    } catch (err) {
      setSyncError(err instanceof Error ? err.message : 'Error al sincronizar con CapiBiker');
    } finally {
      setSyncing(false);
    }
  }, [db, updateDb]);

  useEffect(() => {
    void syncCapiBiker();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Clock tick
  useEffect(() => {
    const timer = setInterval(() => setNow(new Date()), 1000);
    return () => clearInterval(timer);
  }, []);

  // Auto-login if userRoles feature is turned off
  useEffect(() => {
    if (!db.config.features.userRoles && !currentUser) {
      const admin = db.users.find((u) => u.role === 'Administrador') ?? db.users[0];
      setCurrentUser(admin);
    }
  }, [db.config.features.userRoles, db.users, currentUser]);

  const visibleMenu = useMemo(() => {
    if (!currentUser) return [];
    return MENU_OPTIONS.filter(
      (opt) => opt.roles.includes(currentUser.role) && opt.visible(db)
    );
  }, [currentUser, db]);

  useEffect(() => {
    setMenuCursor((c) => Math.min(c, Math.max(visibleMenu.length - 1, 0)));
  }, [visibleMenu.length]);

  useEffect(() => {
    if (activeModule === 'menu' && !showHelp && !showRateModal && !productSearchCb && !thirdPartyModal) {
      menuContainerRef.current?.focus();
    }
  }, [activeModule, showHelp, showRateModal, productSearchCb, thirdPartyModal]);

  useEffect(() => {
    if (activeModule === 'menu') {
      scrollSelectedIntoView(menuListRef.current);
    }
  }, [activeModule, menuCursor]);

  const triggerPrint = useCallback((job: PrintJob) => {
    setPrintJob(job);
    setTimeout(() => {
      window.print();
    }, 60);
  }, []);

  const handlePrintSingleLabel = useCallback(
    (product: Product) => {
      if (!db.config.features.labelPrinting) return;
      setLabelInitialQueue([{ productId: product.id, copies: 1 }]);
      setActiveModule('labels');
    },
    [db.config.features.labelPrinting]
  );

  // Global Function Keys Handler (F1-F10, ESC)
  useEffect(() => {
    const onGlobalKeyDown = (e: KeyboardEvent) => {
      const functionKeys = ['F1', 'F2', 'F3', 'F4', 'F5', 'F6', 'F7', 'F8', 'F9', 'F10'];
      if (functionKeys.includes(e.key)) {
        e.preventDefault();
        if (['F1', 'F2', 'F3', 'F4', 'F5', 'F6', 'F10'].includes(e.key)) {
          e.stopPropagation();
        }
      }

      if (!currentUser) return;

      if (e.key === 'Escape') {
        if (showHelp) {
          setShowHelp(false);
          return;
        }
        if (showRateModal) {
          setShowRateModal(false);
          return;
        }
        if (productSearchCb) {
          setProductSearchCb(null);
          return;
        }
        if (thirdPartyModal) {
          setThirdPartyModal(null);
          return;
        }
        if (escHandlerRef.current && escHandlerRef.current()) {
          return;
        }
        if (activeModule !== 'menu') {
          setActiveModule('menu');
        }
        return;
      }

      if (e.key === 'F1') {
        setShowHelp((v) => !v);
        return;
      }

      if (e.key === 'F2') {
        if (f2HandlerRef.current) {
          f2HandlerRef.current();
        } else {
          setProductSearchCb(() => () => {
            setProductSearchCb(null);
            if (activeModule === 'menu') {
              setActiveModule('inventory');
            }
          });
        }
        return;
      }

      if (e.key === 'F3') {
        if (f3HandlerRef.current) {
          f3HandlerRef.current();
        } else if (db.config.features.clientsDirectory && currentUser.role !== 'Almacenista') {
          setActiveModule('directory');
        }
        return;
      }

      if (e.key === 'F4') {
        if (db.config.features.dualCurrency && currentUser.role === 'Administrador') {
          setShowRateModal(true);
        }
        return;
      }

      if (e.key === 'F5') {
        if (f5HandlerRef.current) {
          f5HandlerRef.current();
        }
        return;
      }

      if (e.key === 'F6') {
        if (f6HandlerRef.current) {
          f6HandlerRef.current();
        } else if (db.config.features.labelPrinting && currentUser.role !== 'Cajero/Vendedor') {
          setActiveModule('labels');
        }
        return;
      }

      if (e.key === 'F10') {
        if (currentUser.role === 'Administrador') {
          setActiveModule('features');
        }
        return;
      }

      // Main menu keyboard navigation
      if (
        activeModule === 'menu' &&
        !showHelp &&
        !showRateModal &&
        !productSearchCb &&
        !thirdPartyModal
      ) {
        if (e.key === 'ArrowDown') {
          e.preventDefault();
          e.stopPropagation();
          setMenuCursor((c) => (c + 1) % Math.max(visibleMenu.length, 1));
          menuContainerRef.current?.focus();
        } else if (e.key === 'ArrowUp') {
          e.preventDefault();
          e.stopPropagation();
          setMenuCursor((c) => (c - 1 + visibleMenu.length) % Math.max(visibleMenu.length, 1));
          menuContainerRef.current?.focus();
        } else if (e.key === 'Enter' || e.key === 'ArrowRight') {
          e.preventDefault();
          e.stopPropagation();
          const chosen = visibleMenu[menuCursor];
          if (chosen) setActiveModule(chosen.id);
        } else if (e.key.toUpperCase() === 'U' && db.config.features.userRoles) {
          e.preventDefault();
          setCurrentUser(null);
        } else if (e.key.toUpperCase() === 'S') {
          e.preventDefault();
          void syncCapiBiker();
        } else {
          const upper = e.key.toUpperCase();
          const matched = visibleMenu.find(
            (m) => m.keyHint === upper || (upper === '0' && m.id === 'features')
          );
          if (matched) {
            e.preventDefault();
            e.stopPropagation();
            setActiveModule(matched.id);
          }
        }
      }
    };

    window.addEventListener('keydown', onGlobalKeyDown, true);
    return () => window.removeEventListener('keydown', onGlobalKeyDown, true);
  }, [
    activeModule,
    currentUser,
    db.config.features.clientsDirectory,
    db.config.features.dualCurrency,
    db.config.features.labelPrinting,
    menuCursor,
    productSearchCb,
    showHelp,
    showRateModal,
    thirdPartyModal,
    visibleMenu,
  ]);

  if (!currentUser) {
    return (
      <LoginScreen
        config={db.config}
        users={db.users}
        onLogin={(u) => {
          setCurrentUser(u);
          setActiveModule('menu');
        }}
      />
    );
  }

  const { config, registers } = db;
  const f = config.features;
  const activeRegister = registers.find((r) => r.id === config.activeRegisterId) ?? registers[0];

  const todaySalesTotal = db.invoices
    .filter((i) => i.date === todayIso())
    .reduce((s, i) => s + i.totalUsd, 0);
  const lowStockCount = db.products.filter((p) => p.stock <= p.minStock).length;

  return (
    <>
      <div id="dos-shell" className="no-print flex h-screen w-screen flex-col overflow-hidden bg-[#0000AA] text-white select-none">
        {/* TOP FIXED STATUS BAR */}
        <header className="flex flex-wrap items-center justify-between gap-2 border-b-2 border-[#00AAAA] bg-[#000080] px-3 py-1 text-xs">
          <div className="flex flex-wrap items-center gap-3">
            <span className="font-bold text-[#FFFF55]">DATAPRO 3.0</span>
            <span className="text-[#00AAAA]">|</span>
            <span className="font-bold text-white">{config.companyName}</span>
            {f.multiCashRegister && (
              <>
                <span className="text-[#00AAAA]">|</span>
                <span className="font-bold text-[#55FFFF]">{activeRegister.name}</span>
              </>
            )}
            <span className="text-[#00AAAA]">|</span>
            <span>
              USR: <strong className="text-[#55FF55]">{currentUser.fullName}</strong> ({currentUser.role})
            </span>
          </div>

          <div className="flex flex-wrap items-center gap-3">
            {f.dualCurrency && (
              <button
                type="button"
                onClick={() => currentUser.role === 'Administrador' && setShowRateModal(true)}
                className="border border-[#00AAAA] bg-[#0000AA] px-2 py-0.5 font-bold text-[#FFFF55] hover:bg-[#00AAAA] hover:text-black"
                title="Cambiar tasa [F4]"
              >
                TASA: {formatMoney(config.exchangeRate)} {config.secondaryCurrencySymbol}/{config.primaryCurrencySymbol}
              </button>
            )}
            <span className="text-[#55FFFF]">
              {now.toLocaleDateString('es-VE')} {now.toLocaleTimeString('es-VE', { hour12: false })}
            </span>
          </div>
        </header>

        {/* MAIN VIEWPORT */}
        <main className="flex-1 overflow-hidden">
          {activeModule === 'menu' && (
            <div className="flex h-full flex-col justify-between gap-3 overflow-auto p-3">
              <div className="grid flex-1 grid-cols-1 gap-3 lg:grid-cols-12">
                {/* Left: Main Navigable DOS Menu */}
                <div
                  ref={menuContainerRef}
                  tabIndex={0}
                  className="dos-box flex flex-col p-3 outline-none lg:col-span-8"
                >
                  <div className="mb-2 flex items-center justify-between border-b border-[#00AAAA] pb-1">
                    <span className="font-bold text-[#FFFF55]">
                      ╔══ MENU PRINCIPAL DEL SISTEMA ══╗
                    </span>
                    <span className="text-xs text-[#55FFFF]">
                      PERFIL: {BUSINESS_PROFILES[config.businessProfile].label.toUpperCase()}
                    </span>
                  </div>

                  <div ref={menuListRef} className="flex-1 space-y-1 overflow-auto">
                    {visibleMenu.map((opt, idx) => {
                      const selected = idx === menuCursor;
                      return (
                        <button
                          key={opt.id}
                          type="button"
                          tabIndex={-1}
                          onMouseEnter={() => setMenuCursor(idx)}
                          onClick={() => setActiveModule(opt.id)}
                          className={`flex w-full items-center justify-between border px-3 py-1.5 text-left text-xs ${
                            selected
                              ? 'dos-selected-row border-[#FFFF55]'
                              : 'border-[#003388] bg-[#000099] text-white hover:bg-[#002299]'
                          }`}
                        >
                          <span className="font-bold">{opt.label}</span>
                          <span className={selected ? 'text-black' : 'text-[#55FFFF]'}>
                            {opt.description}
                          </span>
                        </button>
                      );
                    })}
                  </div>

                  <div className="mt-2 border-t border-[#00AAAA] pt-1 text-xs text-[#55FFFF]">
                    [ARRIBA/ABAJO] MOVER | [ENTER / DERECHA] ABRIR | [1-9, 0, C] ACCESO DIRECTO | [U] CAMBIAR USUARIO
                  </div>
                </div>

                {/* Right: Clean CAPIBIKER Status Panel */}
                <div className="flex flex-col gap-2 lg:col-span-4">
                  <div className="dos-box p-3 text-xs space-y-2">
                    <div className="border-b border-[#00AAAA] pb-1 font-bold text-[#FFFF55]">
                      RESUMEN CAPIBIKER 1.0
                    </div>
                    <div className="flex justify-between">
                      <span>VENTAS DE HOY:</span>
                      <strong className="text-[#55FF55]">
                        {config.primaryCurrencySymbol}{formatMoney(todaySalesTotal)}
                      </strong>
                    </div>
                    <div className="flex justify-between">
                      <span>PRODUCTOS:</span>
                      <strong className="text-[#55FFFF]">{db.products.length}</strong>
                    </div>
                    <div className="flex justify-between">
                      <span>PEDIDOS WEB PENDIENTES:</span>
                      <strong className={(db.webOrders ?? []).filter((o) => o.status.toLowerCase() === 'pendiente').length > 0 ? 'text-[#FFFF55]' : 'text-[#55FF55]'}>
                        {(db.webOrders ?? []).filter((o) => o.status.toLowerCase() === 'pendiente').length}
                      </strong>
                    </div>
                    {f.lowStockAlerts && (
                      <div className="flex justify-between">
                        <span>STOCK MINIMO:</span>
                        <strong className={lowStockCount > 0 ? 'text-[#FF5555]' : 'text-[#55FF55]'}>
                          {lowStockCount}
                        </strong>
                      </div>
                    )}
                    {f.cxc && (
                      <div className="flex justify-between">
                        <span>POR COBRAR:</span>
                        <strong className="text-[#FFFF55]">
                          {config.primaryCurrencySymbol}
                          {formatMoney(db.cxc.reduce((s, c) => s + c.balanceUsd, 0))}
                        </strong>
                      </div>
                    )}
                    {f.cxp && (
                      <div className="flex justify-between">
                        <span>POR PAGAR:</span>
                        <strong className="text-[#FF5555]">
                          {config.primaryCurrencySymbol}
                          {formatMoney(db.cxp.reduce((s, c) => s + c.balanceUsd, 0))}
                        </strong>
                      </div>
                    )}
                  </div>

                  <div className="dos-box-inner flex flex-1 flex-col justify-between p-3 text-xs">
                    <div className="space-y-2">
                      <div className="border-b border-[#00AAAA] pb-1 font-bold text-[#55FFFF]">
                        ACCIONES RAPIDAS
                      </div>
                      <button
                        type="button"
                        onClick={() => void syncCapiBiker()}
                        disabled={syncing}
                        className="w-full border border-[#55FF55] bg-[#004400] py-1.5 font-bold text-[#55FF55] disabled:opacity-50"
                      >
                        {syncing ? 'SINCRONIZANDO...' : '[S] SINCRONIZAR BASE DE DATOS'}
                      </button>
                      {currentUser.role === 'Administrador' && (
                        <button
                          type="button"
                          onClick={() => setActiveModule('features')}
                          className="w-full border border-[#00AAAA] bg-[#000080] py-1.5 font-bold text-[#55FFFF]"
                        >
                          [F10] MODULOS OPCIONALES
                        </button>
                      )}
                      {syncError && (
                        <div className="border border-[#FF5555] bg-[#660000] px-2 py-1 text-[11px] text-[#FFFF55]">
                          {syncError}
                        </div>
                      )}
                    </div>

                    {f.userRoles && (
                      <button
                        type="button"
                        onClick={() => setCurrentUser(null)}
                        className="mt-2 w-full border border-[#FF5555] bg-[#660000] py-1.5 font-bold text-white"
                      >
                        [U] CAMBIAR USUARIO
                      </button>
                    )}
                  </div>
                </div>
              </div>
            </div>
          )}

          {activeModule === 'pos' && (
            <PosModule
              db={db}
              currentUser={currentUser}
              onUpdateDb={updateDb}
              onSyncCapiBiker={syncCapiBiker}
              onPrint={triggerPrint}
              onOpenProductSearch={(cb) => setProductSearchCb(() => cb)}
              onOpenClientSearch={(cb) => setThirdPartyModal({ type: 'Cliente', cb })}
              registerF2Handler={(fn) => {
                f2HandlerRef.current = fn;
              }}
              registerF3Handler={(fn) => {
                f3HandlerRef.current = fn;
              }}
              registerF5Handler={(fn) => {
                f5HandlerRef.current = fn;
              }}
              registerF6Handler={(fn) => {
                f6HandlerRef.current = fn;
              }}
              registerEscHandler={(fn) => {
                escHandlerRef.current = fn;
              }}
            />
          )}

          {activeModule === 'inventory' && (
            <InventoryModule
              db={db}
              currentUser={currentUser}
              onUpdateDb={updateDb}
              onPrintSingleLabel={handlePrintSingleLabel}
              registerF5Handler={(fn) => {
                f5HandlerRef.current = fn;
              }}
              registerF6Handler={(fn) => {
                f6HandlerRef.current = fn;
              }}
              registerEscHandler={(fn) => {
                escHandlerRef.current = fn;
              }}
            />
          )}

          {activeModule === 'purchases' && (
            <PurchasesModule
              db={db}
              onUpdateDb={updateDb}
              onSyncCapiBiker={syncCapiBiker}
              onOpenProductSearch={(cb) => setProductSearchCb(() => cb)}
              onOpenSupplierSearch={(cb) => setThirdPartyModal({ type: 'Proveedor', cb })}
              registerF2Handler={(fn) => {
                f2HandlerRef.current = fn;
              }}
              registerF3Handler={(fn) => {
                f3HandlerRef.current = fn;
              }}
              registerF5Handler={(fn) => {
                f5HandlerRef.current = fn;
              }}
              registerEscHandler={(fn) => {
                escHandlerRef.current = fn;
              }}
            />
          )}

          {activeModule === 'cxc_cxp' && (
            <AccountsModule
              db={db}
              onUpdateDb={updateDb}
              registerEscHandler={(fn) => {
                escHandlerRef.current = fn;
              }}
            />
          )}

          {activeModule === 'expenses' && <ExpensesModule db={db} onUpdateDb={updateDb} />}

          {activeModule === 'books' && (
            <BooksModule
              db={db}
              onPrint={triggerPrint}
              registerF5Handler={(fn) => {
                f5HandlerRef.current = fn;
              }}
            />
          )}

          {activeModule === 'labels' && (
            <LabelsModule
              db={db}
              initialQueue={labelInitialQueue}
              onOpenProductSearch={(cb) => setProductSearchCb(() => cb)}
              onPrint={triggerPrint}
              registerF2Handler={(fn) => {
                f2HandlerRef.current = fn;
              }}
              registerF5Handler={(fn) => {
                f5HandlerRef.current = fn;
              }}
            />
          )}

          {activeModule === 'directory' && (
            <DirectoryModule
              db={db}
              onUpdateDb={updateDb}
              registerEscHandler={(fn) => {
                escHandlerRef.current = fn;
              }}
            />
          )}

          {activeModule === 'users' && (
            <UsersModule
              db={db}
              currentUser={currentUser}
              onUpdateDb={updateDb}
              onSwitchUser={() => setCurrentUser(null)}
              registerEscHandler={(fn) => {
                escHandlerRef.current = fn;
              }}
            />
          )}

          {activeModule === 'features' && <FeaturesModule db={db} onUpdateDb={updateDb} />}

          {activeModule === 'config' && (
            <ConfigModule
              db={db}
              onUpdateDb={updateDb}
              onSyncCapiBiker={syncCapiBiker}
              syncing={syncing}
              syncError={syncError}
              onOpenFeatures={() => setActiveModule('features')}
              onResetAll={async () => {
                const fresh = await dataRepository.resetDatabase();
                setDb(fresh);
                setActiveModule('menu');
              }}
            />
          )}
        </main>

        {/* BOTTOM FIXED FUNCTION KEY BAR */}
        <footer className="flex flex-wrap items-center justify-between gap-1 border-t-2 border-[#00AAAA] bg-[#000080] px-2 py-1 text-xs">
          <div className="flex flex-wrap items-center gap-2">
            <button type="button" onClick={() => setShowHelp(true)} className="px-1.5 py-0.5 hover:bg-[#00AAAA] hover:text-black">
              <span className="font-bold text-[#FFFF55]">[F1]</span> Ayuda
            </button>
            <button
              type="button"
              onClick={() => {
                if (f2HandlerRef.current) {
                  f2HandlerRef.current();
                } else {
                  setProductSearchCb(() => () => {
                    setProductSearchCb(null);
                    setActiveModule('inventory');
                  });
                }
              }}
              className="px-1.5 py-0.5 hover:bg-[#00AAAA] hover:text-black"
            >
              <span className="font-bold text-[#FFFF55]">[F2]</span> Buscar
            </button>
            {f.clientsDirectory && currentUser.role !== 'Almacenista' && (
              <button
                type="button"
                onClick={() => (f3HandlerRef.current ? f3HandlerRef.current() : setActiveModule('directory'))}
                className="px-1.5 py-0.5 hover:bg-[#00AAAA] hover:text-black"
              >
                <span className="font-bold text-[#FFFF55]">[F3]</span> Clientes/Prov.
              </button>
            )}
            {f.dualCurrency && currentUser.role === 'Administrador' && (
              <button type="button" onClick={() => setShowRateModal(true)} className="px-1.5 py-0.5 hover:bg-[#00AAAA] hover:text-black">
                <span className="font-bold text-[#FFFF55]">[F4]</span> Tasa
              </button>
            )}
            {(activeModule === 'pos' || activeModule === 'inventory' || activeModule === 'purchases' || activeModule === 'books' || activeModule === 'labels') && (
              <button type="button" onClick={() => f5HandlerRef.current?.()} className="px-1.5 py-0.5 hover:bg-[#00AAAA] hover:text-black">
                <span className="font-bold text-[#55FF55]">[F5]</span> Guardar/Procesar
              </button>
            )}
            {f.labelPrinting && currentUser.role !== 'Cajero/Vendedor' && (
              <button
                type="button"
                onClick={() => (f6HandlerRef.current ? f6HandlerRef.current() : setActiveModule('labels'))}
                className="px-1.5 py-0.5 hover:bg-[#00AAAA] hover:text-black"
              >
                <span className="font-bold text-[#FFFF55]">[F6]</span> Etiquetas
              </button>
            )}
            {currentUser.role === 'Administrador' && (
              <button type="button" onClick={() => setActiveModule('features')} className="px-1.5 py-0.5 hover:bg-[#00AAAA] hover:text-black">
                <span className="font-bold text-[#55FFFF]">[F10]</span> Funciones
              </button>
            )}
          </div>

          <button
            type="button"
            onClick={() => setActiveModule('menu')}
            className="border border-[#00AAAA] bg-[#0000AA] px-2 py-0.5 font-bold text-[#FFFF55] hover:bg-[#00AAAA] hover:text-black"
          >
            [ESC] {activeModule === 'menu' ? 'MENU' : 'VOLVER AL MENU'}
          </button>
        </footer>
      </div>

      {/* GLOBAL MODALS */}
      {showHelp && <HelpModal onClose={() => setShowHelp(false)} />}

      {showRateModal && (
        <RateModal
          config={config}
          onSave={(newRate) => {
            updateDb((prev) => ({
              ...prev,
              config: { ...prev.config, exchangeRate: newRate },
            }));
            setShowRateModal(false);
          }}
          onClose={() => setShowRateModal(false)}
        />
      )}

      {productSearchCb && (
        <ProductSearchModal
          products={db.products}
          config={config}
          showCost={currentUser.role !== 'Cajero/Vendedor'}
          onSelect={(p) => {
            const fn = productSearchCb;
            setProductSearchCb(null);
            fn(p);
          }}
          onClose={() => setProductSearchCb(null)}
        />
      )}

      {thirdPartyModal && (
        <ThirdPartySelectModal
          parties={db.thirdParties}
          filterType={thirdPartyModal.type}
          onSelect={(party) => {
            const fn = thirdPartyModal.cb;
            setThirdPartyModal(null);
            fn(party);
          }}
          onClose={() => setThirdPartyModal(null)}
        />
      )}

      {/* CLEAN WHITE/BLACK PRINT OUTPUT */}
      <PrintArea job={printJob} db={db} />
    </>
  );
}

export type RoleType = 'Administrador' | 'Cajero/Vendedor' | 'Almacenista';

export type BusinessProfileId =
  | 'general'
  | 'bodega'
  | 'supermercado'
  | 'ferreteria'
  | 'repuestos';

export type UnitType = 'UND' | 'KG' | 'LT' | 'CAJA' | 'PAQ' | 'MT';

export type PaymentCondition = 'Contado' | 'Credito';

export type PaymentMethod =
  | 'Efectivo USD'
  | 'Efectivo Bs'
  | 'Pago Movil'
  | 'Punto de Venta'
  | 'Transferencia'
  | 'Zelle'
  | 'Credito';

export type ModuleId =
  | 'menu'
  | 'pos'
  | 'inventory'
  | 'purchases'
  | 'cxc_cxp'
  | 'expenses'
  | 'books'
  | 'labels'
  | 'directory'
  | 'users'
  | 'config'
  | 'features';

export interface FeatureFlags {
  // Módulos activables
  multiCashRegister: boolean;
  purchases: boolean;
  cxc: boolean;
  cxp: boolean;
  expenses: boolean;
  accountingBooks: boolean;
  labelPrinting: boolean;
  clientsDirectory: boolean;
  userRoles: boolean;
  // Funciones operativas activables
  dualCurrency: boolean;
  taxIva: boolean;
  creditSales: boolean;
  decimalQuantities: boolean;
  posDiscounts: boolean;
  extendedProductFields: boolean;
  lowStockAlerts: boolean;
}

export interface SystemConfig {
  companyName: string;
  rif: string;
  address: string;
  phone: string;
  businessProfile: BusinessProfileId;
  primaryCurrencySymbol: string;
  secondaryCurrencySymbol: string;
  exchangeRate: number;
  ivaRate: number;
  nextInvoiceNumber: number;
  activeRegisterId: string;
  catalogUrl?: string;
  r2PublicUrl?: string;
  features: FeatureFlags;
}

export interface Product {
  id: string;
  remoteId?: number;
  code: string;
  reference: string; // marca
  model?: string;
  category: string;
  location: string;
  unit: UnitType;
  description: string;
  costUsd: number;
  listPriceUsd?: number; // lista_d
  wholesalePriceUsd?: number; // venta_m
  priceUsd: number; // venta_d
  taxExempt: boolean;
  stock: number;
  minStock: number;
  imageKey?: string; // R2 key e.g. product/CODE.webp
  active?: boolean; // visible en catalogo web CapiBiker
}

export interface ThirdParty {
  id: string;
  remoteId?: string;
  type: 'Cliente' | 'Proveedor';
  rif: string;
  name: string;
  phone: string;
  address: string;
  creditLimitUsd: number;
}

export interface InvoiceLine {
  productId: string;
  code: string;
  reference: string;
  description: string;
  unit: UnitType;
  qty: number;
  unitPriceUsd: number;
  discountPct: number;
  taxExempt: boolean;
  subtotalUsd: number;
}

export interface Invoice {
  id: string;
  number: string;
  date: string; // YYYY-MM-DD
  time: string;
  registerId: string;
  registerName: string;
  cashierName: string;
  clientId: string;
  clientRif: string;
  clientName: string;
  condition: PaymentCondition;
  paymentMethod: PaymentMethod;
  exchangeRate: number;
  ivaRate: number;
  exemptUsd: number;
  taxableBaseUsd: number;
  ivaUsd: number;
  totalUsd: number;
  totalBs: number;
  lines: InvoiceLine[];
  templateId: string;
}

export interface PurchaseLine {
  productId: string;
  code: string;
  description: string;
  qty: number;
  costUsd: number;
  listPriceUsd?: number;
  wholesalePriceUsd?: number;
  retailPriceUsd?: number;
  subtotalUsd: number;
}

export interface Purchase {
  id: string;
  remoteId?: number;
  supplierInvoice: string;
  date: string;
  supplierId: string;
  supplierRif: string;
  supplierName: string;
  condition: PaymentCondition;
  paid?: boolean;
  paymentMethod?: string;
  status?: 'borrador' | 'procesada';
  exchangeRate: number;
  ivaRate: number;
  baseUsd: number;
  ivaUsd: number;
  totalUsd: number;
  totalBs: number;
  lines: PurchaseLine[];
}

export interface WebOrderItem {
  id: string;
  productId?: number;
  code: string;
  name: string;
  priceUsd: number;
  qty: number;
}

export interface WebOrder {
  id: string;
  doc: string;
  customerName: string;
  phone: string;
  totalUsd: number;
  status: string;
  createdAt: string;
  items: WebOrderItem[];
}

export interface AccountPayment {
  id: string;
  date: string;
  amountUsd: number;
  currencyPaid: 'USD' | 'Bs';
  amountOriginal: number;
  method: PaymentMethod;
  reference: string;
  notes: string;
}

export interface AccountReceivable {
  id: string;
  invoiceId: string;
  invoiceNumber: string;
  clientId: string;
  clientRif: string;
  clientName: string;
  issueDate: string;
  dueDate: string;
  totalUsd: number;
  paidUsd: number;
  balanceUsd: number;
  status: 'Pendiente' | 'Parcial' | 'Pagada';
  payments: AccountPayment[];
}

export interface AccountPayable {
  id: string;
  purchaseId: string;
  supplierInvoice: string;
  supplierId: string;
  supplierRif: string;
  supplierName: string;
  issueDate: string;
  dueDate: string;
  totalUsd: number;
  paidUsd: number;
  balanceUsd: number;
  status: 'Pendiente' | 'Parcial' | 'Pagada';
  payments: AccountPayment[];
}

export type ExpenseCategory =
  | 'Alquiler'
  | 'Servicios'
  | 'Nomina'
  | 'Fletes'
  | 'Papeleria'
  | 'Mantenimiento'
  | 'Otros';

export interface Expense {
  id: string;
  date: string;
  category: ExpenseCategory;
  description: string;
  amountUsd: number;
  currency: 'USD' | 'Bs';
  amountOriginal: number;
  paymentMethod: PaymentMethod;
  receiptNumber: string;
  registerId: string;
}

export interface CashMovement {
  id: string;
  timestamp: string;
  type: 'Apertura' | 'Venta' | 'Abono CxC' | 'Compra' | 'Gasto' | 'Pago CxP' | 'Retiro' | 'Cierre';
  description: string;
  amountUsd: number;
  amountBs: number;
}

export interface CashRegister {
  id: string;
  name: string;
  isOpen: boolean;
  openedAt?: string;
  openedBy?: string;
  openingUsd: number;
  openingBs: number;
  currentUsd: number;
  currentBs: number;
  movements: CashMovement[];
}

export interface UserAccount {
  id: string;
  username: string;
  fullName: string;
  pin: string;
  role: RoleType;
  active: boolean;
}

export interface InvoiceTemplate {
  id: string;
  name: string;
  headerTitle: string;
  rif: string;
  address: string;
  phone: string;
  footerText: string;
  fontSizePx: number;
  widthMm: number;
  showCode: boolean;
  showReference: boolean;
  showUsd: boolean;
  showBs: boolean;
  showIva: boolean;
}

export interface LabelTemplate {
  id: string;
  name: string;
  widthMm: number;
  heightMm: number;
  fontSizePx: number;
  showCode: boolean;
  showReference: boolean;
  showDescription: boolean;
  showPriceUsd: boolean;
  showPriceBs: boolean;
  showBarcode: boolean;
}

export interface LabelQueueItem {
  productId: string;
  copies: number;
}

export interface PrintJob {
  type: 'invoice' | 'labels' | 'sales_book' | 'purchases_book' | 'financial_summary';
  invoice?: Invoice;
  labelItems?: Array<{ product: Product; copies: number }>;
  labelTemplate?: LabelTemplate;
  dateFrom?: string;
  dateTo?: string;
}

export interface AppDatabase {
  config: SystemConfig;
  products: Product[];
  thirdParties: ThirdParty[];
  invoices: Invoice[];
  purchases: Purchase[];
  cxc: AccountReceivable[];
  cxp: AccountPayable[];
  expenses: Expense[];
  registers: CashRegister[];
  users: UserAccount[];
  invoiceTemplates: InvoiceTemplate[];
  labelTemplates: LabelTemplate[];
  webOrders?: WebOrder[];
}

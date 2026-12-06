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
  features: FeatureFlags;
}

export interface Product {
  id: string;
  code: string;
  reference: string;
  category: string;
  location: string;
  unit: UnitType;
  description: string;
  costUsd: number;
  priceUsd: number;
  taxExempt: boolean;
  stock: number;
  minStock: number;
}

export interface ThirdParty {
  id: string;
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
  subtotalUsd: number;
}

export interface Purchase {
  id: string;
  supplierInvoice: string;
  date: string;
  supplierId: string;
  supplierRif: string;
  supplierName: string;
  condition: PaymentCondition;
  exchangeRate: number;
  ivaRate: number;
  baseUsd: number;
  ivaUsd: number;
  totalUsd: number;
  totalBs: number;
  lines: PurchaseLine[];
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
}

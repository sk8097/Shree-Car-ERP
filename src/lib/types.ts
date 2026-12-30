export type UserRole = 'owner' | 'manager' | 'accountant' | 'staff';
export type UserStatus = 'active' | 'pending' | 'inactive';
export type LanguageCode = 'en' | 'mr' | 'hi';

export type ModuleId =
  | 'dashboard'
  | 'sales'
  | 'billing'
  | 'quotations'
  | 'purchase'
  | 'inventory'
  | 'products'
  | 'customers'
  | 'suppliers'
  | 'accounting'
  | 'expenses'
  | 'payments'
  | 'banking'
  | 'staff'
  | 'reports'
  | 'documents'
  | 'notifications'
  | 'online_shop'
  | 'settings';

export interface UserProfile {
  uid: string;
  email: string;
  displayName: string;
  role: UserRole;
  status: UserStatus;
  department?: string;
  designation?: string;
  phone?: string;
  photoURL?: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface TaxRateConfig {
  label: string;
  rate: number;
  effectiveFrom: string;
  active: boolean;
}

export interface BusinessSettings {
  id?: string;
  key: string;
  companyName: string;
  legalName: string;
  tagline?: string;
  specialty?: string;
  contactPerson?: string;
  gstin: string;
  pan: string;
  address: string;
  city: string;
  state: string;
  stateCode: string;
  pincode: string;
  phone: string;
  email: string;
  website: string;
  bankName: string;
  accountNo: string;
  ifsc: string;
  branch: string;
  upiId: string;
  terms: string;
  invoicePrefix: string;
  quotationPrefix: string;
  purchasePrefix: string;
  poPrefix: string;
  receiptPrefix: string;
  challanPrefix: string;
  nextInvoiceSeq: number;
  nextQuotationSeq: number;
  nextPurchaseSeq: number;
  nextPoSeq: number;
  nextReceiptSeq: number;
  nextChallanSeq: number;
  financialYear: string;
  defaultLanguage: LanguageCode;
  taxRates: TaxRateConfig[];
  setupCompleted?: boolean;
  updatedAt?: unknown;
}

export interface Warehouse {
  id: string;
  name: string;
  code: string;
  address?: string;
  managerName?: string;
  status: 'active' | 'inactive';
  createdBy: string;
  createdAt?: unknown;
}

export interface Product {
  id: string;
  name: string;
  sku: string;
  barcode?: string;
  itemType: 'product' | 'service';
  category?: string;
  brand?: string;
  modelNumber?: string;
  description?: string;
  hsnCode?: string;
  gstRate: number;
  purchasePrice?: number;
  sellingPrice: number;
  mrp?: number;
  unit?: string;
  stockQty: number;
  minStock?: number;
  maxStock?: number;
  warehouse?: string;
  warrantyMonths?: number;
  serialTracking?: boolean;
  status: 'active' | 'inactive';
  createdBy: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export type StockMovementType =
  | 'opening'
  | 'purchase'
  | 'sale'
  | 'sales_return'
  | 'purchase_return'
  | 'stock_in'
  | 'stock_out'
  | 'transfer'
  | 'adjustment'
  | 'damaged';

export interface StockMovement {
  id: string;
  productId: string;
  productName: string;
  movementType: StockMovementType;
  qtyChange: number;
  previousQty: number;
  newQty: number;
  warehouse?: string;
  referenceType?: string;
  referenceNo?: string;
  reason?: string;
  serialNumbers?: string[];
  createdBy: string;
  createdAt?: unknown;
}

export interface Customer {
  id: string;
  customerCode: string;
  name: string;
  businessName?: string;
  mobile?: string;
  whatsapp?: string;
  email?: string;
  billingAddress?: string;
  shippingAddress?: string;
  gstin?: string;
  pan?: string;
  state?: string;
  stateCode?: string;
  customerType: 'B2B' | 'B2C';
  creditLimit?: number;
  paymentTermsDays?: number;
  openingBalance?: number;
  outstandingBalance: number;
  category?: string;
  notes?: string;
  nextFollowUp?: string;
  createdBy: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface Supplier {
  id: string;
  supplierCode: string;
  companyName: string;
  contactPerson?: string;
  mobile?: string;
  email?: string;
  gstin?: string;
  pan?: string;
  address?: string;
  state?: string;
  stateCode?: string;
  bankName?: string;
  accountNo?: string;
  ifsc?: string;
  paymentTermsDays?: number;
  openingBalance?: number;
  outstandingPayable: number;
  notes?: string;
  status: 'active' | 'inactive';
  createdBy: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface InvoiceLineItem {
  productId?: string;
  name: string;
  hsnCode: string;
  qty: number;
  unit: string;
  rate: number;
  discountPct: number;
  taxableValue: number;
  gstRate: number;
  cgst: number;
  sgst: number;
  igst: number;
  cess: number;
  lineTotal: number;
  serialNo?: string;
}

export type SalesDocType =
  | 'tax_invoice'
  | 'bill_of_supply'
  | 'proforma'
  | 'export'
  | 'credit_note'
  | 'debit_note'
  | 'delivery_challan'
  | 'receipt'
  | 'quotation'
  | 'sales_order'
  | 'enquiry';

export type SupplyType = 'intra' | 'inter' | 'export' | 'exempt' | 'nil' | 'zero';

export interface SalesInvoice {
  id: string;
  docType: SalesDocType;
  invoiceNo: string;
  invoiceDate: string;
  dueDate?: string;
  financialYear?: string;
  customerId?: string;
  customerName: string;
  vehicleNo?: string;
  customerGstin?: string;
  customerAddress?: string;
  customerPhone?: string;
  customerEmail?: string;
  customerState?: string;
  customerStateCode?: string;
  placeOfSupply?: string;
  supplyType: SupplyType;
  reverseCharge?: boolean;
  items: InvoiceLineItem[];
  subtotal: number;
  totalDiscount: number;
  taxableTotal: number;
  cgstTotal: number;
  sgstTotal: number;
  igstTotal: number;
  cessTotal: number;
  roundOff: number;
  grandTotal: number;
  paidAmount: number;
  balanceDue: number;
  status: 'draft' | 'issued' | 'partially_paid' | 'paid' | 'approved' | 'converted' | 'cancelled';
  paymentTerms?: string;
  notes?: string;
  amountInWords?: string;
  cancelReason?: string;
  salesperson?: string;
  validUntil?: string;
  createdBy: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export type PurchaseDocType =
  | 'requisition'
  | 'po'
  | 'grn'
  | 'purchase_invoice'
  | 'debit_note'
  | 'purchase_return';

export interface PurchaseInvoice {
  id: string;
  docType: PurchaseDocType;
  docNo: string;
  docDate: string;
  dueDate?: string;
  financialYear?: string;
  supplierId?: string;
  supplierName: string;
  supplierGstin?: string;
  supplierState?: string;
  supplierStateCode?: string;
  supplyType?: SupplyType;
  items: InvoiceLineItem[];
  subtotal: number;
  discountTotal: number;
  freightCharges?: number;
  otherCharges?: number;
  taxableTotal: number;
  cgstTotal: number;
  sgstTotal: number;
  igstTotal: number;
  roundOff: number;
  grandTotal: number;
  paidAmount: number;
  balanceDue: number;
  status: 'draft' | 'pending_approval' | 'approved' | 'received' | 'partially_paid' | 'paid' | 'cancelled';
  notes?: string;
  createdBy: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface PaymentRecord {
  id: string;
  voucherNo: string;
  paymentType: 'receipt' | 'payment' | 'contra';
  partyType: 'customer' | 'supplier' | 'internal';
  partyId?: string;
  partyName: string;
  invoiceId?: string;
  invoiceNo?: string;
  amount: number;
  paymentMode: 'cash' | 'upi' | 'bank' | 'cheque' | 'online';
  referenceNo?: string;
  paymentDate: string;
  bankAccount?: string;
  notes?: string;
  createdBy: string;
  createdAt?: unknown;
}

export interface ExpenseRecord {
  id: string;
  voucherNo: string;
  category: string;
  title: string;
  vendorName?: string;
  expenseDate: string;
  amount?: number;
  gstRate?: number;
  gstAmount?: number;
  totalAmount: number;
  paymentMode: 'cash' | 'upi' | 'bank' | 'cheque' | 'online';
  referenceNo?: string;
  status: 'pending' | 'approved' | 'rejected';
  notes?: string;
  createdBy: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface AccountRecord {
  id: string;
  code: string;
  name: string;
  group: 'asset' | 'liability' | 'equity' | 'income' | 'expense';
  openingBalance?: number;
  currentBalance: number;
  isSystem?: boolean;
  description?: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface JournalLine {
  accountCode: string;
  accountName: string;
  debit: number;
  credit: number;
}

export interface JournalEntry {
  id: string;
  entryNo: string;
  entryDate: string;
  financialYear?: string;
  voucherType: 'journal' | 'sales' | 'purchase' | 'receipt' | 'payment' | 'expense' | 'contra' | 'payroll';
  referenceNo?: string;
  narration?: string;
  lines: JournalLine[];
  totalDebit: number;
  totalCredit: number;
  createdBy: string;
  createdAt?: unknown;
}

export interface EmployeeRecord {
  id: string;
  empCode: string;
  name: string;
  mobile?: string;
  email?: string;
  address?: string;
  joiningDate?: string;
  designation?: string;
  department?: string;
  basicSalary: number;
  allowances?: number;
  bankName?: string;
  accountNo?: string;
  ifsc?: string;
  status: 'active' | 'inactive';
  createdBy: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface AttendanceRecord {
  id: string;
  employeeId: string;
  employeeName: string;
  date: string;
  checkIn?: string;
  checkOut?: string;
  workingHours?: number;
  status: 'present' | 'late' | 'half_day' | 'leave' | 'absent';
  notes?: string;
  createdBy: string;
  createdAt?: unknown;
}

export interface PayrollRecord {
  id: string;
  payrollNo: string;
  employeeId: string;
  employeeName: string;
  month: number;
  year: number;
  basicSalary?: number;
  allowances?: number;
  incentives?: number;
  overtime?: number;
  deductions?: number;
  advances?: number;
  netSalary: number;
  paymentMode?: string;
  status: 'draft' | 'approved' | 'paid';
  paidDate?: string;
  createdBy: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface VaultDocument {
  id: string;
  title: string;
  category: string;
  linkedEntity?: string;
  referenceNo?: string;
  fileName?: string;
  fileType?: string;
  fileSizeBytes?: number;
  notes?: string;
  dataUrl?: string;
  uploadedBy: string;
  createdAt?: unknown;
}

export interface NotificationItem {
  id: string;
  type: 'low_stock' | 'overdue' | 'approval' | 'gst' | 'system';
  title: string;
  message: string;
  severity: 'info' | 'warning' | 'critical';
  read: boolean;
  targetModule?: ModuleId;
  referenceId?: string;
  createdAt?: unknown;
}

export interface AuditLog {
  id: string;
  action: string;
  entityType: string;
  entityId?: string;
  summary: string;
  actorUid: string;
  actorEmail?: string;
  actorRole?: string;
  createdAt?: unknown;
}

export interface PublicStoreConfig {
  companyName: string;
  tagline?: string;
  specialty?: string;
  contactPerson?: string;
  phone?: string;
  address?: string;
  city?: string;
  state?: string;
  pincode?: string;
  storeEnabled?: boolean;
  deliveryCharge?: number;
  freeDeliveryAbove?: number;
  whatsappEnabled?: boolean;
  updatedAt?: unknown;
}

export interface PublicProduct {
  id: string;
  name: string;
  sku: string;
  itemType: 'product' | 'service';
  category?: string;
  brand?: string;
  modelNumber?: string;
  description?: string;
  hsnCode?: string;
  gstRate: number;
  sellingPrice: number;
  mrp?: number;
  unit?: string;
  warrantyMonths?: number;
  stockQty?: number;
  inStock: boolean;
  status: 'active' | 'inactive';
  updatedAt?: unknown;
}

export interface StoreOrderItem {
  productId: string;
  name: string;
  sku: string;
  hsnCode: string;
  qty: number;
  unit: string;
  price: number;
  gstRate: number;
  lineTotal: number;
}

export interface StoreOrder {
  id: string;
  orderNo: string;
  customerName: string;
  customerPhone: string;
  customerEmail?: string;
  vehicleNo?: string;
  address?: string;
  city?: string;
  pincode?: string;
  fulfillmentType: 'pickup_fitting' | 'home_delivery';
  preferredSlot?: string;
  paymentMethod: 'cod_or_shop' | 'upi_on_delivery' | 'whatsapp_confirm';
  paymentStatus: 'unpaid' | 'paid';
  items: StoreOrderItem[];
  subtotal: number;
  deliveryCharge: number;
  gstIncluded?: number;
  totalAmount: number;
  status: 'pending' | 'confirmed' | 'fitting' | 'completed' | 'cancelled';
  linkedInvoiceNo?: string;
  notes?: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export const INDIAN_STATES: { code: string; name: string }[] = [
  { code: '27', name: 'Maharashtra' },
  { code: '24', name: 'Gujarat' },
  { code: '29', name: 'Karnataka' },
  { code: '07', name: 'Delhi' },
  { code: '33', name: 'Tamil Nadu' },
  { code: '36', name: 'Telangana' },
  { code: '37', name: 'Andhra Pradesh' },
  { code: '23', name: 'Madhya Pradesh' },
  { code: '08', name: 'Rajasthan' },
  { code: '09', name: 'Uttar Pradesh' },
  { code: '19', name: 'West Bengal' },
  { code: '32', name: 'Kerala' },
  { code: '30', name: 'Goa' },
  { code: '06', name: 'Haryana' },
  { code: '03', name: 'Punjab' },
  { code: '10', name: 'Bihar' },
  { code: '20', name: 'Jharkhand' },
  { code: '21', name: 'Odisha' },
  { code: '22', name: 'Chhattisgarh' },
  { code: '18', name: 'Assam' },
  { code: '05', name: 'Uttarakhand' },
  { code: '02', name: 'Himachal Pradesh' },
  { code: '01', name: 'Jammu & Kashmir' },
  { code: '04', name: 'Chandigarh' },
  { code: '34', name: 'Puducherry' },
];

export const EXPENSE_CATEGORIES = [
  'Office Rent',
  'Electricity',
  'Internet',
  'Salary',
  'Transportation',
  'Fuel',
  'Maintenance',
  'Purchases',
  'Marketing',
  'Miscellaneous',
];

export const PRODUCT_CATEGORIES = [
  'Car Seat Covers',
  'Floor Lamination & Mats',
  'LED Lights & Headlamps',
  'Audio Systems & Stereos',
  'Speakers & Subwoofers',
  'Dashcams & Reverse Cameras',
  'Car Polishing & Detailing',
  'Car Care Products',
  'Window Tint & PPF',
  'Exterior & Bumpers',
  'Interior Accessories',
  'Installation & Fitting Services',
];

export const DOCUMENT_CATEGORIES = [
  'GST Certificates',
  'PAN Documents',
  'Customer Documents',
  'Supplier Documents',
  'Purchase Bills',
  'Sales Invoices',
  'Quotations',
  'Payment Receipts',
  'Employee Documents',
  'Warranty Documents',
];

export const DEFAULT_BUSINESS_SETTINGS: Omit<BusinessSettings, 'updatedAt'> = {
  key: 'business',
  companyName: 'Shree Car Accessories',
  legalName: 'Shree Car Accessories',
  tagline: 'DRIVE IN STYLE',
  specialty: 'Car Seat Cover, Floor Lamination, LED Lights, Audio Systems, Speakers, Dashcams, Car Polishing, Car Care Products & More',
  contactPerson: 'Vikas',
  gstin: '',
  pan: '',
  address: 'Shop No. 4, Agarwal Chamber No. 1, Plot No 12, Sector-19C, Vashi',
  city: 'Navi Mumbai',
  state: 'Maharashtra',
  stateCode: '27',
  pincode: '400703',
  phone: '8652420002',
  email: '',
  website: '',
  bankName: '',
  accountNo: '',
  ifsc: '',
  branch: '',
  upiId: '',
  terms: 'Goods once sold will be covered under manufacturer warranty terms. Payment due as per bill/quotation schedule. Subject to Navi Mumbai jurisdiction.',
  invoicePrefix: 'SCA/INV/',
  quotationPrefix: 'SCA/QT/',
  purchasePrefix: 'SCA/PUR/',
  poPrefix: 'SCA/PO/',
  receiptPrefix: 'SCA/RCP/',
  challanPrefix: 'SCA/DC/',
  nextInvoiceSeq: 1,
  nextQuotationSeq: 1,
  nextPurchaseSeq: 1,
  nextPoSeq: 1,
  nextReceiptSeq: 1,
  nextChallanSeq: 1,
  financialYear: getCurrentFY(),
  defaultLanguage: 'en',
  taxRates: [
    { label: 'GST 0% (Exempt/Nil)', rate: 0, effectiveFrom: '2017-07-01', active: true },
    { label: 'GST 5%', rate: 5, effectiveFrom: '2017-07-01', active: true },
    { label: 'GST 12%', rate: 12, effectiveFrom: '2017-07-01', active: true },
    { label: 'GST 18%', rate: 18, effectiveFrom: '2017-07-01', active: true },
    { label: 'GST 28%', rate: 28, effectiveFrom: '2017-07-01', active: true },
  ],
  setupCompleted: false,
};

export function getCurrentFY(date = new Date()): string {
  const year = date.getFullYear();
  const month = date.getMonth(); // 0-indexed; April = 3
  const startYear = month >= 3 ? year : year - 1;
  return `${startYear}-${String((startYear + 1) % 100).padStart(2, '0')}`;
}

export function getFinancialYears(): string[] {
  const current = new Date().getFullYear();
  const years: string[] = [];
  for (let y = current - 2; y <= current + 1; y++) {
    years.push(`${y}-${String((y + 1) % 100).padStart(2, '0')}`);
  }
  return years;
}

export function canAccessModule(role: UserRole, module: ModuleId): boolean {
  if (role === 'owner') return true;
  if (role === 'manager') return true;
  if (role === 'accountant') {
    return !['staff'].includes(module);
  }
  // staff
  return [
    'dashboard',
    'sales',
    'billing',
    'quotations',
    'inventory',
    'products',
    'customers',
    'expenses',
    'payments',
    'documents',
    'notifications',
    'online_shop',
  ].includes(module);
}

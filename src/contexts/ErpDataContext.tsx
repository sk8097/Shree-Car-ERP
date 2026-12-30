import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { collection, doc, getDoc, getDocs, limit, query } from 'firebase/firestore';
import { db, handleFirestoreError, OperationType } from '../lib/firebase';
import { round2 } from '../lib/indianFormat';
import {
  DEFAULT_BUSINESS_SETTINGS,
  type AccountRecord,
  type AttendanceRecord,
  type AuditLog,
  type BusinessSettings,
  type Customer,
  type EmployeeRecord,
  type ExpenseRecord,
  type JournalEntry,
  type NotificationItem,
  type PaymentRecord,
  type PayrollRecord,
  type Product,
  type PurchaseInvoice,
  type SalesInvoice,
  type StockMovement,
  type StoreOrder,
  type Supplier,
  type UserProfile,
  type VaultDocument,
  type Warehouse,
} from '../lib/types';
import { useAuth } from './AuthContext';

export interface DashboardKPIs {
  totalSales: number;
  totalPurchases: number;
  totalRevenue: number;
  grossProfit: number;
  netProfit: number;
  totalExpenses: number;
  gstCollected: number;
  gstPaid: number;
  accountsReceivable: number;
  accountsPayable: number;
  cashBalance: number;
  bankBalance: number;
  inventoryValue: number;
  lowStockCount: number;
  outOfStockCount: number;
  overdueInvoicesCount: number;
  pendingApprovalsCount: number;
  unpaidInvoicesCount: number;
}

interface ErpDataContextValue {
  loading: boolean;
  error: string | null;
  settings: BusinessSettings;
  hasSettingsDoc: boolean;
  warehouses: Warehouse[];
  products: Product[];
  stockMovements: StockMovement[];
  customers: Customer[];
  suppliers: Supplier[];
  salesInvoices: SalesInvoice[];
  purchaseInvoices: PurchaseInvoice[];
  payments: PaymentRecord[];
  expenses: ExpenseRecord[];
  accounts: AccountRecord[];
  journalEntries: JournalEntry[];
  employees: EmployeeRecord[];
  attendance: AttendanceRecord[];
  payroll: PayrollRecord[];
  documents: VaultDocument[];
  notifications: NotificationItem[];
  auditLogs: AuditLog[];
  users: UserProfile[];
  storeOrders: StoreOrder[];
  kpis: DashboardKPIs;
  refreshAll: () => Promise<void>;
  refreshCollection: (name: string) => Promise<void>;
  applyLocalSettings: (next: Partial<BusinessSettings>) => void;
}

const ErpDataContext = createContext<ErpDataContextValue | null>(null);

export function ErpDataProvider({ children }: { children: React.ReactNode }) {
  const { authReady, profile, isOwnerOrManager, isFinance } = useAuth();
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [settings, setSettings] = useState<BusinessSettings>({
    ...DEFAULT_BUSINESS_SETTINGS,
  });
  const [hasSettingsDoc, setHasSettingsDoc] = useState(false);
  const [warehouses, setWarehouses] = useState<Warehouse[]>([]);
  const [products, setProducts] = useState<Product[]>([]);
  const [stockMovements, setStockMovements] = useState<StockMovement[]>([]);
  const [customers, setCustomers] = useState<Customer[]>([]);
  const [suppliers, setSuppliers] = useState<Supplier[]>([]);
  const [salesInvoices, setSalesInvoices] = useState<SalesInvoice[]>([]);
  const [purchaseInvoices, setPurchaseInvoices] = useState<PurchaseInvoice[]>([]);
  const [payments, setPayments] = useState<PaymentRecord[]>([]);
  const [expenses, setExpenses] = useState<ExpenseRecord[]>([]);
  const [accounts, setAccounts] = useState<AccountRecord[]>([]);
  const [journalEntries, setJournalEntries] = useState<JournalEntry[]>([]);
  const [employees, setEmployees] = useState<EmployeeRecord[]>([]);
  const [attendance, setAttendance] = useState<AttendanceRecord[]>([]);
  const [payroll, setPayroll] = useState<PayrollRecord[]>([]);
  const [documents, setDocuments] = useState<VaultDocument[]>([]);
  const [notifications, setNotifications] = useState<NotificationItem[]>([]);
  const [auditLogs, setAuditLogs] = useState<AuditLog[]>([]);
  const [users, setUsers] = useState<UserProfile[]>([]);
  const [storeOrders, setStoreOrders] = useState<StoreOrder[]>([]);

  const fetchCol = useCallback(async <T,>(colName: string, max = 200): Promise<T[]> => {
    try {
      const q = query(collection(db, colName), limit(max));
      const snap = await getDocs(q);
      return snap.docs.map((d) => ({ id: d.id, ...(d.data() as Record<string, unknown>) })) as T[];
    } catch (err) {
      handleFirestoreError(err, OperationType.LIST, colName);
    }
  }, []);

  const refreshSettings = useCallback(async () => {
    try {
      const snap = await getDoc(doc(db, 'settings', 'business'));
      if (snap.exists()) {
        setHasSettingsDoc(true);
        setSettings({
          ...DEFAULT_BUSINESS_SETTINGS,
          ...(snap.data() as Partial<BusinessSettings>),
          id: snap.id,
        });
      } else {
        setHasSettingsDoc(false);
        setSettings({ ...DEFAULT_BUSINESS_SETTINGS });
      }
    } catch {
      // Ignore missing settings doc cleanly
    }
  }, []);

  const applyLocalSettings = useCallback((next: Partial<BusinessSettings>) => {
    setHasSettingsDoc(true);
    setSettings((prev) => ({ ...prev, ...next }));
  }, []);

  useEffect(() => {
    const name = settings.companyName?.trim() || DEFAULT_BUSINESS_SETTINGS.companyName;
    document.title = `${name} — GST Billing & ERP`;
  }, [settings.companyName]);

  const refreshCollection = useCallback(
    async (name: string) => {
      if (!profile || profile.status !== 'active') return;
      switch (name) {
        case 'settings':
          await refreshSettings();
          break;
        case 'warehouses':
          setWarehouses(await fetchCol<Warehouse>('warehouses', 50));
          break;
        case 'products':
          setProducts(await fetchCol<Product>('products', 250));
          break;
        case 'stock_movements':
          setStockMovements(await fetchCol<StockMovement>('stock_movements', 200));
          break;
        case 'customers':
          setCustomers(await fetchCol<Customer>('customers', 250));
          break;
        case 'suppliers':
          setSuppliers(await fetchCol<Supplier>('suppliers', 200));
          break;
        case 'sales_invoices':
          setSalesInvoices(await fetchCol<SalesInvoice>('sales_invoices', 250));
          break;
        case 'purchase_invoices':
          if (isFinance) setPurchaseInvoices(await fetchCol<PurchaseInvoice>('purchase_invoices', 200));
          break;
        case 'payments':
          setPayments(await fetchCol<PaymentRecord>('payments', 250));
          break;
        case 'expenses':
          setExpenses(await fetchCol<ExpenseRecord>('expenses', 200));
          break;
        case 'accounts':
          setAccounts(await fetchCol<AccountRecord>('accounts', 100));
          break;
        case 'journal_entries':
          setJournalEntries(await fetchCol<JournalEntry>('journal_entries', 250));
          break;
        case 'employees':
          if (isOwnerOrManager) setEmployees(await fetchCol<EmployeeRecord>('employees', 150));
          break;
        case 'attendance':
          setAttendance(await fetchCol<AttendanceRecord>('attendance', 250));
          break;
        case 'payroll':
          if (isOwnerOrManager) setPayroll(await fetchCol<PayrollRecord>('payroll', 150));
          break;
        case 'documents':
          setDocuments(await fetchCol<VaultDocument>('documents', 150));
          break;
        case 'notifications':
          setNotifications(await fetchCol<NotificationItem>('notifications', 100));
          break;
        case 'audit_logs':
          if (isOwnerOrManager) setAuditLogs(await fetchCol<AuditLog>('audit_logs', 150));
          break;
        case 'users':
          if (isOwnerOrManager) setUsers(await fetchCol<UserProfile>('users', 100));
          break;
        case 'store_orders':
          setStoreOrders(await fetchCol<StoreOrder>('store_orders', 200));
          break;
      }
    },
    [profile, isOwnerOrManager, isFinance, fetchCol, refreshSettings]
  );

  const refreshAll = useCallback(async () => {
    if (!authReady || !profile || profile.status !== 'active') return;
    setLoading(true);
    setError(null);
    try {
      const results = await Promise.allSettled([
        refreshSettings(),
        fetchCol<Warehouse>('warehouses', 50).then(setWarehouses),
        fetchCol<Product>('products', 250).then(setProducts),
        fetchCol<StockMovement>('stock_movements', 200).then(setStockMovements),
        fetchCol<Customer>('customers', 250).then(setCustomers),
        fetchCol<Supplier>('suppliers', 200).then(setSuppliers),
        fetchCol<SalesInvoice>('sales_invoices', 250).then(setSalesInvoices),
        isFinance ? fetchCol<PurchaseInvoice>('purchase_invoices', 200).then(setPurchaseInvoices) : Promise.resolve(),
        fetchCol<PaymentRecord>('payments', 250).then(setPayments),
        fetchCol<ExpenseRecord>('expenses', 200).then(setExpenses),
        fetchCol<AccountRecord>('accounts', 100).then(setAccounts),
        fetchCol<JournalEntry>('journal_entries', 250).then(setJournalEntries),
        isOwnerOrManager ? fetchCol<EmployeeRecord>('employees', 150).then(setEmployees) : Promise.resolve(),
        fetchCol<AttendanceRecord>('attendance', 250).then(setAttendance),
        isOwnerOrManager ? fetchCol<PayrollRecord>('payroll', 150).then(setPayroll) : Promise.resolve(),
        fetchCol<VaultDocument>('documents', 150).then(setDocuments),
        fetchCol<NotificationItem>('notifications', 100).then(setNotifications),
        isOwnerOrManager ? fetchCol<AuditLog>('audit_logs', 150).then(setAuditLogs) : Promise.resolve(),
        isOwnerOrManager ? fetchCol<UserProfile>('users', 100).then(setUsers) : Promise.resolve(),
        fetchCol<StoreOrder>('store_orders', 200).then(setStoreOrders),
      ]);

      const firstRejected = results.find((r) => r.status === 'rejected');
      if (firstRejected && firstRejected.status === 'rejected') {
        const msg = firstRejected.reason instanceof Error ? firstRejected.reason.message : String(firstRejected.reason);
        setError(msg);
      }
    } finally {
      setLoading(false);
    }
  }, [authReady, profile, isOwnerOrManager, isFinance, fetchCol, refreshSettings]);

  useEffect(() => {
    if (authReady && profile?.status === 'active') {
      void refreshAll();
    }
  }, [authReady, profile?.uid, profile?.status, profile?.role]);

  const kpis = useMemo<DashboardKPIs>(() => {
    const activeSales = salesInvoices.filter(
      (inv) =>
        inv.status !== 'cancelled' &&
        (inv.docType === 'tax_invoice' || inv.docType === 'bill_of_supply' || inv.docType === 'export')
    );
    const creditNotes = salesInvoices.filter((inv) => inv.status !== 'cancelled' && inv.docType === 'credit_note');

    const totalSales = round2(
      activeSales.reduce((s, i) => s + (i.grandTotal || 0), 0) -
        creditNotes.reduce((s, i) => s + (i.grandTotal || 0), 0)
    );
    const totalRevenue = round2(
      activeSales.reduce((s, i) => s + (i.taxableTotal || 0), 0) -
        creditNotes.reduce((s, i) => s + (i.taxableTotal || 0), 0)
    );
    const gstCollected = round2(
      activeSales.reduce((s, i) => s + (i.cgstTotal || 0) + (i.sgstTotal || 0) + (i.igstTotal || 0), 0) -
        creditNotes.reduce((s, i) => s + (i.cgstTotal || 0) + (i.sgstTotal || 0) + (i.igstTotal || 0), 0)
    );

    const activePurchases = purchaseInvoices.filter(
      (p) => p.status !== 'cancelled' && p.docType === 'purchase_invoice'
    );
    const purchaseReturns = purchaseInvoices.filter(
      (p) => p.status !== 'cancelled' && p.docType === 'purchase_return'
    );
    const totalPurchases = round2(
      activePurchases.reduce((s, p) => s + (p.grandTotal || 0), 0) -
        purchaseReturns.reduce((s, p) => s + (p.grandTotal || 0), 0)
    );
    const purchaseCostBase = round2(
      activePurchases.reduce((s, p) => s + (p.taxableTotal || 0), 0) -
        purchaseReturns.reduce((s, p) => s + (p.taxableTotal || 0), 0)
    );
    const gstPaid = round2(
      activePurchases.reduce((s, p) => s + (p.cgstTotal || 0) + (p.sgstTotal || 0) + (p.igstTotal || 0), 0) -
        purchaseReturns.reduce((s, p) => s + (p.cgstTotal || 0) + (p.sgstTotal || 0) + (p.igstTotal || 0), 0)
    );

    const approvedExpenses = expenses.filter((e) => e.status === 'approved');
    const totalExpenses = round2(approvedExpenses.reduce((s, e) => s + (e.totalAmount || 0), 0));
    const paidPayroll = payroll.filter((p) => p.status === 'paid');
    const totalPayroll = round2(paidPayroll.reduce((s, p) => s + (p.netSalary || 0), 0));

    const grossProfit = round2(totalRevenue - purchaseCostBase);
    const netProfit = round2(grossProfit - totalExpenses - totalPayroll);

    const accountsReceivable = round2(
      customers.reduce((s, c) => s + Math.max(0, c.outstandingBalance || 0), 0)
    );
    const accountsPayable = round2(
      suppliers.reduce((s, sup) => s + Math.max(0, sup.outstandingPayable || 0), 0)
    );

    let cashBalance = 0;
    let bankBalance = 0;
    for (const je of journalEntries) {
      for (const line of je.lines || []) {
        if (line.accountCode === '1001') cashBalance += (line.debit || 0) - (line.credit || 0);
        if (line.accountCode === '1002') bankBalance += (line.debit || 0) - (line.credit || 0);
      }
    }
    cashBalance = round2(cashBalance);
    bankBalance = round2(bankBalance);

    const inventoryValue = round2(
      products
        .filter((p) => p.itemType === 'product' && p.status === 'active')
        .reduce((s, p) => s + Math.max(0, p.stockQty) * (p.purchasePrice || p.sellingPrice || 0), 0)
    );
    const lowStockCount = products.filter(
      (p) => p.itemType === 'product' && p.minStock !== undefined && p.stockQty > 0 && p.stockQty <= p.minStock
    ).length;
    const outOfStockCount = products.filter((p) => p.itemType === 'product' && p.stockQty <= 0).length;

    const today = new Date().toISOString().slice(0, 10);
    const unpaidInvoicesCount = activeSales.filter((i) => i.balanceDue > 0.01).length;
    const overdueInvoicesCount = activeSales.filter(
      (i) => i.balanceDue > 0.01 && i.dueDate && i.dueDate < today
    ).length;
    const pendingApprovalsCount =
      expenses.filter((e) => e.status === 'pending').length +
      purchaseInvoices.filter((p) => p.status === 'pending_approval').length +
      payroll.filter((p) => p.status === 'draft').length;

    return {
      totalSales,
      totalPurchases,
      totalRevenue,
      grossProfit,
      netProfit,
      totalExpenses: round2(totalExpenses + totalPayroll),
      gstCollected,
      gstPaid,
      accountsReceivable,
      accountsPayable,
      cashBalance,
      bankBalance,
      inventoryValue,
      lowStockCount,
      outOfStockCount,
      overdueInvoicesCount,
      pendingApprovalsCount,
      unpaidInvoicesCount,
    };
  }, [salesInvoices, purchaseInvoices, expenses, payroll, customers, suppliers, journalEntries, products]);

  return (
    <ErpDataContext.Provider
      value={{
        loading,
        error,
        settings,
        hasSettingsDoc,
        warehouses,
        products,
        stockMovements,
        customers,
        suppliers,
        salesInvoices,
        purchaseInvoices,
        payments,
        expenses,
        accounts,
        journalEntries,
        employees,
        attendance,
        payroll,
        documents,
        notifications,
        auditLogs,
        users,
        storeOrders,
        kpis,
        refreshAll,
        refreshCollection,
        applyLocalSettings,
      }}
    >
      {children}
    </ErpDataContext.Provider>
  );
}

export function useErpData(): ErpDataContextValue {
  const ctx = useContext(ErpDataContext);
  if (!ctx) throw new Error('useErpData must be used inside ErpDataProvider');
  return ctx;
}

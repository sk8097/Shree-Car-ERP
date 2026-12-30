import {
  collection,
  doc,
  getDoc,
  getDocs,
  increment,
  limit,
  serverTimestamp,
  setDoc,
  updateDoc,
  writeBatch,
} from 'firebase/firestore';
import { auth, db, handleFirestoreError, OperationType } from './firebase';
import { generateId, round2, todayISO } from './indianFormat';
import {
  DEFAULT_BUSINESS_SETTINGS,
  type AccountRecord,
  type BusinessSettings,
  type ExpenseRecord,
  type JournalLine,
  type PaymentRecord,
  type PayrollRecord,
  type Product,
  type PublicProduct,
  type PublicStoreConfig,
  type PurchaseInvoice,
  type SalesInvoice,
  type StockMovementType,
  type StoreOrder,
  type UserProfile,
} from './types';

function clean<T extends Record<string, unknown>>(obj: T): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(obj)) {
    if (v !== undefined) out[k] = v;
  }
  return out;
}

function actorInfo(profile: UserProfile | null) {
  return {
    uid: auth.currentUser?.uid || profile?.uid || '',
    email: auth.currentUser?.email || profile?.email || '',
    role: profile?.role || 'staff',
  };
}

export const SYSTEM_ACCOUNTS: Array<Pick<AccountRecord, 'code' | 'name' | 'group' | 'description'>> = [
  { code: '1001', name: 'Cash in Hand', group: 'asset', description: 'Primary petty cash and counter cash' },
  { code: '1002', name: 'Bank Account — Primary', group: 'asset', description: 'Main current bank account' },
  { code: '1100', name: 'Accounts Receivable', group: 'asset', description: 'Customer trade receivables' },
  { code: '1200', name: 'Inventory Asset', group: 'asset', description: 'Car accessories, audio, LED & detailing stock' },
  { code: '1300', name: 'Input CGST', group: 'asset', description: 'GST input tax credit (Central)' },
  { code: '1301', name: 'Input SGST', group: 'asset', description: 'GST input tax credit (State)' },
  { code: '1302', name: 'Input IGST', group: 'asset', description: 'GST input tax credit (Integrated)' },
  { code: '2001', name: 'Accounts Payable', group: 'liability', description: 'Supplier trade payables' },
  { code: '2100', name: 'Output CGST', group: 'liability', description: 'GST collected on intra-state sales' },
  { code: '2101', name: 'Output SGST', group: 'liability', description: 'GST collected on intra-state sales' },
  { code: '2102', name: 'Output IGST', group: 'liability', description: 'GST collected on inter-state sales' },
  { code: '3001', name: 'Owner Capital', group: 'equity', description: 'Proprietor equity capital' },
  { code: '4001', name: 'Sales Revenue', group: 'income', description: 'Car accessories, detailing & fitting revenue' },
  { code: '5001', name: 'Purchase & COGS', group: 'expense', description: 'Cost of goods purchased' },
  { code: '5100', name: 'Operating Expenses', group: 'expense', description: 'Rent, utilities, fuel, maintenance' },
  { code: '5200', name: 'Salaries & Wages', group: 'expense', description: 'Staff monthly payroll' },
];

export async function logAudit(
  action: string,
  entityType: string,
  entityId: string,
  summary: string,
  profile: UserProfile | null
): Promise<void> {
  const actor = actorInfo(profile);
  const id = generateId('aud');
  try {
    await setDoc(
      doc(db, 'audit_logs', id),
      clean({
        action: action.slice(0, 80),
        entityType: entityType.slice(0, 64),
        entityId: entityId.slice(0, 128),
        summary: summary.slice(0, 400),
        actorUid: actor.uid,
        actorEmail: actor.email.slice(0, 160),
        actorRole: actor.role.slice(0, 40),
        createdAt: serverTimestamp(),
      })
    );
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, `audit_logs/${id}`);
  }
}

export async function initializeBusinessWorkspace(
  profile: UserProfile,
  existingSettings: BusinessSettings | null
): Promise<void> {
  const actor = actorInfo(profile);
  const batch = writeBatch(db);

  // 1. Business settings
  const settingsRef = doc(db, 'settings', 'business');
  const settingsSnap = await getDoc(settingsRef);
  if (!settingsSnap.exists()) {
    batch.set(settingsRef, {
      ...DEFAULT_BUSINESS_SETTINGS,
      ...(existingSettings ? clean(existingSettings as unknown as Record<string, unknown>) : {}),
      key: 'business',
      email: existingSettings?.email || actor.email || '',
      setupCompleted: true,
      updatedAt: serverTimestamp(),
    });
  } else {
    batch.update(settingsRef, {
      setupCompleted: true,
      updatedAt: serverTimestamp(),
    });
  }

  // 2. Public storefront config (non-sensitive fields only)
  batch.set(doc(db, 'public_store', 'config'), {
    companyName: existingSettings?.companyName || DEFAULT_BUSINESS_SETTINGS.companyName,
    tagline: existingSettings?.tagline || DEFAULT_BUSINESS_SETTINGS.tagline || '',
    specialty: existingSettings?.specialty || DEFAULT_BUSINESS_SETTINGS.specialty || '',
    contactPerson: existingSettings?.contactPerson || DEFAULT_BUSINESS_SETTINGS.contactPerson || '',
    phone: existingSettings?.phone || DEFAULT_BUSINESS_SETTINGS.phone,
    address: existingSettings?.address || DEFAULT_BUSINESS_SETTINGS.address,
    city: existingSettings?.city || DEFAULT_BUSINESS_SETTINGS.city,
    state: existingSettings?.state || DEFAULT_BUSINESS_SETTINGS.state,
    pincode: existingSettings?.pincode || DEFAULT_BUSINESS_SETTINGS.pincode,
    storeEnabled: true,
    deliveryCharge: 199,
    freeDeliveryAbove: 2999,
    whatsappEnabled: true,
    updatedAt: serverTimestamp(),
  });

  // 3. Main warehouse (only create if missing to preserve immutable createdAt)
  const whRef = doc(db, 'warehouses', 'wh_main');
  const whSnap = await getDoc(whRef);
  if (!whSnap.exists()) {
    batch.set(whRef, {
      name: 'Main Shop & Store',
      code: 'WH-01',
      address: existingSettings?.address || DEFAULT_BUSINESS_SETTINGS.address,
      managerName: profile.displayName || 'Vikas',
      status: 'active',
      createdBy: actor.uid,
      createdAt: serverTimestamp(),
    });
  }

  // 4. System Chart of Accounts (only create missing accounts)
  for (const acct of SYSTEM_ACCOUNTS) {
    const accRef = doc(db, 'accounts', `acc_${acct.code}`);
    const accSnap = await getDoc(accRef);
    if (!accSnap.exists()) {
      batch.set(accRef, {
        code: acct.code,
        name: acct.name,
        group: acct.group,
        openingBalance: 0,
        currentBalance: 0,
        isSystem: true,
        description: acct.description || '',
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }
  }

  // 5. Audit log
  const audRef = doc(db, 'audit_logs', generateId('aud'));
  batch.set(audRef, {
    action: 'INITIALIZE_WORKSPACE',
    entityType: 'settings',
    entityId: 'business',
    summary: `Initialized ${existingSettings?.companyName || DEFAULT_BUSINESS_SETTINGS.companyName} Chart of Accounts, Main Shop, and Online Store config.`,
    actorUid: actor.uid,
    actorEmail: actor.email,
    actorRole: actor.role,
    createdAt: serverTimestamp(),
  });

  try {
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, 'settings/business');
  }
}

export async function createSalesDocumentAtomic(params: {
  invoice: Omit<SalesInvoice, 'id' | 'createdBy' | 'createdAt' | 'updatedAt'>;
  products: Product[];
  profile: UserProfile;
  settings: BusinessSettings | null;
  allowNegativeStock?: boolean;
}): Promise<string> {
  const { invoice, products, profile, settings, allowNegativeStock = false } = params;
  const actor = actorInfo(profile);
  const id = generateId('sinv');
  const affectsStockAndLedger =
    invoice.docType === 'tax_invoice' ||
    invoice.docType === 'bill_of_supply' ||
    invoice.docType === 'export' ||
    invoice.docType === 'credit_note';

  const isCreditNote = invoice.docType === 'credit_note';

  // Validate stock before writing
  if (affectsStockAndLedger && !allowNegativeStock && !isCreditNote) {
    for (const item of invoice.items) {
      if (!item.productId) continue;
      const prod = products.find((p) => p.id === item.productId);
      if (prod && prod.itemType === 'product' && prod.stockQty < item.qty) {
        throw new Error(
          `Insufficient stock for "${prod.name}". Available: ${prod.stockQty}, Required: ${item.qty}. Enable negative stock override if authorized.`
        );
      }
    }
  }

  const batch = writeBatch(db);

  // 1. Sales document
  batch.set(
    doc(db, 'sales_invoices', id),
    clean({
      ...invoice,
      createdBy: actor.uid,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    })
  );

  // 2. Sequence increment
  if (settings) {
    const seqField =
      invoice.docType === 'quotation'
        ? 'nextQuotationSeq'
        : invoice.docType === 'delivery_challan'
          ? 'nextChallanSeq'
          : invoice.docType === 'receipt'
            ? 'nextReceiptSeq'
            : 'nextInvoiceSeq';
    batch.update(doc(db, 'settings', 'business'), {
      [seqField]: increment(1),
      updatedAt: serverTimestamp(),
    });
  }

  // 3. Stock updates + stock movement records + low stock alerts
  if (affectsStockAndLedger) {
    for (const item of invoice.items) {
      if (!item.productId) continue;
      const prod = products.find((p) => p.id === item.productId);
      if (!prod || prod.itemType !== 'product') continue;

      const delta = isCreditNote ? item.qty : -item.qty;
      const newQty = round2(prod.stockQty + delta);

      batch.update(doc(db, 'products', prod.id), {
        stockQty: newQty,
        updatedAt: serverTimestamp(),
      });

      batch.set(
        doc(db, 'stock_movements', generateId('mv')),
        clean({
          productId: prod.id,
          productName: prod.name,
          movementType: isCreditNote ? 'sales_return' : 'sale',
          qtyChange: delta,
          previousQty: prod.stockQty,
          newQty,
          warehouse: prod.warehouse || 'Main Warehouse',
          referenceType: invoice.docType,
          referenceNo: invoice.invoiceNo,
          reason: isCreditNote ? `Sales return / Credit Note ${invoice.invoiceNo}` : `Sold via ${invoice.invoiceNo}`,
          createdBy: actor.uid,
          createdAt: serverTimestamp(),
        })
      );

      if (!isCreditNote && prod.minStock !== undefined && newQty <= prod.minStock) {
        batch.set(doc(db, 'notifications', generateId('ntf')), {
          type: 'low_stock',
          title: newQty <= 0 ? `Out of stock: ${prod.name}` : `Low stock: ${prod.name}`,
          message: `Current stock is ${newQty} ${prod.unit || 'Nos'} (minimum ${prod.minStock}). Triggered by ${invoice.invoiceNo}.`,
          severity: newQty <= 0 ? 'critical' : 'warning',
          read: false,
          targetModule: 'inventory',
          referenceId: prod.id,
          createdAt: serverTimestamp(),
        });
      }
    }

    // 4. Customer outstanding balance
    if (invoice.customerId) {
      const balDelta = isCreditNote ? -invoice.grandTotal : invoice.balanceDue;
      if (balDelta !== 0) {
        batch.update(doc(db, 'customers', invoice.customerId), {
          outstandingBalance: increment(round2(balDelta)),
          updatedAt: serverTimestamp(),
        });
      }
    }

    // 5. Balanced double-entry Journal Entry
    const lines: JournalLine[] = [];
    if (!isCreditNote) {
      if (invoice.grandTotal > 0) {
        lines.push({
          accountCode: '1100',
          accountName: 'Accounts Receivable',
          debit: invoice.grandTotal,
          credit: 0,
        });
      }
      const revenueCredit = round2(invoice.taxableTotal + (invoice.roundOff || 0));
      if (revenueCredit > 0) {
        lines.push({
          accountCode: '4001',
          accountName: 'Sales Revenue',
          debit: 0,
          credit: revenueCredit,
        });
      }
      if (invoice.cgstTotal > 0) {
        lines.push({ accountCode: '2100', accountName: 'Output CGST', debit: 0, credit: invoice.cgstTotal });
      }
      if (invoice.sgstTotal > 0) {
        lines.push({ accountCode: '2101', accountName: 'Output SGST', debit: 0, credit: invoice.sgstTotal });
      }
      if (invoice.igstTotal > 0) {
        lines.push({ accountCode: '2102', accountName: 'Output IGST', debit: 0, credit: invoice.igstTotal });
      }
    } else {
      const revDebit = round2(invoice.taxableTotal + (invoice.roundOff || 0));
      if (revDebit > 0) {
        lines.push({ accountCode: '4001', accountName: 'Sales Revenue', debit: revDebit, credit: 0 });
      }
      if (invoice.cgstTotal > 0) {
        lines.push({ accountCode: '2100', accountName: 'Output CGST', debit: invoice.cgstTotal, credit: 0 });
      }
      if (invoice.sgstTotal > 0) {
        lines.push({ accountCode: '2101', accountName: 'Output SGST', debit: invoice.sgstTotal, credit: 0 });
      }
      if (invoice.igstTotal > 0) {
        lines.push({ accountCode: '2102', accountName: 'Output IGST', debit: invoice.igstTotal, credit: 0 });
      }
      if (invoice.grandTotal > 0) {
        lines.push({ accountCode: '1100', accountName: 'Accounts Receivable', debit: 0, credit: invoice.grandTotal });
      }
    }

    const totalDebit = round2(lines.reduce((s, l) => s + l.debit, 0));
    const totalCredit = round2(lines.reduce((s, l) => s + l.credit, 0));
    // Rebalance tiny rounding difference (<= 1.00) on Sales Revenue
    if (lines.length >= 2 && Math.abs(totalDebit - totalCredit) > 0) {
      const revLine = lines.find((l) => l.accountCode === '4001');
      if (revLine) {
        if (!isCreditNote) revLine.credit = round2(revLine.credit + (totalDebit - totalCredit));
        else revLine.debit = round2(revLine.debit + (totalCredit - totalDebit));
      }
    }
    const finalDebit = round2(lines.reduce((s, l) => s + l.debit, 0));
    const finalCredit = round2(lines.reduce((s, l) => s + l.credit, 0));

    if (finalDebit > 0 && Math.abs(finalDebit - finalCredit) < 0.02) {
      batch.set(doc(db, 'journal_entries', generateId('je')), {
        entryNo: `JE-${invoice.invoiceNo}`,
        entryDate: invoice.invoiceDate,
        financialYear: invoice.financialYear || settings?.financialYear || '',
        voucherType: 'sales',
        referenceNo: invoice.invoiceNo,
        narration: `${isCreditNote ? 'Credit Note' : 'Sales Invoice'} ${invoice.invoiceNo} — ${invoice.customerName}`,
        lines,
        totalDebit: finalDebit,
        totalCredit: finalCredit,
        createdBy: actor.uid,
        createdAt: serverTimestamp(),
      });
    }
  }

  // 6. Audit Log
  batch.set(doc(db, 'audit_logs', generateId('aud')), {
    action: `CREATE_${invoice.docType.toUpperCase()}`,
    entityType: 'sales_invoice',
    entityId: id,
    summary: `Created ${invoice.docType} ${invoice.invoiceNo} for ${invoice.customerName} (₹${invoice.grandTotal.toFixed(2)})`,
    actorUid: actor.uid,
    actorEmail: actor.email,
    actorRole: actor.role,
    createdAt: serverTimestamp(),
  });

  try {
    await batch.commit();
    return id;
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `sales_invoices/${id}`);
  }
}

export async function cancelSalesInvoiceAtomic(
  invoice: SalesInvoice,
  reason: string,
  products: Product[],
  profile: UserProfile
): Promise<void> {
  const actor = actorInfo(profile);
  const batch = writeBatch(db);

  batch.update(doc(db, 'sales_invoices', invoice.id), {
    status: 'cancelled',
    cancelReason: reason.slice(0, 300),
    balanceDue: 0,
    updatedAt: serverTimestamp(),
  });

  if (invoice.docType === 'tax_invoice' || invoice.docType === 'bill_of_supply' || invoice.docType === 'export') {
    for (const item of invoice.items || []) {
      if (!item.productId) continue;
      const prod = products.find((p) => p.id === item.productId);
      if (!prod || prod.itemType !== 'product') continue;
      const newQty = round2(prod.stockQty + item.qty);
      batch.update(doc(db, 'products', prod.id), {
        stockQty: newQty,
        updatedAt: serverTimestamp(),
      });
      batch.set(doc(db, 'stock_movements', generateId('mv')), {
        productId: prod.id,
        productName: prod.name,
        movementType: 'adjustment',
        qtyChange: item.qty,
        previousQty: prod.stockQty,
        newQty,
        warehouse: prod.warehouse || 'Main Warehouse',
        referenceType: 'cancel_invoice',
        referenceNo: invoice.invoiceNo,
        reason: `Reversed due to invoice cancellation: ${reason}`.slice(0, 300),
        createdBy: actor.uid,
        createdAt: serverTimestamp(),
      });
    }

    if (invoice.customerId && invoice.balanceDue > 0) {
      batch.update(doc(db, 'customers', invoice.customerId), {
        outstandingBalance: increment(-round2(invoice.balanceDue)),
        updatedAt: serverTimestamp(),
      });
    }
  }

  batch.set(doc(db, 'audit_logs', generateId('aud')), {
    action: 'CANCEL_INVOICE',
    entityType: 'sales_invoice',
    entityId: invoice.id,
    summary: `Cancelled ${invoice.invoiceNo}. Reason: ${reason}`.slice(0, 400),
    actorUid: actor.uid,
    actorEmail: actor.email,
    actorRole: actor.role,
    createdAt: serverTimestamp(),
  });

  try {
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `sales_invoices/${invoice.id}`);
  }
}

export async function createPurchaseDocumentAtomic(params: {
  purchase: Omit<PurchaseInvoice, 'id' | 'createdBy' | 'createdAt' | 'updatedAt'>;
  products: Product[];
  profile: UserProfile;
  settings: BusinessSettings | null;
}): Promise<string> {
  const { purchase, products, profile, settings } = params;
  const actor = actorInfo(profile);
  const id = generateId('pinv');
  const affectsStockAndLedger =
    purchase.docType === 'purchase_invoice' ||
    purchase.docType === 'grn' ||
    purchase.docType === 'purchase_return';
  const isReturn = purchase.docType === 'purchase_return';

  const batch = writeBatch(db);
  batch.set(
    doc(db, 'purchase_invoices', id),
    clean({
      ...purchase,
      createdBy: actor.uid,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    })
  );

  if (settings) {
    const seqField = purchase.docType === 'po' ? 'nextPoSeq' : 'nextPurchaseSeq';
    batch.update(doc(db, 'settings', 'business'), {
      [seqField]: increment(1),
      updatedAt: serverTimestamp(),
    });
  }

  if (affectsStockAndLedger) {
    for (const item of purchase.items) {
      if (!item.productId) continue;
      const prod = products.find((p) => p.id === item.productId);
      if (!prod || prod.itemType !== 'product') continue;
      const delta = isReturn ? -item.qty : item.qty;
      const newQty = round2(Math.max(0, prod.stockQty + delta));
      batch.update(doc(db, 'products', prod.id), {
        stockQty: newQty,
        updatedAt: serverTimestamp(),
      });
      batch.set(doc(db, 'stock_movements', generateId('mv')), {
        productId: prod.id,
        productName: prod.name,
        movementType: isReturn ? 'purchase_return' : 'purchase',
        qtyChange: delta,
        previousQty: prod.stockQty,
        newQty,
        warehouse: prod.warehouse || 'Main Warehouse',
        referenceType: purchase.docType,
        referenceNo: purchase.docNo,
        reason: isReturn ? `Purchase return ${purchase.docNo}` : `Purchased via ${purchase.docNo}`,
        createdBy: actor.uid,
        createdAt: serverTimestamp(),
      });
    }
  }

  if (purchase.docType === 'purchase_invoice' || purchase.docType === 'purchase_return') {
    if (purchase.supplierId) {
      const payDelta = isReturn ? -purchase.grandTotal : purchase.balanceDue;
      batch.update(doc(db, 'suppliers', purchase.supplierId), {
        outstandingPayable: increment(round2(payDelta)),
        updatedAt: serverTimestamp(),
      });
    }

    const lines: JournalLine[] = [];
    const costBase = round2(
      purchase.taxableTotal + (purchase.freightCharges || 0) + (purchase.otherCharges || 0) + (purchase.roundOff || 0)
    );
    if (!isReturn) {
      if (costBase > 0) lines.push({ accountCode: '5001', accountName: 'Purchase & COGS', debit: costBase, credit: 0 });
      if (purchase.cgstTotal > 0) lines.push({ accountCode: '1300', accountName: 'Input CGST', debit: purchase.cgstTotal, credit: 0 });
      if (purchase.sgstTotal > 0) lines.push({ accountCode: '1301', accountName: 'Input SGST', debit: purchase.sgstTotal, credit: 0 });
      if (purchase.igstTotal > 0) lines.push({ accountCode: '1302', accountName: 'Input IGST', debit: purchase.igstTotal, credit: 0 });
      if (purchase.grandTotal > 0) lines.push({ accountCode: '2001', accountName: 'Accounts Payable', debit: 0, credit: purchase.grandTotal });
    } else {
      if (purchase.grandTotal > 0) lines.push({ accountCode: '2001', accountName: 'Accounts Payable', debit: purchase.grandTotal, credit: 0 });
      if (costBase > 0) lines.push({ accountCode: '5001', accountName: 'Purchase & COGS', debit: 0, credit: costBase });
      if (purchase.cgstTotal > 0) lines.push({ accountCode: '1300', accountName: 'Input CGST', debit: 0, credit: purchase.cgstTotal });
      if (purchase.sgstTotal > 0) lines.push({ accountCode: '1301', accountName: 'Input SGST', debit: 0, credit: purchase.sgstTotal });
      if (purchase.igstTotal > 0) lines.push({ accountCode: '1302', accountName: 'Input IGST', debit: 0, credit: purchase.igstTotal });
    }

    const totalD = round2(lines.reduce((s, l) => s + l.debit, 0));
    const totalC = round2(lines.reduce((s, l) => s + l.credit, 0));
    if (lines.length >= 2 && Math.abs(totalD - totalC) > 0) {
      const cogs = lines.find((l) => l.accountCode === '5001');
      if (cogs) {
        if (!isReturn) cogs.debit = round2(cogs.debit + (totalC - totalD));
        else cogs.credit = round2(cogs.credit + (totalD - totalC));
      }
    }
    const fD = round2(lines.reduce((s, l) => s + l.debit, 0));
    const fC = round2(lines.reduce((s, l) => s + l.credit, 0));
    if (fD > 0 && Math.abs(fD - fC) < 0.02) {
      batch.set(doc(db, 'journal_entries', generateId('je')), {
        entryNo: `JE-${purchase.docNo}`,
        entryDate: purchase.docDate,
        financialYear: purchase.financialYear || settings?.financialYear || '',
        voucherType: 'purchase',
        referenceNo: purchase.docNo,
        narration: `${isReturn ? 'Purchase Return' : 'Purchase Invoice'} ${purchase.docNo} — ${purchase.supplierName}`,
        lines,
        totalDebit: fD,
        totalCredit: fC,
        createdBy: actor.uid,
        createdAt: serverTimestamp(),
      });
    }
  }

  batch.set(doc(db, 'audit_logs', generateId('aud')), {
    action: `CREATE_${purchase.docType.toUpperCase()}`,
    entityType: 'purchase_invoice',
    entityId: id,
    summary: `Created ${purchase.docType} ${purchase.docNo} for ${purchase.supplierName} (₹${purchase.grandTotal.toFixed(2)})`,
    actorUid: actor.uid,
    actorEmail: actor.email,
    actorRole: actor.role,
    createdAt: serverTimestamp(),
  });

  try {
    await batch.commit();
    return id;
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `purchase_invoices/${id}`);
  }
}

export async function recordPaymentAtomic(params: {
  payment: Omit<PaymentRecord, 'id' | 'createdBy' | 'createdAt'>;
  profile: UserProfile;
  linkedSalesInvoice?: SalesInvoice | null;
  linkedPurchaseInvoice?: PurchaseInvoice | null;
  settings: BusinessSettings | null;
}): Promise<string> {
  const { payment, profile, linkedSalesInvoice, linkedPurchaseInvoice, settings } = params;
  const actor = actorInfo(profile);
  const id = generateId('pay');
  const batch = writeBatch(db);

  batch.set(
    doc(db, 'payments', id),
    clean({
      ...payment,
      createdBy: actor.uid,
      createdAt: serverTimestamp(),
    })
  );

  if (settings) {
    batch.update(doc(db, 'settings', 'business'), {
      nextReceiptSeq: increment(1),
      updatedAt: serverTimestamp(),
    });
  }

  const isCash = payment.paymentMode === 'cash';
  const cashBankCode = isCash ? '1001' : '1002';
  const cashBankName = isCash ? 'Cash in Hand' : 'Bank Account — Primary';

  if (payment.paymentType === 'receipt') {
    if (linkedSalesInvoice) {
      const newPaid = round2(linkedSalesInvoice.paidAmount + payment.amount);
      const newBal = round2(Math.max(0, linkedSalesInvoice.grandTotal - newPaid));
      batch.update(doc(db, 'sales_invoices', linkedSalesInvoice.id), {
        paidAmount: newPaid,
        balanceDue: newBal,
        status: newBal <= 0.01 ? 'paid' : 'partially_paid',
        updatedAt: serverTimestamp(),
      });
    }
    if (payment.partyId && payment.partyType === 'customer') {
      batch.update(doc(db, 'customers', payment.partyId), {
        outstandingBalance: increment(-round2(payment.amount)),
        updatedAt: serverTimestamp(),
      });
    }
    batch.set(doc(db, 'journal_entries', generateId('je')), {
      entryNo: `JE-${payment.voucherNo}`,
      entryDate: payment.paymentDate,
      financialYear: settings?.financialYear || '',
      voucherType: 'receipt',
      referenceNo: payment.voucherNo,
      narration: `Receipt from ${payment.partyName} via ${payment.paymentMode.toUpperCase()}`,
      lines: [
        { accountCode: cashBankCode, accountName: cashBankName, debit: payment.amount, credit: 0 },
        { accountCode: '1100', accountName: 'Accounts Receivable', debit: 0, credit: payment.amount },
      ],
      totalDebit: payment.amount,
      totalCredit: payment.amount,
      createdBy: actor.uid,
      createdAt: serverTimestamp(),
    });
  } else if (payment.paymentType === 'payment') {
    if (linkedPurchaseInvoice) {
      const newPaid = round2(linkedPurchaseInvoice.paidAmount + payment.amount);
      const newBal = round2(Math.max(0, linkedPurchaseInvoice.grandTotal - newPaid));
      batch.update(doc(db, 'purchase_invoices', linkedPurchaseInvoice.id), {
        paidAmount: newPaid,
        balanceDue: newBal,
        status: newBal <= 0.01 ? 'paid' : 'partially_paid',
        updatedAt: serverTimestamp(),
      });
    }
    if (payment.partyId && payment.partyType === 'supplier') {
      batch.update(doc(db, 'suppliers', payment.partyId), {
        outstandingPayable: increment(-round2(payment.amount)),
        updatedAt: serverTimestamp(),
      });
    }
    batch.set(doc(db, 'journal_entries', generateId('je')), {
      entryNo: `JE-${payment.voucherNo}`,
      entryDate: payment.paymentDate,
      financialYear: settings?.financialYear || '',
      voucherType: 'payment',
      referenceNo: payment.voucherNo,
      narration: `Payment to ${payment.partyName} via ${payment.paymentMode.toUpperCase()}`,
      lines: [
        { accountCode: '2001', accountName: 'Accounts Payable', debit: payment.amount, credit: 0 },
        { accountCode: cashBankCode, accountName: cashBankName, debit: 0, credit: payment.amount },
      ],
      totalDebit: payment.amount,
      totalCredit: payment.amount,
      createdBy: actor.uid,
      createdAt: serverTimestamp(),
    });
  } else {
    // Contra transfer
    batch.set(doc(db, 'journal_entries', generateId('je')), {
      entryNo: `JE-${payment.voucherNo}`,
      entryDate: payment.paymentDate,
      financialYear: settings?.financialYear || '',
      voucherType: 'contra',
      referenceNo: payment.voucherNo,
      narration: `Contra transfer: ${payment.notes || payment.partyName}`,
      lines: [
        { accountCode: '1002', accountName: 'Bank Account — Primary', debit: payment.amount, credit: 0 },
        { accountCode: '1001', accountName: 'Cash in Hand', debit: 0, credit: payment.amount },
      ],
      totalDebit: payment.amount,
      totalCredit: payment.amount,
      createdBy: actor.uid,
      createdAt: serverTimestamp(),
    });
  }

  batch.set(doc(db, 'audit_logs', generateId('aud')), {
    action: `RECORD_${payment.paymentType.toUpperCase()}`,
    entityType: 'payment',
    entityId: id,
    summary: `${payment.paymentType} ${payment.voucherNo} · ${payment.partyName} · ₹${payment.amount.toFixed(2)}`,
    actorUid: actor.uid,
    actorEmail: actor.email,
    actorRole: actor.role,
    createdAt: serverTimestamp(),
  });

  try {
    await batch.commit();
    return id;
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `payments/${id}`);
  }
}

export async function recordStockMovementAtomic(params: {
  product: Product;
  movementType: StockMovementType;
  qty: number;
  warehouse: string;
  referenceNo?: string;
  reason: string;
  serialNumbers?: string[];
  allowNegative?: boolean;
  profile: UserProfile;
}): Promise<void> {
  const { product, movementType, qty, warehouse, referenceNo, reason, serialNumbers, allowNegative, profile } = params;
  const actor = actorInfo(profile);
  const decreaseTypes: StockMovementType[] = ['stock_out', 'sale', 'purchase_return', 'damaged'];
  const delta = decreaseTypes.includes(movementType) ? -Math.abs(qty) : movementType === 'adjustment' ? qty : Math.abs(qty);
  const newQty = round2(product.stockQty + delta);

  if (newQty < 0 && !allowNegative) {
    throw new Error(`Stock cannot go negative for ${product.name} (available ${product.stockQty}, change ${delta}).`);
  }

  const batch = writeBatch(db);
  batch.update(doc(db, 'products', product.id), {
    stockQty: newQty,
    updatedAt: serverTimestamp(),
  });
  batch.set(
    doc(db, 'stock_movements', generateId('mv')),
    clean({
      productId: product.id,
      productName: product.name,
      movementType,
      qtyChange: delta,
      previousQty: product.stockQty,
      newQty,
      warehouse,
      referenceType: 'manual',
      referenceNo: referenceNo || '',
      reason,
      serialNumbers: serialNumbers && serialNumbers.length ? serialNumbers.slice(0, 50) : [],
      createdBy: actor.uid,
      createdAt: serverTimestamp(),
    })
  );

  if (product.minStock !== undefined && newQty <= product.minStock) {
    batch.set(doc(db, 'notifications', generateId('ntf')), {
      type: 'low_stock',
      title: newQty <= 0 ? `Out of stock: ${product.name}` : `Low stock: ${product.name}`,
      message: `${product.name} stock updated to ${newQty} ${product.unit || 'Nos'} (min ${product.minStock}).`,
      severity: newQty <= 0 ? 'critical' : 'warning',
      read: false,
      targetModule: 'inventory',
      referenceId: product.id,
      createdAt: serverTimestamp(),
    });
  }

  batch.set(doc(db, 'audit_logs', generateId('aud')), {
    action: `STOCK_${movementType.toUpperCase()}`,
    entityType: 'product',
    entityId: product.id,
    summary: `${movementType} for ${product.name}: ${delta >= 0 ? '+' : ''}${delta} (new qty ${newQty})`,
    actorUid: actor.uid,
    actorEmail: actor.email,
    actorRole: actor.role,
    createdAt: serverTimestamp(),
  });

  try {
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `products/${product.id}`);
  }
}

export async function approveExpenseAtomic(
  expense: ExpenseRecord,
  newStatus: 'approved' | 'rejected',
  profile: UserProfile
): Promise<void> {
  const actor = actorInfo(profile);
  const batch = writeBatch(db);

  batch.update(doc(db, 'expenses', expense.id), {
    status: newStatus,
    updatedAt: serverTimestamp(),
  });

  if (newStatus === 'approved' && expense.totalAmount > 0) {
    const isCash = expense.paymentMode === 'cash';
    const baseAmt = round2((expense.amount ?? expense.totalAmount - (expense.gstAmount || 0)) || 0);
    const gstAmt = round2(expense.gstAmount || 0);
    const lines: JournalLine[] = [
      { accountCode: '5100', accountName: 'Operating Expenses', debit: baseAmt > 0 ? baseAmt : expense.totalAmount, credit: 0 },
    ];
    if (gstAmt > 0 && baseAmt > 0) {
      lines.push({ accountCode: '1300', accountName: 'Input CGST', debit: round2(gstAmt / 2), credit: 0 });
      lines.push({ accountCode: '1301', accountName: 'Input SGST', debit: round2(gstAmt - round2(gstAmt / 2)), credit: 0 });
    }
    lines.push({
      accountCode: isCash ? '1001' : '1002',
      accountName: isCash ? 'Cash in Hand' : 'Bank Account — Primary',
      debit: 0,
      credit: expense.totalAmount,
    });
    const td = round2(lines.reduce((s, l) => s + l.debit, 0));
    const tc = round2(lines.reduce((s, l) => s + l.credit, 0));
    batch.set(doc(db, 'journal_entries', generateId('je')), {
      entryNo: `JE-${expense.voucherNo}`,
      entryDate: expense.expenseDate,
      voucherType: 'expense',
      referenceNo: expense.voucherNo,
      narration: `Expense approved: ${expense.title} (${expense.category})`,
      lines,
      totalDebit: td,
      totalCredit: tc,
      createdBy: actor.uid,
      createdAt: serverTimestamp(),
    });
  }

  batch.set(doc(db, 'audit_logs', generateId('aud')), {
    action: `EXPENSE_${newStatus.toUpperCase()}`,
    entityType: 'expense',
    entityId: expense.id,
    summary: `${newStatus} expense ${expense.voucherNo} (${expense.title}) · ₹${expense.totalAmount.toFixed(2)}`,
    actorUid: actor.uid,
    actorEmail: actor.email,
    actorRole: actor.role,
    createdAt: serverTimestamp(),
  });

  try {
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `expenses/${expense.id}`);
  }
}

export async function payPayrollAtomic(
  slip: PayrollRecord,
  paymentMode: string,
  profile: UserProfile
): Promise<void> {
  const actor = actorInfo(profile);
  const batch = writeBatch(db);
  const paidDate = todayISO();

  batch.update(doc(db, 'payroll', slip.id), {
    status: 'paid',
    paymentMode,
    paidDate,
    updatedAt: serverTimestamp(),
  });

  const isCash = paymentMode === 'cash';
  batch.set(doc(db, 'journal_entries', generateId('je')), {
    entryNo: `JE-${slip.payrollNo}`,
    entryDate: paidDate,
    voucherType: 'payroll',
    referenceNo: slip.payrollNo,
    narration: `Salary paid to ${slip.employeeName} (${slip.month}/${slip.year})`,
    lines: [
      { accountCode: '5200', accountName: 'Salaries & Wages', debit: slip.netSalary, credit: 0 },
      {
        accountCode: isCash ? '1001' : '1002',
        accountName: isCash ? 'Cash in Hand' : 'Bank Account — Primary',
        debit: 0,
        credit: slip.netSalary,
      },
    ],
    totalDebit: slip.netSalary,
    totalCredit: slip.netSalary,
    createdBy: actor.uid,
    createdAt: serverTimestamp(),
  });

  batch.set(doc(db, 'audit_logs', generateId('aud')), {
    action: 'PAY_PAYROLL',
    entityType: 'payroll',
    entityId: slip.id,
    summary: `Paid salary ${slip.payrollNo} to ${slip.employeeName} · ₹${slip.netSalary.toFixed(2)}`,
    actorUid: actor.uid,
    actorEmail: actor.email,
    actorRole: actor.role,
    createdAt: serverTimestamp(),
  });

  try {
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `payroll/${slip.id}`);
  }
}

export async function exportFullBackupJSON(): Promise<Record<string, unknown>> {
  const cols = [
    'settings',
    'warehouses',
    'products',
    'stock_movements',
    'customers',
    'suppliers',
    'sales_invoices',
    'purchase_invoices',
    'payments',
    'expenses',
    'accounts',
    'journal_entries',
    'employees',
    'attendance',
    'payroll',
    'documents',
    'notifications',
    'audit_logs',
  ];
  const backup: Record<string, unknown[]> = {};
  for (const colName of cols) {
    try {
      const snap = await getDocs(collection(db, colName));
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      backup[colName] = snap.docs.map((d) => ({ _id: d.id, ...(d.data() as Record<string, any>) }));
    } catch {
      backup[colName] = [];
    }
  }
  return {
    app: `${DEFAULT_BUSINESS_SETTINGS.companyName} ERP`,
    exportedAt: new Date().toISOString(),
    exportedBy: auth.currentUser?.email || '',
    collections: backup,
  };
}

export async function restoreBackupJSON(
  payload: { collections?: Record<string, Array<{ _id: string; [k: string]: unknown }>> },
  profile: UserProfile
): Promise<number> {
  if (profile.role !== 'owner') {
    throw new Error('Only the business Owner can restore a database backup.');
  }
  if (!payload?.collections) {
    throw new Error('Invalid backup file format.');
  }
  const restorable = ['settings', 'warehouses', 'products', 'customers', 'suppliers', 'accounts', 'employees'];
  let restoredCount = 0;

  for (const colName of restorable) {
    const docsList = payload.collections[colName];
    if (!Array.isArray(docsList) || docsList.length === 0) continue;
    const chunk = docsList.slice(0, 200);
    const batch = writeBatch(db);
    for (const item of chunk) {
      if (!item._id) continue;
      const { _id, ...rest } = item;
      const sanitized: Record<string, unknown> = { ...rest };
      if ('createdAt' in sanitized) sanitized.createdAt = serverTimestamp();
      if ('updatedAt' in sanitized) sanitized.updatedAt = serverTimestamp();
      batch.set(doc(db, colName, String(_id)), sanitized);
      restoredCount++;
    }
    await batch.commit();
  }

  await logAudit('RESTORE_BACKUP', 'system', 'backup', `Restored ${restoredCount} records from backup JSON`, profile);
  return restoredCount;
}

export async function markNotificationRead(id: string): Promise<void> {
  try {
    await updateDoc(doc(db, 'notifications', id), { read: true });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `notifications/${id}`);
  }
}

export async function syncPublicStoreConfig(config: Partial<PublicStoreConfig>): Promise<void> {
  try {
    await setDoc(
      doc(db, 'public_store', 'config'),
      clean({
        companyName: (config.companyName || DEFAULT_BUSINESS_SETTINGS.companyName).slice(0, 160),
        tagline: (config.tagline ?? DEFAULT_BUSINESS_SETTINGS.tagline ?? '').slice(0, 120),
        specialty: (config.specialty ?? DEFAULT_BUSINESS_SETTINGS.specialty ?? '').slice(0, 300),
        contactPerson: (config.contactPerson ?? DEFAULT_BUSINESS_SETTINGS.contactPerson ?? '').slice(0, 100),
        phone: (config.phone ?? DEFAULT_BUSINESS_SETTINGS.phone).slice(0, 40),
        address: (config.address ?? DEFAULT_BUSINESS_SETTINGS.address).slice(0, 400),
        city: (config.city ?? DEFAULT_BUSINESS_SETTINGS.city).slice(0, 80),
        state: (config.state ?? DEFAULT_BUSINESS_SETTINGS.state).slice(0, 80),
        pincode: (config.pincode ?? DEFAULT_BUSINESS_SETTINGS.pincode).slice(0, 12),
        storeEnabled: config.storeEnabled ?? true,
        deliveryCharge: Number(config.deliveryCharge ?? 199),
        freeDeliveryAbove: Number(config.freeDeliveryAbove ?? 2999),
        whatsappEnabled: config.whatsappEnabled ?? true,
        updatedAt: serverTimestamp(),
      })
    );
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, 'public_store/config');
  }
}

export async function syncPublicProduct(product: Pick<Product, 'id' | 'name' | 'sku' | 'itemType' | 'category' | 'brand' | 'modelNumber' | 'description' | 'hsnCode' | 'gstRate' | 'sellingPrice' | 'mrp' | 'unit' | 'warrantyMonths' | 'stockQty' | 'status'>): Promise<void> {
  try {
    const pubData: Omit<PublicProduct, 'id' | 'updatedAt'> = {
      name: product.name.slice(0, 160),
      sku: product.sku.slice(0, 64),
      itemType: product.itemType,
      category: (product.category || 'Interior Accessories').slice(0, 80),
      brand: (product.brand || '').slice(0, 80),
      modelNumber: (product.modelNumber || '').slice(0, 80),
      description: (product.description || '').slice(0, 600),
      hsnCode: (product.hsnCode || '').slice(0, 20),
      gstRate: Number(product.gstRate || 0),
      sellingPrice: Math.max(0, Number(product.sellingPrice || 0)),
      mrp: Number(product.mrp || product.sellingPrice || 0),
      unit: (product.unit || 'Nos').slice(0, 24),
      warrantyMonths: Number(product.warrantyMonths || 0),
      stockQty: Number(product.stockQty || 0),
      inStock: product.itemType === 'service' || Number(product.stockQty || 0) > 0,
      status: product.status,
    };
    await setDoc(doc(db, 'public_catalog', product.id), {
      ...pubData,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `public_catalog/${product.id}`);
  }
}

export async function syncAllProductsToPublicCatalog(products: Product[]): Promise<number> {
  if (!products.length) return 0;
  const batch = writeBatch(db);
  let count = 0;
  for (const p of products.slice(0, 200)) {
    batch.set(doc(db, 'public_catalog', p.id), {
      name: p.name.slice(0, 160),
      sku: p.sku.slice(0, 64),
      itemType: p.itemType,
      category: (p.category || 'Interior Accessories').slice(0, 80),
      brand: (p.brand || '').slice(0, 80),
      modelNumber: (p.modelNumber || '').slice(0, 80),
      description: (p.description || '').slice(0, 600),
      hsnCode: (p.hsnCode || '').slice(0, 20),
      gstRate: Number(p.gstRate || 0),
      sellingPrice: Math.max(0, Number(p.sellingPrice || 0)),
      mrp: Number(p.mrp || p.sellingPrice || 0),
      unit: (p.unit || 'Nos').slice(0, 24),
      warrantyMonths: Number(p.warrantyMonths || 0),
      stockQty: Number(p.stockQty || 0),
      inStock: p.itemType === 'service' || Number(p.stockQty || 0) > 0,
      status: p.status,
      updatedAt: serverTimestamp(),
    });
    count++;
  }
  await batch.commit();
  return count;
}

export async function seedStarterCarCatalog(profile: UserProfile): Promise<number> {
  const actor = actorInfo(profile);
  const starterItems = [
    { sku: 'SCA-SC-001', name: 'Nappa Leatherette Custom Seat Cover Set', itemType: 'product' as const, category: 'Car Seat Covers', brand: 'Autoform', hsnCode: '9401', gstRate: 18, purchasePrice: 5200, sellingPrice: 7499, mrp: 8999, unit: 'Set', stockQty: 12, minStock: 3, warrantyMonths: 24, description: 'Full bucket-fit perforated leatherette seat covers with double stitching for hatchback & SUV models.' },
    { sku: 'SCA-FM-002', name: '7D Waterproof Luxury Floor Mats', itemType: 'product' as const, category: 'Floor Lamination & Mats', brand: 'GFX', hsnCode: '8708', gstRate: 28, purchasePrice: 2800, sellingPrice: 4199, mrp: 5499, unit: 'Set', stockQty: 15, minStock: 4, warrantyMonths: 12, description: 'Custom-cut dual-layer 7D floor mats with detachable grass coil carpets and anti-slip backing.' },
    { sku: 'SCA-LD-003', name: 'H4/H7 130W LED Headlight Bulbs (Pair)', itemType: 'product' as const, category: 'LED Lights & Headlamps', brand: 'Osram', hsnCode: '8512', gstRate: 18, purchasePrice: 2100, sellingPrice: 3299, mrp: 4299, unit: 'Set', stockQty: 20, minStock: 5, warrantyMonths: 18, description: '6000K pure white high-throw LED headlamp pair with plug-and-play Canbus cooling fan.' },
    { sku: 'SCA-AU-004', name: '9-Inch Android CarPlay / Auto Stereo', itemType: 'product' as const, category: 'Audio Systems & Stereos', brand: 'Blaupunkt', hsnCode: '8527', gstRate: 28, purchasePrice: 9500, sellingPrice: 13499, mrp: 16999, unit: 'Nos', stockQty: 8, minStock: 2, warrantyMonths: 12, description: '4GB RAM / 64GB ROM IPS capacitive touch screen with wireless Apple CarPlay & Android Auto.' },
    { sku: 'SCA-SP-005', name: '6.5" Component Door Speakers (Pair)', itemType: 'product' as const, category: 'Speakers & Subwoofers', brand: 'JBL', hsnCode: '8518', gstRate: 18, purchasePrice: 3400, sellingPrice: 4999, mrp: 6200, unit: 'Set', stockQty: 14, minStock: 3, warrantyMonths: 12, description: 'Crisp high-sensitivity coaxial/component speaker pair with separate tweeters and crossovers.' },
    { sku: 'SCA-DC-006', name: 'Dual Channel 4K Front + Rear Dashcam', itemType: 'product' as const, category: 'Dashcams & Reverse Cameras', brand: '70mai', hsnCode: '8525', gstRate: 18, purchasePrice: 6800, sellingPrice: 9499, mrp: 11999, unit: 'Nos', stockQty: 10, minStock: 2, warrantyMonths: 12, description: 'Sony STARVIS night-vision dash camera with built-in GPS, Wi-Fi app, and loop recording.' },
    { sku: 'SCA-RC-007', name: 'HD AHD Reverse Parking Camera', itemType: 'product' as const, category: 'Dashcams & Reverse Cameras', brand: 'Pioneer', hsnCode: '8525', gstRate: 18, purchasePrice: 1100, sellingPrice: 1899, mrp: 2499, unit: 'Nos', stockQty: 18, minStock: 4, warrantyMonths: 12, description: '170° wide-angle waterproof night-vision reverse camera with dynamic parking guidelines.' },
    { sku: 'SCA-CP-008', name: 'Car Ceramic Gloss Polish & Care Kit', itemType: 'product' as const, category: 'Car Care Products', brand: 'Meguiars', hsnCode: '3405', gstRate: 18, purchasePrice: 1350, sellingPrice: 2150, mrp: 2650, unit: 'Set', stockQty: 16, minStock: 4, warrantyMonths: 0, description: 'Complete exterior wash, rubbing compound, ceramic wax sealant, dashboard dresser, and microfiber cloths.' },
    { sku: 'SCA-FL-009', name: 'Full Cabin Floor Lamination Service', itemType: 'service' as const, category: 'Floor Lamination & Mats', brand: 'Shree Custom', hsnCode: '9987', gstRate: 18, purchasePrice: 1200, sellingPrice: 2499, mrp: 3200, unit: 'Service', stockQty: 0, minStock: 0, warrantyMonths: 12, description: 'Edge-to-edge waterproof PVC carpet lamination installed professionally at our Vashi shop.' },
    { sku: 'SCA-DT-010', name: '3-Step Car Rubbing & Polishing Package', itemType: 'service' as const, category: 'Car Polishing & Detailing', brand: 'Shree Studio', hsnCode: '9987', gstRate: 18, purchasePrice: 1500, sellingPrice: 3499, mrp: 4500, unit: 'Service', stockQty: 0, minStock: 0, warrantyMonths: 6, description: 'Paint correction, swirl removal, machine polishing, and interior deep vacuum detailing.' },
  ];

  const batch = writeBatch(db);
  for (const item of starterItems) {
    const id = `prd_${item.sku.toLowerCase().replace(/[^a-z0-9]/g, '_')}`;
    batch.set(doc(db, 'products', id), {
      ...item,
      status: 'active',
      serialTracking: false,
      warehouse: 'Main Shop & Store',
      createdBy: actor.uid,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    batch.set(doc(db, 'public_catalog', id), {
      name: item.name,
      sku: item.sku,
      itemType: item.itemType,
      category: item.category,
      brand: item.brand,
      description: item.description,
      hsnCode: item.hsnCode,
      gstRate: item.gstRate,
      sellingPrice: item.sellingPrice,
      mrp: item.mrp,
      unit: item.unit,
      warrantyMonths: item.warrantyMonths,
      stockQty: item.stockQty,
      inStock: item.itemType === 'service' || item.stockQty > 0,
      status: 'active',
      updatedAt: serverTimestamp(),
    });
  }
  await batch.commit();
  await logAudit('SEED_CATALOG', 'products', 'starter_catalog', `Loaded ${starterItems.length} starter Car Accessories items for Online Shop & ERP`, profile);
  return starterItems.length;
}

export async function placePublicStoreOrder(
  order: Omit<StoreOrder, 'id' | 'orderNo' | 'status' | 'paymentStatus' | 'createdAt' | 'updatedAt'>
): Promise<string> {
  const datePart = todayISO().replace(/-/g, '');
  const randPart = String(Math.floor(1000 + Math.random() * 9000));
  const orderNo = `ORD-${datePart}-${randPart}`;

  try {
    await setDoc(
      doc(db, 'store_orders', orderNo),
      clean({
        ...order,
        orderNo,
        status: 'pending',
        paymentStatus: 'unpaid',
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      })
    );
    return orderNo;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, `store_orders/${orderNo}`);
  }
}

export async function updateStoreOrderStatus(
  orderId: string,
  updates: Partial<Pick<StoreOrder, 'status' | 'paymentStatus' | 'linkedInvoiceNo' | 'notes'>>,
  profile: UserProfile
): Promise<void> {
  try {
    await updateDoc(doc(db, 'store_orders', orderId), clean({
      ...updates,
      updatedAt: serverTimestamp(),
    }));
    await logAudit('UPDATE_STORE_ORDER', 'store_order', orderId, `Updated order ${orderId} (${JSON.stringify(updates)})`, profile);
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `store_orders/${orderId}`);
  }
}

export async function checkCollectionCount(colName: string): Promise<number> {
  try {
    const snap = await getDocs(collection(db, colName));
    return snap.size;
  } catch {
    return 0;
  }
}

export { limit };

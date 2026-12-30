import { useEffect, useMemo, useState } from 'react';
import {
  Plus,
  Download,
  Printer,
  Share2,
  Mail,
  Ban,
  Trash2,
  ArrowRightLeft,
  CreditCard,
  Search,
} from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import { useErpData } from '../contexts/ErpDataContext';
import {
  cancelSalesInvoiceAtomic,
  createSalesDocumentAtomic,
  recordPaymentAtomic,
} from '../lib/erpService';
import {
  buildWhatsAppLink,
  calculateInvoiceTotals,
  calculateLineItem,
  docTypeLabel,
  downloadCSV,
  formatDateIN,
  formatINR,
  round2,
  todayISO,
} from '../lib/indianFormat';
import { generateInvoicePDF } from '../lib/pdfGenerator';
import {
  DEFAULT_BUSINESS_SETTINGS,
  INDIAN_STATES,
  type InvoiceLineItem,
  type SalesDocType,
  type SalesInvoice,
  type SupplyType,
} from '../lib/types';
import {
  btnDanger,
  btnPrimary,
  btnSecondary,
  EmptyState,
  Field,
  inputCls,
  Modal,
  PageHeader,
  StatusText,
  TableShell,
} from '../components/ui/Primitives';

interface DraftLine {
  productId: string;
  name: string;
  hsnCode: string;
  qty: number;
  unit: string;
  rate: number;
  discountPct: number;
  gstRate: number;
  serialNo: string;
}

const emptyLine = (): DraftLine => ({
  productId: '',
  name: '',
  hsnCode: '8512',
  qty: 1,
  unit: 'Nos',
  rate: 0,
  discountPct: 0,
  gstRate: 18,
  serialNo: '',
});

export function BillingSalesModule({
  mode,
  fy,
  openCreateSignal,
  onClearCreateSignal,
  notify,
}: {
  mode: 'billing' | 'sales' | 'quotations';
  fy: string;
  openCreateSignal?: SalesDocType | null;
  onClearCreateSignal?: () => void;
  notify: (type: 'success' | 'error', msg: string) => void;
}) {
  const { profile, isOwnerOrManager } = useAuth();
  const { salesInvoices, customers, products, settings, refreshAll } = useErpData();

  const [search, setSearch] = useState('');
  const [typeFilter, setTypeFilter] = useState<string>('all');
  const [createOpen, setCreateOpen] = useState(false);
  const [saving, setSaving] = useState(false);
  const [viewInvoice, setViewInvoice] = useState<SalesInvoice | null>(null);
  const [cancelTarget, setCancelTarget] = useState<SalesInvoice | null>(null);
  const [cancelReason, setCancelReason] = useState('');
  const [payTarget, setPayTarget] = useState<SalesInvoice | null>(null);
  const [payAmount, setPayAmount] = useState('');
  const [payMode, setPayMode] = useState<'cash' | 'upi' | 'bank' | 'cheque' | 'online'>('upi');
  const [payRef, setPayRef] = useState('');

  // Form state
  const defaultDocType: SalesDocType = mode === 'quotations' ? 'quotation' : 'tax_invoice';
  const [docType, setDocType] = useState<SalesDocType>(openCreateSignal || defaultDocType);
  const [invoiceDate, setInvoiceDate] = useState(todayISO());
  const [dueDate, setDueDate] = useState('');
  const [customerId, setCustomerId] = useState('');
  const [customerName, setCustomerName] = useState('');
  const [vehicleNo, setVehicleNo] = useState('');
  const [customerGstin, setCustomerGstin] = useState('');
  const [customerAddress, setCustomerAddress] = useState('');
  const [customerPhone, setCustomerPhone] = useState('');
  const [customerEmail, setCustomerEmail] = useState('');
  const [customerState, setCustomerState] = useState(settings.state || 'Maharashtra');
  const [customerStateCode, setCustomerStateCode] = useState(settings.stateCode || '27');
  const [supplyType, setSupplyType] = useState<SupplyType>('intra');
  const [reverseCharge, setReverseCharge] = useState(false);
  const [allowNegativeStock, setAllowNegativeStock] = useState(false);
  const [paidNow, setPaidNow] = useState('0');
  const [paymentTerms, setPaymentTerms] = useState('');
  const [notes, setNotes] = useState('');
  const [lines, setLines] = useState<DraftLine[]>([emptyLine()]);

  useEffect(() => {
    if (openCreateSignal) {
      setDocType(openCreateSignal);
      setCreateOpen(true);
      onClearCreateSignal?.();
    }
  }, [openCreateSignal, onClearCreateSignal]);

  const nextNumberFor = (dt: SalesDocType): string => {
    const seq =
      dt === 'quotation'
        ? settings.nextQuotationSeq || 1
        : dt === 'delivery_challan'
          ? settings.nextChallanSeq || 1
          : dt === 'receipt'
            ? settings.nextReceiptSeq || 1
            : settings.nextInvoiceSeq || 1;
    const prefix =
      dt === 'quotation'
        ? settings.quotationPrefix || 'SCA/QT/'
        : dt === 'delivery_challan'
          ? settings.challanPrefix || 'SCA/DC/'
          : dt === 'proforma'
            ? 'SCA/PI/'
            : dt === 'credit_note'
              ? 'SCA/CN/'
              : dt === 'debit_note'
                ? 'SCA/DN/'
                : dt === 'sales_order'
                  ? 'SCA/SO/'
                  : dt === 'enquiry'
                    ? 'SCA/ENQ/'
                    : settings.invoicePrefix || 'SCA/INV/';
    const shortFy = fy.replace('-', '');
    return `${prefix}${shortFy}/${String(seq).padStart(4, '0')}`;
  };

  const [invoiceNo, setInvoiceNo] = useState(() => nextNumberFor(defaultDocType));

  const openNewDoc = (dt: SalesDocType) => {
    setDocType(dt);
    setInvoiceNo(nextNumberFor(dt));
    setInvoiceDate(todayISO());
    setDueDate('');
    setCustomerId('');
    setCustomerName('');
    setVehicleNo('');
    setCustomerGstin('');
    setCustomerAddress('');
    setCustomerPhone('');
    setCustomerEmail('');
    setCustomerState(settings.state || 'Maharashtra');
    setCustomerStateCode(settings.stateCode || '27');
    setSupplyType('intra');
    setReverseCharge(false);
    setPaidNow('0');
    setNotes('');
    setPaymentTerms(settings.terms || '');
    setLines([emptyLine()]);
    setCreateOpen(true);
  };

  const handleSelectCustomer = (id: string) => {
    setCustomerId(id);
    const c = customers.find((x) => x.id === id);
    if (!c) return;
    setCustomerName(c.businessName ? `${c.businessName} (${c.name})` : c.name);
    setCustomerGstin(c.gstin || '');
    setCustomerAddress(c.billingAddress || '');
    setCustomerPhone(c.whatsapp || c.mobile || '');
    setCustomerEmail(c.email || '');
    const st = c.state || settings.state || 'Maharashtra';
    const sc = c.stateCode || settings.stateCode || '27';
    setCustomerState(st);
    setCustomerStateCode(sc);
    setSupplyType(sc === (settings.stateCode || '27') ? 'intra' : 'inter');
  };

  const handleSelectProduct = (idx: number, prodId: string) => {
    const p = products.find((x) => x.id === prodId);
    setLines((prev) =>
      prev.map((ln, i) =>
        i === idx
          ? p
            ? {
                ...ln,
                productId: p.id,
                name: p.name,
                hsnCode: p.hsnCode || '',
                unit: p.unit || 'Nos',
                rate: p.sellingPrice,
                gstRate: p.gstRate,
              }
            : { ...ln, productId: '' }
          : ln
      )
    );
  };

  const calculatedLines: InvoiceLineItem[] = useMemo(
    () =>
      lines
        .filter((l) => l.name.trim())
        .map((l) => calculateLineItem(l, supplyType, reverseCharge)),
    [lines, supplyType, reverseCharge]
  );

  const totals = useMemo(() => calculateInvoiceTotals(calculatedLines), [calculatedLines]);

  const handleSave = async () => {
    if (!profile) return;
    if (!invoiceNo.trim()) {
      notify('error', 'Invoice number is required.');
      return;
    }
    // Duplicate invoice detection
    if (salesInvoices.some((i) => i.invoiceNo.toLowerCase() === invoiceNo.trim().toLowerCase())) {
      notify('error', `Duplicate invoice number detected: ${invoiceNo}. Every invoice must be unique.`);
      return;
    }
    if (!customerName.trim()) {
      notify('error', 'Customer name is required.');
      return;
    }
    if (calculatedLines.length === 0) {
      notify('error', 'Add at least one product or service line item.');
      return;
    }

    setSaving(true);
    try {
      const paid = Math.min(totals.grandTotal, Math.max(0, round2(Number(paidNow) || 0)));
      const balance = round2(Math.max(0, totals.grandTotal - paid));
      const status: SalesInvoice['status'] =
        docType === 'quotation' || docType === 'proforma' || docType === 'enquiry'
          ? 'draft'
          : balance <= 0.01 && totals.grandTotal > 0
            ? 'paid'
            : paid > 0
              ? 'partially_paid'
              : 'issued';

      await createSalesDocumentAtomic({
        invoice: {
          docType,
          invoiceNo: invoiceNo.trim(),
          invoiceDate,
          dueDate: dueDate || undefined,
          financialYear: fy,
          customerId: customerId || undefined,
          customerName: customerName.trim(),
          vehicleNo: vehicleNo.trim().toUpperCase() || undefined,
          customerGstin: customerGstin.trim() || undefined,
          customerAddress: customerAddress.trim() || undefined,
          customerPhone: customerPhone.trim() || undefined,
          customerEmail: customerEmail.trim() || undefined,
          customerState,
          customerStateCode,
          placeOfSupply: customerState,
          supplyType,
          reverseCharge,
          items: calculatedLines,
          subtotal: totals.subtotal,
          totalDiscount: totals.totalDiscount,
          taxableTotal: totals.taxableTotal,
          cgstTotal: totals.cgstTotal,
          sgstTotal: totals.sgstTotal,
          igstTotal: totals.igstTotal,
          cessTotal: totals.cessTotal,
          roundOff: totals.roundOff,
          grandTotal: totals.grandTotal,
          paidAmount: paid,
          balanceDue: balance,
          status,
          paymentTerms: paymentTerms.trim() || undefined,
          notes: notes.trim() || undefined,
          amountInWords: totals.amountInWords,
          salesperson: profile.displayName,
        },
        products,
        profile,
        settings,
        allowNegativeStock,
      });

      await refreshAll();
      setCreateOpen(false);
      notify('success', `${docTypeLabel(docType)} ${invoiceNo} saved. Stock & accounting updated atomically.`);
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'Failed to create document.');
    } finally {
      setSaving(false);
    }
  };

  const handleConvertQuotation = async (q: SalesInvoice) => {
    if (!profile) return;
    try {
      const invNo = nextNumberFor('tax_invoice');
      await createSalesDocumentAtomic({
        invoice: {
          ...q,
          docType: 'tax_invoice',
          invoiceNo: invNo,
          invoiceDate: todayISO(),
          paidAmount: 0,
          balanceDue: q.grandTotal,
          status: 'issued',
          notes: `Converted from quotation ${q.invoiceNo}`,
        },
        products,
        profile,
        settings,
        allowNegativeStock: true,
      });
      await refreshAll();
      notify('success', `Converted ${q.invoiceNo} to Tax Invoice ${invNo}.`);
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'Conversion failed.');
    }
  };

  const handleCancelInvoice = async () => {
    if (!cancelTarget || !profile || !cancelReason.trim()) {
      notify('error', 'Please enter a cancellation reason for the audit log.');
      return;
    }
    try {
      await cancelSalesInvoiceAtomic(cancelTarget, cancelReason.trim(), products, profile);
      await refreshAll();
      setCancelTarget(null);
      setCancelReason('');
      notify('success', `Invoice ${cancelTarget.invoiceNo} cancelled and stock/ledger reversed.`);
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'Cancellation failed.');
    }
  };

  const handleRecordPayment = async () => {
    if (!payTarget || !profile) return;
    const amt = round2(Number(payAmount));
    if (!amt || amt <= 0 || amt > payTarget.balanceDue + 0.01) {
      notify('error', `Enter a valid amount between ₹1 and ${formatINR(payTarget.balanceDue)}.`);
      return;
    }
    try {
      const voucherNo = `${settings.receiptPrefix || 'SCA/RCP/'}${String(settings.nextReceiptSeq || 1).padStart(4, '0')}`;
      await recordPaymentAtomic({
        payment: {
          voucherNo,
          paymentType: 'receipt',
          partyType: 'customer',
          partyId: payTarget.customerId,
          partyName: payTarget.customerName,
          invoiceId: payTarget.id,
          invoiceNo: payTarget.invoiceNo,
          amount: amt,
          paymentMode: payMode,
          referenceNo: payRef.trim() || undefined,
          paymentDate: todayISO(),
          notes: `Payment against ${payTarget.invoiceNo}`,
        },
        profile,
        linkedSalesInvoice: payTarget,
        settings,
      });
      await refreshAll();
      setPayTarget(null);
      setPayAmount('');
      setPayRef('');
      notify('success', `Receipt ${voucherNo} recorded for ${formatINR(amt)}.`);
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'Payment recording failed.');
    }
  };

  const filtered = useMemo(() => {
    return salesInvoices
      .filter((inv) => {
        if (mode === 'quotations') {
          if (!['quotation', 'proforma', 'enquiry'].includes(inv.docType)) return false;
        } else if (mode === 'billing') {
          if (!['tax_invoice', 'bill_of_supply', 'export', 'credit_note', 'debit_note', 'delivery_challan', 'receipt'].includes(inv.docType)) return false;
        }
        if (typeFilter !== 'all' && inv.docType !== typeFilter) return false;
        if (search.trim()) {
          const q = search.toLowerCase();
          return (
            inv.invoiceNo.toLowerCase().includes(q) ||
            inv.customerName.toLowerCase().includes(q) ||
            (inv.vehicleNo || '').toLowerCase().includes(q) ||
            (inv.customerGstin || '').toLowerCase().includes(q)
          );
        }
        return true;
      })
      .sort((a, b) => b.invoiceDate.localeCompare(a.invoiceDate));
  }, [salesInvoices, mode, typeFilter, search]);

  const title =
    mode === 'quotations'
      ? 'Quotations & Estimates'
      : mode === 'sales'
        ? 'Sales Pipeline & Documents'
        : 'GST Billing & Invoices';

  const subtitle =
    mode === 'quotations'
      ? 'Create GST estimates, share PDFs, and convert approved quotes to Tax Invoices'
      : mode === 'sales'
        ? 'Manage enquiries, quotations, sales orders, delivery challans, and invoices'
        : 'Tax Invoices, Bills of Supply, Exports, Credit/Debit Notes & Delivery Challans';

  return (
    <div className="space-y-5">
      <PageHeader
        title={title}
        subtitle={subtitle}
        actions={
          <>
            <button
              onClick={() =>
                downloadCSV(
                  `${(settings.companyName || DEFAULT_BUSINESS_SETTINGS.companyName).replace(/[^\w-]+/g, '_')}_${mode}_${todayISO()}`,
                  ['Doc Type', 'Number', 'Date', 'Customer', 'Vehicle No', 'GSTIN', 'Taxable', 'CGST', 'SGST', 'IGST', 'Grand Total', 'Paid', 'Balance', 'Status'],
                  filtered.map((i) => [
                    docTypeLabel(i.docType),
                    i.invoiceNo,
                    i.invoiceDate,
                    i.customerName,
                    i.vehicleNo || '',
                    i.customerGstin || '',
                    i.taxableTotal,
                    i.cgstTotal,
                    i.sgstTotal,
                    i.igstTotal,
                    i.grandTotal,
                    i.paidAmount,
                    i.balanceDue,
                    i.status,
                  ])
                )
              }
              className={btnSecondary}
            >
              <Download className="w-4 h-4" />
              Export CSV
            </button>
            <button onClick={() => openNewDoc(mode === 'quotations' ? 'quotation' : 'tax_invoice')} className={btnPrimary}>
              <Plus className="w-4 h-4" />
              {mode === 'quotations' ? 'New Quotation' : 'New GST Invoice'}
            </button>
          </>
        }
      />

      {/* Filters */}
      <div className="flex flex-col sm:flex-row gap-3 sm:items-center justify-between">
        <div className="relative w-full sm:max-w-xs">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search bill no, customer, vehicle no, GSTIN..."
            className={`${inputCls} pl-9`}
          />
        </div>
        <div className="flex items-center gap-2 overflow-x-auto pb-1">
          <select value={typeFilter} onChange={(e) => setTypeFilter(e.target.value)} className={`${inputCls} w-auto`}>
            <option value="all">All Document Types</option>
            <option value="tax_invoice">Tax Invoice</option>
            <option value="bill_of_supply">Bill of Supply</option>
            <option value="quotation">Quotation</option>
            <option value="proforma">Proforma Invoice</option>
            <option value="sales_order">Sales Order</option>
            <option value="delivery_challan">Delivery Challan</option>
            <option value="credit_note">Credit Note</option>
            <option value="debit_note">Debit Note</option>
            <option value="export">Export Invoice</option>
            <option value="enquiry">Enquiry</option>
          </select>
        </div>
      </div>

      {/* Data Table */}
      {filtered.length === 0 ? (
        <EmptyState
          title={`No ${mode === 'quotations' ? 'quotations' : 'invoices'} recorded yet`}
          description="Create your first GST-compliant document with automatic CGST/SGST/IGST calculation, stock deduction, PDF download, and WhatsApp sharing."
          action={
            <button onClick={() => openNewDoc(mode === 'quotations' ? 'quotation' : 'tax_invoice')} className={btnPrimary}>
              <Plus className="w-4 h-4" />
              Create First Document
            </button>
          }
        />
      ) : (
        <TableShell>
          <table className="w-full text-sm">
            <thead className="bg-slate-50 dark:bg-slate-900/60 border-b border-slate-200 dark:border-slate-800 text-xs text-slate-500 dark:text-slate-400">
              <tr>
                <th className="text-left font-medium px-4 py-3">Number &amp; Type</th>
                <th className="text-left font-medium px-4 py-3">Date</th>
                <th className="text-left font-medium px-4 py-3">Customer</th>
                <th className="text-right font-medium px-4 py-3">Taxable</th>
                <th className="text-right font-medium px-4 py-3">GST</th>
                <th className="text-right font-medium px-4 py-3">Grand Total</th>
                <th className="text-right font-medium px-4 py-3">Balance</th>
                <th className="text-left font-medium px-4 py-3">Status</th>
                <th className="text-right font-medium px-4 py-3">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800/80">
              {filtered.map((inv) => {
                const gstSum = round2((inv.cgstTotal || 0) + (inv.sgstTotal || 0) + (inv.igstTotal || 0));
                return (
                  <tr key={inv.id} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40">
                    <td className="px-4 py-3">
                      <button
                        onClick={() => setViewInvoice(inv)}
                        className="font-mono font-medium text-blue-700 dark:text-blue-400 hover:underline cursor-pointer"
                      >
                        {inv.invoiceNo}
                      </button>
                      <div className="text-xs text-slate-500 dark:text-slate-400">{docTypeLabel(inv.docType)}</div>
                    </td>
                    <td className="px-4 py-3 whitespace-nowrap text-slate-600 dark:text-slate-300">
                      {formatDateIN(inv.invoiceDate)}
                    </td>
                    <td className="px-4 py-3">
                      <div className="font-medium text-slate-900 dark:text-slate-100">{inv.customerName}</div>
                      <div className="text-xs font-mono text-slate-500 dark:text-slate-400">
                        {[inv.vehicleNo, inv.customerGstin].filter(Boolean).join(' · ') || '—'}
                      </div>
                    </td>
                    <td className="px-4 py-3 text-right font-mono tabular-nums">{formatINR(inv.taxableTotal || 0)}</td>
                    <td className="px-4 py-3 text-right font-mono tabular-nums">{formatINR(gstSum)}</td>
                    <td className="px-4 py-3 text-right font-mono font-semibold tabular-nums">{formatINR(inv.grandTotal)}</td>
                    <td className="px-4 py-3 text-right font-mono tabular-nums text-amber-700 dark:text-amber-400">
                      {formatINR(inv.balanceDue)}
                    </td>
                    <td className="px-4 py-3">
                      <StatusText status={inv.status} />
                    </td>
                    <td className="px-4 py-3">
                      <div className="flex items-center justify-end gap-1">
                        <button
                          onClick={() => generateInvoicePDF(inv, settings)}
                          title="Download PDF"
                          className="p-1.5 rounded hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-600 dark:text-slate-300 cursor-pointer"
                        >
                          <Download className="w-4 h-4" />
                        </button>
                        {inv.docType === 'quotation' && inv.status !== 'converted' && (
                          <button
                            onClick={() => void handleConvertQuotation(inv)}
                            title="Convert to Tax Invoice"
                            className="p-1.5 rounded hover:bg-blue-50 dark:hover:bg-blue-950/50 text-blue-700 dark:text-blue-400 cursor-pointer"
                          >
                            <ArrowRightLeft className="w-4 h-4" />
                          </button>
                        )}
                        {inv.balanceDue > 0.01 && inv.status !== 'cancelled' && ['tax_invoice', 'bill_of_supply', 'export'].includes(inv.docType) && (
                          <button
                            onClick={() => {
                              setPayTarget(inv);
                              setPayAmount(String(inv.balanceDue));
                            }}
                            title="Record Payment"
                            className="p-1.5 rounded hover:bg-emerald-50 dark:hover:bg-emerald-950/40 text-emerald-700 dark:text-emerald-400 cursor-pointer"
                          >
                            <CreditCard className="w-4 h-4" />
                          </button>
                        )}
                        {isOwnerOrManager && inv.status !== 'cancelled' && (
                          <button
                            onClick={() => setCancelTarget(inv)}
                            title="Cancel Invoice"
                            className="p-1.5 rounded hover:bg-red-50 dark:hover:bg-red-950/40 text-red-600 dark:text-red-400 cursor-pointer"
                          >
                            <Ban className="w-4 h-4" />
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </TableShell>
      )}

      {/* Create GST Invoice / Quotation Modal */}
      <Modal
        open={createOpen}
        title={`Create ${docTypeLabel(docType)}`}
        subtitle="Automatic CGST/SGST/IGST calculation, Indian amount in words, stock update, and balanced journal entry"
        onClose={() => setCreateOpen(false)}
        size="2xl"
      >
        <div className="space-y-5">
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            <Field label="Document Type" required>
              <select
                value={docType}
                onChange={(e) => {
                  const dt = e.target.value as SalesDocType;
                  setDocType(dt);
                  setInvoiceNo(nextNumberFor(dt));
                }}
                className={inputCls}
              >
                <option value="tax_invoice">Tax Invoice</option>
                <option value="bill_of_supply">Bill of Supply</option>
                <option value="quotation">Quotation</option>
                <option value="proforma">Proforma Invoice</option>
                <option value="sales_order">Sales Order</option>
                <option value="delivery_challan">Delivery Challan</option>
                <option value="export">Export Invoice</option>
                <option value="credit_note">Credit Note (Sales Return)</option>
                <option value="debit_note">Debit Note</option>
                <option value="enquiry">Enquiry</option>
              </select>
            </Field>
            <Field label="Document Number" required>
              <input value={invoiceNo} onChange={(e) => setInvoiceNo(e.target.value)} className={`${inputCls} font-mono`} />
            </Field>
            <Field label="Invoice Date" required>
              <input type="date" value={invoiceDate} onChange={(e) => setInvoiceDate(e.target.value)} className={inputCls} />
            </Field>
            <Field label="Due Date">
              <input type="date" value={dueDate} onChange={(e) => setDueDate(e.target.value)} className={inputCls} />
            </Field>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            <Field label="Select Existing Customer">
              <select value={customerId} onChange={(e) => handleSelectCustomer(e.target.value)} className={inputCls}>
                <option value="">— Walk-in / Custom —</option>
                {customers.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.businessName ? `${c.businessName} (${c.name})` : c.name}
                  </option>
                ))}
              </select>
            </Field>
            <Field label="Customer Name" required>
              <input value={customerName} onChange={(e) => setCustomerName(e.target.value)} placeholder="Party or business name" className={inputCls} />
            </Field>
            <Field label="Customer GSTIN">
              <input value={customerGstin} onChange={(e) => setCustomerGstin(e.target.value.toUpperCase())} placeholder="27AAAAA0000A1Z5" className={`${inputCls} font-mono`} />
            </Field>
            <Field label="Supply Classification">
              <select value={supplyType} onChange={(e) => setSupplyType(e.target.value as SupplyType)} className={inputCls}>
                <option value="intra">Intra-state (CGST + SGST)</option>
                <option value="inter">Inter-state (IGST)</option>
                <option value="export">Export / Zero Rated</option>
                <option value="exempt">Exempted Supply</option>
                <option value="nil">Nil Rated</option>
                <option value="zero">Zero Rated</option>
              </select>
            </Field>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            <Field label="Place of Supply (State)">
              <select
                value={customerStateCode}
                onChange={(e) => {
                  const st = INDIAN_STATES.find((s) => s.code === e.target.value);
                  if (st) {
                    setCustomerStateCode(st.code);
                    setCustomerState(st.name);
                    setSupplyType(st.code === (settings.stateCode || '27') ? 'intra' : 'inter');
                  }
                }}
                className={inputCls}
              >
                {INDIAN_STATES.map((s) => (
                  <option key={s.code} value={s.code}>
                    {s.code} — {s.name}
                  </option>
                ))}
              </select>
            </Field>
            <Field label="Vehicle No.">
              <input value={vehicleNo} onChange={(e) => setVehicleNo(e.target.value.toUpperCase())} placeholder="MH-43-XX-1234" className={`${inputCls} font-mono uppercase`} />
            </Field>
            <Field label="Phone / WhatsApp">
              <input value={customerPhone} onChange={(e) => setCustomerPhone(e.target.value)} placeholder="98XXXXXXXX" className={inputCls} />
            </Field>
            <Field label="Billing Address">
              <input value={customerAddress} onChange={(e) => setCustomerAddress(e.target.value)} placeholder="Street, area, city" className={inputCls} />
            </Field>
          </div>

          {/* Line items */}
          <div className="border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-xs">
                <thead className="bg-slate-50 dark:bg-slate-900 border-b border-slate-200 dark:border-slate-800">
                  <tr>
                    <th className="text-left px-3 py-2 w-44">Product / Service</th>
                    <th className="text-left px-2 py-2">Description</th>
                    <th className="text-left px-2 py-2 w-24">HSN/SAC</th>
                    <th className="text-right px-2 py-2 w-16">Qty</th>
                    <th className="text-right px-2 py-2 w-24">Rate (₹)</th>
                    <th className="text-right px-2 py-2 w-16">Disc%</th>
                    <th className="text-right px-2 py-2 w-20">GST%</th>
                    <th className="text-right px-3 py-2 w-28">Line Total</th>
                    <th className="w-9" />
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                  {lines.map((ln, idx) => {
                    const calc = calculateLineItem(ln, supplyType, reverseCharge);
                    return (
                      <tr key={idx}>
                        <td className="p-2">
                          <select
                            value={ln.productId}
                            onChange={(e) => handleSelectProduct(idx, e.target.value)}
                            className="w-full px-2 py-1.5 rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs"
                          >
                            <option value="">Custom item</option>
                            {products.map((p) => (
                              <option key={p.id} value={p.id}>
                                {p.name} ({p.itemType === 'product' ? `${p.stockQty} left` : 'Service'})
                              </option>
                            ))}
                          </select>
                        </td>
                        <td className="p-2">
                          <input
                            value={ln.name}
                            onChange={(e) => setLines((prev) => prev.map((x, i) => (i === idx ? { ...x, name: e.target.value } : x)))}
                            placeholder="Item description"
                            className="w-full px-2 py-1.5 rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs"
                          />
                        </td>
                        <td className="p-2">
                          <input
                            value={ln.hsnCode}
                            onChange={(e) => setLines((prev) => prev.map((x, i) => (i === idx ? { ...x, hsnCode: e.target.value } : x)))}
                            className="w-full px-2 py-1.5 rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-mono"
                          />
                        </td>
                        <td className="p-2">
                          <input
                            type="number"
                            min={0}
                            step="any"
                            value={ln.qty}
                            onChange={(e) => setLines((prev) => prev.map((x, i) => (i === idx ? { ...x, qty: Number(e.target.value) } : x)))}
                            className="w-full px-2 py-1.5 rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs text-right font-mono"
                          />
                        </td>
                        <td className="p-2">
                          <input
                            type="number"
                            min={0}
                            step="any"
                            value={ln.rate}
                            onChange={(e) => setLines((prev) => prev.map((x, i) => (i === idx ? { ...x, rate: Number(e.target.value) } : x)))}
                            className="w-full px-2 py-1.5 rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs text-right font-mono"
                          />
                        </td>
                        <td className="p-2">
                          <input
                            type="number"
                            min={0}
                            max={100}
                            step="any"
                            value={ln.discountPct}
                            onChange={(e) => setLines((prev) => prev.map((x, i) => (i === idx ? { ...x, discountPct: Number(e.target.value) } : x)))}
                            className="w-full px-2 py-1.5 rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs text-right font-mono"
                          />
                        </td>
                        <td className="p-2">
                          <select
                            value={ln.gstRate}
                            onChange={(e) => setLines((prev) => prev.map((x, i) => (i === idx ? { ...x, gstRate: Number(e.target.value) } : x)))}
                            className="w-full px-2 py-1.5 rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-mono"
                          >
                            {[0, 5, 12, 18, 28].map((r) => (
                              <option key={r} value={r}>
                                {r}%
                              </option>
                            ))}
                          </select>
                        </td>
                        <td className="px-3 py-2 text-right font-mono font-medium tabular-nums">
                          {formatINR(calc.lineTotal)}
                        </td>
                        <td className="p-1 text-center">
                          {lines.length > 1 && (
                            <button
                              onClick={() => setLines((prev) => prev.filter((_, i) => i !== idx))}
                              className="p-1 text-slate-400 hover:text-red-600 cursor-pointer"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
            <div className="px-3 py-2 bg-slate-50 dark:bg-slate-900/60 border-t border-slate-200 dark:border-slate-800 flex items-center justify-between">
              <button
                onClick={() => setLines((prev) => [...prev, emptyLine()])}
                className="text-xs font-medium text-blue-700 dark:text-blue-400 hover:underline inline-flex items-center gap-1 cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" /> Add Line Item
              </button>
              <div className="flex items-center gap-4 text-xs text-slate-600 dark:text-slate-400">
                <label className="flex items-center gap-1.5 cursor-pointer">
                  <input type="checkbox" checked={reverseCharge} onChange={(e) => setReverseCharge(e.target.checked)} />
                  Reverse Charge (RCM)
                </label>
                {isOwnerOrManager && (
                  <label className="flex items-center gap-1.5 cursor-pointer">
                    <input type="checkbox" checked={allowNegativeStock} onChange={(e) => setAllowNegativeStock(e.target.checked)} />
                    Allow Negative Stock
                  </label>
                )}
              </div>
            </div>
          </div>

          {/* Summary & Payment */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
            <div className="lg:col-span-7 space-y-3">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <Field label="Amount Paid Immediately (₹)">
                  <input type="number" min={0} value={paidNow} onChange={(e) => setPaidNow(e.target.value)} className={`${inputCls} font-mono`} />
                </Field>
                <Field label="Payment Terms">
                  <input value={paymentTerms} onChange={(e) => setPaymentTerms(e.target.value)} placeholder="e.g., Net 15 days" className={inputCls} />
                </Field>
              </div>
              <Field label="Notes / Remarks">
                <textarea rows={2} value={notes} onChange={(e) => setNotes(e.target.value)} className={inputCls} placeholder="Car model, fitting notes, warranty remarks..." />
              </Field>
              <div className="text-xs text-slate-500 dark:text-slate-400">
                <span className="font-medium text-slate-700 dark:text-slate-300">Amount in Words:</span> {totals.amountInWords}
              </div>
            </div>

            <div className="lg:col-span-5 bg-slate-50 dark:bg-slate-900/70 border border-slate-200 dark:border-slate-800 rounded-xl p-4 space-y-2 text-sm">
              <div className="flex justify-between">
                <span className="text-slate-500">Taxable Value</span>
                <span className="font-mono tabular-nums">{formatINR(totals.taxableTotal)}</span>
              </div>
              {supplyType === 'intra' ? (
                <>
                  <div className="flex justify-between">
                    <span className="text-slate-500">CGST</span>
                    <span className="font-mono tabular-nums">{formatINR(totals.cgstTotal)}</span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-slate-500">SGST</span>
                    <span className="font-mono tabular-nums">{formatINR(totals.sgstTotal)}</span>
                  </div>
                </>
              ) : (
                <div className="flex justify-between">
                  <span className="text-slate-500">IGST</span>
                  <span className="font-mono tabular-nums">{formatINR(totals.igstTotal)}</span>
                </div>
              )}
              <div className="flex justify-between">
                <span className="text-slate-500">Round Off</span>
                <span className="font-mono tabular-nums">{formatINR(totals.roundOff)}</span>
              </div>
              <div className="flex justify-between pt-2 border-t border-slate-200 dark:border-slate-800 text-base font-semibold">
                <span>Grand Total</span>
                <span className="font-mono tabular-nums text-blue-700 dark:text-blue-400">{formatINR(totals.grandTotal)}</span>
              </div>
            </div>
          </div>

          <div className="flex justify-end gap-2 pt-3 border-t border-slate-200 dark:border-slate-800">
            <button onClick={() => setCreateOpen(false)} className={btnSecondary}>
              Cancel
            </button>
            <button onClick={() => void handleSave()} disabled={saving} className={btnPrimary}>
              {saving ? 'Saving...' : `Save ${docTypeLabel(docType)}`}
            </button>
          </div>
        </div>
      </Modal>

      {/* View & Share Invoice Modal */}
      <Modal
        open={Boolean(viewInvoice)}
        title={viewInvoice ? `${docTypeLabel(viewInvoice.docType)} · ${viewInvoice.invoiceNo}` : ''}
        subtitle={viewInvoice ? `${viewInvoice.customerName} · ${formatDateIN(viewInvoice.invoiceDate)}` : ''}
        onClose={() => setViewInvoice(null)}
        size="lg"
      >
        {viewInvoice && (
          <div className="space-y-5">
            <div className="flex flex-wrap gap-2 no-print">
              <button onClick={() => generateInvoicePDF(viewInvoice, settings)} className={btnPrimary}>
                <Download className="w-4 h-4" /> Download PDF
              </button>
              <button onClick={() => window.print()} className={btnSecondary}>
                <Printer className="w-4 h-4" /> Print
              </button>
              <a
                href={buildWhatsAppLink(
                  viewInvoice.customerPhone,
                  `Hello ${viewInvoice.customerName}, thank you for visiting ${settings.companyName || DEFAULT_BUSINESS_SETTINGS.companyName}. ${docTypeLabel(viewInvoice.docType)} No: ${viewInvoice.invoiceNo}${viewInvoice.vehicleNo ? `, Vehicle: ${viewInvoice.vehicleNo}` : ''}, Date: ${formatDateIN(viewInvoice.invoiceDate)}, Total: ${formatINR(viewInvoice.grandTotal)}, Balance Due: ${formatINR(viewInvoice.balanceDue)}.`
                )}
                target="_blank"
                rel="noopener noreferrer"
                className={btnSecondary}
              >
                <Share2 className="w-4 h-4" /> WhatsApp Share
              </a>
              <a
                href={`mailto:${viewInvoice.customerEmail || ''}?subject=${encodeURIComponent(`${docTypeLabel(viewInvoice.docType)} ${viewInvoice.invoiceNo} - ${settings.companyName || DEFAULT_BUSINESS_SETTINGS.companyName}`)}&body=${encodeURIComponent(`Please find details for ${viewInvoice.invoiceNo} totaling ${formatINR(viewInvoice.grandTotal)}.`)}`}
                className={btnSecondary}
              >
                <Mail className="w-4 h-4" /> Email
              </a>
            </div>

            <div className="border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-4">
              <div className="flex justify-between gap-4 border-b-2 border-orange-500 pb-4">
                <div>
                  <h3 className="font-display font-bold text-lg">{settings.companyName || DEFAULT_BUSINESS_SETTINGS.companyName}</h3>
                  {settings.tagline && (
                    <div className="text-[11px] font-semibold tracking-wider text-orange-600 dark:text-orange-400">
                      {settings.tagline}
                    </div>
                  )}
                  <div className="text-xs text-slate-500 mt-0.5">
                    {[settings.address, settings.city, settings.pincode].filter(Boolean).join(', ')}
                    {settings.phone ? ` · ${settings.contactPerson ? `${settings.contactPerson}: ` : ''}${settings.phone}` : ''}
                    {settings.gstin ? ` · GSTIN: ${settings.gstin}` : ''}
                  </div>
                </div>
                <div className="text-right shrink-0">
                  <div className="font-mono font-semibold">{viewInvoice.invoiceNo}</div>
                  <StatusText status={viewInvoice.status} />
                </div>
              </div>

              <div className="grid sm:grid-cols-2 gap-4 text-xs">
                <div>
                  <div className="text-slate-500">M/s. (Bill To)</div>
                  <div className="font-semibold text-sm mt-0.5">{viewInvoice.customerName}</div>
                  {viewInvoice.customerAddress && <div>{viewInvoice.customerAddress}</div>}
                  {viewInvoice.customerPhone && <div>Mob No: {viewInvoice.customerPhone}</div>}
                  {viewInvoice.customerGstin && <div className="font-mono">GSTIN: {viewInvoice.customerGstin}</div>}
                </div>
                <div className="sm:text-right">
                  {viewInvoice.vehicleNo && (
                    <div className="font-mono font-semibold text-slate-900 dark:text-slate-100">
                      Vehicle No: {viewInvoice.vehicleNo}
                    </div>
                  )}
                  <div>Place of Supply: {viewInvoice.placeOfSupply || viewInvoice.customerState}</div>
                  <div>Supply Type: {viewInvoice.supplyType.toUpperCase()}</div>
                  <div>Reverse Charge: {viewInvoice.reverseCharge ? 'Yes' : 'No'}</div>
                </div>
              </div>

              <table className="w-full text-xs border border-slate-200 dark:border-slate-800">
                <thead className="bg-slate-50 dark:bg-slate-900">
                  <tr>
                    <th className="text-left p-2">Item</th>
                    <th className="text-left p-2">HSN</th>
                    <th className="text-right p-2">Qty</th>
                    <th className="text-right p-2">Rate</th>
                    <th className="text-right p-2">Taxable</th>
                    <th className="text-right p-2">GST</th>
                    <th className="text-right p-2">Total</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                  {(viewInvoice.items || []).map((it, idx) => (
                    <tr key={idx}>
                      <td className="p-2">{it.name}</td>
                      <td className="p-2 font-mono">{it.hsnCode}</td>
                      <td className="p-2 text-right font-mono">{it.qty} {it.unit}</td>
                      <td className="p-2 text-right font-mono">{formatINR(it.rate)}</td>
                      <td className="p-2 text-right font-mono">{formatINR(it.taxableValue)}</td>
                      <td className="p-2 text-right font-mono">{formatINR(it.cgst + it.sgst + it.igst)}</td>
                      <td className="p-2 text-right font-mono font-medium">{formatINR(it.lineTotal)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>

              <div className="flex flex-col sm:flex-row justify-between gap-4 pt-2">
                <div className="text-xs text-slate-500 max-w-sm">
                  <div className="font-medium text-slate-700 dark:text-slate-300">{viewInvoice.amountInWords}</div>
                  {viewInvoice.cancelReason && (
                    <div className="mt-2 text-red-600 dark:text-red-400">Cancelled: {viewInvoice.cancelReason}</div>
                  )}
                </div>
                <div className="text-sm space-y-1 sm:w-64">
                  <div className="flex justify-between">
                    <span className="text-slate-500">Taxable</span>
                    <span className="font-mono">{formatINR(viewInvoice.taxableTotal || 0)}</span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-slate-500">Total Tax</span>
                    <span className="font-mono">{formatINR((viewInvoice.cgstTotal || 0) + (viewInvoice.sgstTotal || 0) + (viewInvoice.igstTotal || 0))}</span>
                  </div>
                  <div className="flex justify-between font-semibold text-base pt-1 border-t border-slate-200 dark:border-slate-800">
                    <span>Grand Total</span>
                    <span className="font-mono">{formatINR(viewInvoice.grandTotal)}</span>
                  </div>
                  <div className="flex justify-between text-xs text-emerald-700 dark:text-emerald-400">
                    <span>Paid</span>
                    <span className="font-mono">{formatINR(viewInvoice.paidAmount)}</span>
                  </div>
                  <div className="flex justify-between text-xs text-amber-700 dark:text-amber-400">
                    <span>Balance Due</span>
                    <span className="font-mono">{formatINR(viewInvoice.balanceDue)}</span>
                  </div>
                </div>
              </div>
            </div>
          </div>
        )}
      </Modal>

      {/* Cancel Invoice Modal */}
      <Modal
        open={Boolean(cancelTarget)}
        title={`Cancel ${cancelTarget?.invoiceNo}`}
        subtitle="Reverses product stock and customer balance with permanent audit history"
        onClose={() => setCancelTarget(null)}
        size="sm"
      >
        <div className="space-y-4">
          <Field label="Reason for cancellation" required>
            <textarea
              rows={3}
              value={cancelReason}
              onChange={(e) => setCancelReason(e.target.value)}
              placeholder="e.g., Duplicate entry, customer order revised..."
              className={inputCls}
            />
          </Field>
          <div className="flex justify-end gap-2">
            <button onClick={() => setCancelTarget(null)} className={btnSecondary}>
              Back
            </button>
            <button onClick={() => void handleCancelInvoice()} className={btnDanger}>
              Confirm Cancellation
            </button>
          </div>
        </div>
      </Modal>

      {/* Record Payment Modal */}
      <Modal
        open={Boolean(payTarget)}
        title={`Collect Payment · ${payTarget?.invoiceNo}`}
        subtitle={payTarget ? `Customer: ${payTarget.customerName} · Balance Due: ${formatINR(payTarget.balanceDue)}` : ''}
        onClose={() => setPayTarget(null)}
        size="sm"
      >
        <div className="space-y-4">
          <Field label="Amount Received (₹)" required>
            <input type="number" min={1} step="any" value={payAmount} onChange={(e) => setPayAmount(e.target.value)} className={`${inputCls} font-mono`} />
          </Field>
          <Field label="Payment Mode">
            <select value={payMode} onChange={(e) => setPayMode(e.target.value as typeof payMode)} className={inputCls}>
              <option value="upi">UPI</option>
              <option value="bank">Bank Transfer (NEFT/RTGS/IMPS)</option>
              <option value="cash">Cash</option>
              <option value="cheque">Cheque</option>
              <option value="online">Online Gateway</option>
            </select>
          </Field>
          <Field label="Transaction / UTR / Cheque Ref">
            <input value={payRef} onChange={(e) => setPayRef(e.target.value)} placeholder="Optional reference ID" className={inputCls} />
          </Field>
          <div className="flex justify-end gap-2">
            <button onClick={() => setPayTarget(null)} className={btnSecondary}>Cancel</button>
            <button onClick={() => void handleRecordPayment()} className={btnPrimary}>Record Receipt</button>
          </div>
        </div>
      </Modal>
    </div>
  );
}

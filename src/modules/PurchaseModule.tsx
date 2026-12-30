import { useEffect, useMemo, useState } from 'react';
import { doc, serverTimestamp, updateDoc } from 'firebase/firestore';
import { Plus, Trash2, CheckCircle2, CreditCard, Download } from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import { useErpData } from '../contexts/ErpDataContext';
import { createPurchaseDocumentAtomic, logAudit, recordPaymentAtomic } from '../lib/erpService';
import { db } from '../lib/firebase';
import {
  calculateInvoiceTotals,
  calculateLineItem,
  docTypeLabel,
  downloadCSV,
  formatDateIN,
  formatINR,
  round2,
  todayISO,
} from '../lib/indianFormat';
import type { PurchaseDocType, PurchaseInvoice, SupplyType } from '../lib/types';
import {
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
}

const emptyLine = (): DraftLine => ({
  productId: '',
  name: '',
  hsnCode: '8525',
  qty: 1,
  unit: 'Nos',
  rate: 0,
  discountPct: 0,
  gstRate: 18,
});

export function PurchaseModule({
  fy,
  openCreateSignal,
  onClearCreateSignal,
  notify,
}: {
  fy: string;
  openCreateSignal?: boolean;
  onClearCreateSignal?: () => void;
  notify: (type: 'success' | 'error', msg: string) => void;
}) {
  const { profile, isOwnerOrManager, isFinance } = useAuth();
  const { purchaseInvoices, suppliers, products, settings, refreshAll } = useErpData();

  const [createOpen, setCreateOpen] = useState(false);
  const [saving, setSaving] = useState(false);
  const [docType, setDocType] = useState<PurchaseDocType>('purchase_invoice');
  const [docNo, setDocNo] = useState(() => `${settings.purchasePrefix || 'SCA/PUR/'}${String(settings.nextPurchaseSeq || 1).padStart(4, '0')}`);
  const [docDate, setDocDate] = useState(todayISO());
  const [dueDate, setDueDate] = useState('');
  const [supplierId, setSupplierId] = useState('');
  const [supplierName, setSupplierName] = useState('');
  const [supplierGstin, setSupplierGstin] = useState('');
  const [supplyType, setSupplyType] = useState<SupplyType>('intra');
  const [freightCharges, setFreightCharges] = useState('0');
  const [otherCharges, setOtherCharges] = useState('0');
  const [notes, setNotes] = useState('');
  const [lines, setLines] = useState<DraftLine[]>([emptyLine()]);

  const [payTarget, setPayTarget] = useState<PurchaseInvoice | null>(null);
  const [payAmount, setPayAmount] = useState('');
  const [payMode, setPayMode] = useState<'bank' | 'upi' | 'cash' | 'cheque'>('bank');
  const [payRef, setPayRef] = useState('');

  useEffect(() => {
    if (openCreateSignal) {
      setCreateOpen(true);
      onClearCreateSignal?.();
    }
  }, [openCreateSignal, onClearCreateSignal]);

  const calculatedLines = useMemo(
    () => lines.filter((l) => l.name.trim()).map((l) => calculateLineItem(l, supplyType, false)),
    [lines, supplyType]
  );

  const totals = useMemo(
    () => calculateInvoiceTotals(calculatedLines, (Number(freightCharges) || 0) + (Number(otherCharges) || 0)),
    [calculatedLines, freightCharges, otherCharges]
  );

  const handleSelectSupplier = (id: string) => {
    setSupplierId(id);
    const s = suppliers.find((x) => x.id === id);
    if (!s) return;
    setSupplierName(s.companyName);
    setSupplierGstin(s.gstin || '');
    setSupplyType((s.stateCode || '27') === (settings.stateCode || '27') ? 'intra' : 'inter');
  };

  const handleSelectProduct = (idx: number, prodId: string) => {
    const p = products.find((x) => x.id === prodId);
    setLines((prev) =>
      prev.map((l, i) =>
        i === idx && p
          ? {
              ...l,
              productId: p.id,
              name: p.name,
              hsnCode: p.hsnCode || '',
              unit: p.unit || 'Nos',
              rate: p.purchasePrice || p.sellingPrice,
              gstRate: p.gstRate,
            }
          : l
      )
    );
  };

  const handleSave = async () => {
    if (!profile || !isFinance) {
      notify('error', 'Only Owner, Manager, or Accountant can record purchases.');
      return;
    }
    if (!supplierName.trim() || calculatedLines.length === 0) {
      notify('error', 'Select a supplier and add at least one item.');
      return;
    }
    setSaving(true);
    try {
      const status: PurchaseInvoice['status'] =
        docType === 'po' && totals.grandTotal >= 50000
          ? 'pending_approval'
          : docType === 'requisition'
            ? 'pending_approval'
            : docType === 'grn'
              ? 'received'
              : 'approved';

      await createPurchaseDocumentAtomic({
        purchase: {
          docType,
          docNo: docNo.trim(),
          docDate,
          dueDate: dueDate || undefined,
          financialYear: fy,
          supplierId: supplierId || undefined,
          supplierName: supplierName.trim(),
          supplierGstin: supplierGstin.trim() || undefined,
          supplyType,
          items: calculatedLines,
          subtotal: totals.subtotal,
          discountTotal: totals.totalDiscount,
          freightCharges: Number(freightCharges) || 0,
          otherCharges: Number(otherCharges) || 0,
          taxableTotal: totals.taxableTotal,
          cgstTotal: totals.cgstTotal,
          sgstTotal: totals.sgstTotal,
          igstTotal: totals.igstTotal,
          roundOff: totals.roundOff,
          grandTotal: totals.grandTotal,
          paidAmount: 0,
          balanceDue: totals.grandTotal,
          status,
          notes: notes.trim() || undefined,
        },
        products,
        profile,
        settings,
      });
      await refreshAll();
      setCreateOpen(false);
      setLines([emptyLine()]);
      setDocNo(`${settings.purchasePrefix || 'SCA/PUR/'}${String((settings.nextPurchaseSeq || 1) + 1).padStart(4, '0')}`);
      notify('success', `${docTypeLabel(docType)} ${docNo} saved.`);
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'Failed to save purchase.');
    } finally {
      setSaving(false);
    }
  };

  const handleApprove = async (po: PurchaseInvoice) => {
    if (!profile || !isOwnerOrManager) return;
    try {
      await updateDoc(doc(db, 'purchase_invoices', po.id), {
        status: 'approved',
        updatedAt: serverTimestamp(),
      });
      await logAudit('APPROVE_PURCHASE', 'purchase_invoice', po.id, `Approved ${po.docNo}`, profile);
      await refreshAll();
      notify('success', `${po.docNo} approved.`);
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'Approval failed.');
    }
  };

  const handlePaySupplier = async () => {
    if (!payTarget || !profile) return;
    const amt = round2(Number(payAmount));
    if (!amt || amt <= 0 || amt > payTarget.balanceDue + 0.01) {
      notify('error', 'Enter a valid payment amount.');
      return;
    }
    try {
      const voucherNo = `SCA/PAY/${String(settings.nextReceiptSeq || 1).padStart(4, '0')}`;
      await recordPaymentAtomic({
        payment: {
          voucherNo,
          paymentType: 'payment',
          partyType: 'supplier',
          partyId: payTarget.supplierId,
          partyName: payTarget.supplierName,
          invoiceId: payTarget.id,
          invoiceNo: payTarget.docNo,
          amount: amt,
          paymentMode: payMode,
          referenceNo: payRef.trim() || undefined,
          paymentDate: todayISO(),
          notes: `Supplier payment for ${payTarget.docNo}`,
        },
        profile,
        linkedPurchaseInvoice: payTarget,
        settings,
      });
      await refreshAll();
      setPayTarget(null);
      setPayAmount('');
      setPayRef('');
      notify('success', `Supplier payment ${voucherNo} recorded.`);
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'Payment failed.');
    }
  };

  return (
    <div className="space-y-5">
      <PageHeader
        title="Purchase & Procurement"
        subtitle="Requisitions, Purchase Orders, GRNs, Purchase Invoices (auto stock-in + ITC), and Purchase Returns"
        actions={
          <>
            <button
              onClick={() =>
                downloadCSV(
                  `${(settings.companyName || 'Shree_Car_Accessories').replace(/[^\w-]+/g, '_')}_Purchases_${todayISO()}`,
                  ['Type', 'Doc No', 'Date', 'Supplier', 'GSTIN', 'Taxable', 'ITC GST', 'Total', 'Balance', 'Status'],
                  purchaseInvoices.map((p) => [
                    docTypeLabel(p.docType),
                    p.docNo,
                    p.docDate,
                    p.supplierName,
                    p.supplierGstin || '',
                    p.taxableTotal,
                    p.cgstTotal + p.sgstTotal + p.igstTotal,
                    p.grandTotal,
                    p.balanceDue,
                    p.status,
                  ])
                )
              }
              className={btnSecondary}
            >
              <Download className="w-4 h-4" /> Export CSV
            </button>
            <button
              onClick={() => setCreateOpen(true)}
              disabled={!isFinance}
              className={btnPrimary}
            >
              <Plus className="w-4 h-4" /> New Purchase
            </button>
          </>
        }
      />

      {purchaseInvoices.length === 0 ? (
        <EmptyState
          title="No purchase documents yet"
          description="Record a Purchase Invoice to automatically increase warehouse stock, log Input Tax Credit (ITC), update supplier payables, and post balanced double-entry journals."
          action={
            <button onClick={() => setCreateOpen(true)} disabled={!isFinance} className={btnPrimary}>
              <Plus className="w-4 h-4" /> Create Purchase Invoice
            </button>
          }
        />
      ) : (
        <TableShell>
          <table className="w-full text-sm">
            <thead className="bg-slate-50 dark:bg-slate-900/60 border-b border-slate-200 dark:border-slate-800 text-xs text-slate-500">
              <tr>
                <th className="text-left font-medium px-4 py-3">Document</th>
                <th className="text-left font-medium px-4 py-3">Date</th>
                <th className="text-left font-medium px-4 py-3">Supplier</th>
                <th className="text-right font-medium px-4 py-3">Taxable</th>
                <th className="text-right font-medium px-4 py-3">ITC GST</th>
                <th className="text-right font-medium px-4 py-3">Total</th>
                <th className="text-right font-medium px-4 py-3">Balance</th>
                <th className="text-left font-medium px-4 py-3">Status</th>
                <th className="text-right font-medium px-4 py-3">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {purchaseInvoices.map((p) => (
                <tr key={p.id} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40">
                  <td className="px-4 py-3">
                    <div className="font-mono font-medium text-slate-900 dark:text-slate-100">{p.docNo}</div>
                    <div className="text-xs text-slate-500">{docTypeLabel(p.docType)}</div>
                  </td>
                  <td className="px-4 py-3 whitespace-nowrap">{formatDateIN(p.docDate)}</td>
                  <td className="px-4 py-3 font-medium">{p.supplierName}</td>
                  <td className="px-4 py-3 text-right font-mono tabular-nums">{formatINR(p.taxableTotal)}</td>
                  <td className="px-4 py-3 text-right font-mono tabular-nums">{formatINR(p.cgstTotal + p.sgstTotal + p.igstTotal)}</td>
                  <td className="px-4 py-3 text-right font-mono font-semibold tabular-nums">{formatINR(p.grandTotal)}</td>
                  <td className="px-4 py-3 text-right font-mono tabular-nums text-amber-700 dark:text-amber-400">{formatINR(p.balanceDue)}</td>
                  <td className="px-4 py-3"><StatusText status={p.status} /></td>
                  <td className="px-4 py-3 text-right">
                    <div className="flex justify-end gap-1">
                      {p.status === 'pending_approval' && isOwnerOrManager && (
                        <button onClick={() => void handleApprove(p)} title="Approve" className="p-1.5 text-emerald-700 hover:bg-emerald-50 rounded cursor-pointer">
                          <CheckCircle2 className="w-4 h-4" />
                        </button>
                      )}
                      {p.balanceDue > 0.01 && p.docType === 'purchase_invoice' && (
                        <button
                          onClick={() => {
                            setPayTarget(p);
                            setPayAmount(String(p.balanceDue));
                          }}
                          title="Pay Supplier"
                          className="p-1.5 text-blue-700 hover:bg-blue-50 rounded cursor-pointer"
                        >
                          <CreditCard className="w-4 h-4" />
                        </button>
                      )}
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </TableShell>
      )}

      {/* New Purchase Modal */}
      <Modal open={createOpen} title={`Create ${docTypeLabel(docType)}`} onClose={() => setCreateOpen(false)} size="xl">
        <div className="space-y-4">
          <div className="grid sm:grid-cols-4 gap-4">
            <Field label="Document Type">
              <select
                value={docType}
                onChange={(e) => {
                  const dt = e.target.value as PurchaseDocType;
                  setDocType(dt);
                  setDocNo(
                    dt === 'po'
                      ? `${settings.poPrefix || 'SCA/PO/'}${String(settings.nextPoSeq || 1).padStart(4, '0')}`
                      : `${settings.purchasePrefix || 'SCA/PUR/'}${String(settings.nextPurchaseSeq || 1).padStart(4, '0')}`
                  );
                }}
                className={inputCls}
              >
                <option value="purchase_invoice">Purchase Invoice</option>
                <option value="po">Purchase Order</option>
                <option value="requisition">Purchase Requisition</option>
                <option value="grn">Goods Receipt Note (GRN)</option>
                <option value="debit_note">Debit Note</option>
                <option value="purchase_return">Purchase Return</option>
              </select>
            </Field>
            <Field label="Document No" required>
              <input value={docNo} onChange={(e) => setDocNo(e.target.value)} className={`${inputCls} font-mono`} />
            </Field>
            <Field label="Date" required>
              <input type="date" value={docDate} onChange={(e) => setDocDate(e.target.value)} className={inputCls} />
            </Field>
            <Field label="Due Date">
              <input type="date" value={dueDate} onChange={(e) => setDueDate(e.target.value)} className={inputCls} />
            </Field>
          </div>

          <div className="grid sm:grid-cols-3 gap-4">
            <Field label="Select Supplier">
              <select value={supplierId} onChange={(e) => handleSelectSupplier(e.target.value)} className={inputCls}>
                <option value="">— Custom supplier —</option>
                {suppliers.map((s) => (
                  <option key={s.id} value={s.id}>{s.companyName}</option>
                ))}
              </select>
            </Field>
            <Field label="Supplier Name" required>
              <input value={supplierName} onChange={(e) => setSupplierName(e.target.value)} className={inputCls} />
            </Field>
            <Field label="Supply Type">
              <select value={supplyType} onChange={(e) => setSupplyType(e.target.value as SupplyType)} className={inputCls}>
                <option value="intra">Intra-state (CGST + SGST)</option>
                <option value="inter">Inter-state (IGST)</option>
              </select>
            </Field>
          </div>

          <div className="border border-slate-200 dark:border-slate-800 rounded-xl overflow-x-auto">
            <table className="w-full text-xs">
              <thead className="bg-slate-50 dark:bg-slate-900 border-b border-slate-200 dark:border-slate-800">
                <tr>
                  <th className="text-left p-2 w-44">Product</th>
                  <th className="text-left p-2">Description</th>
                  <th className="text-right p-2 w-16">Qty</th>
                  <th className="text-right p-2 w-24">Rate (₹)</th>
                  <th className="text-right p-2 w-20">GST%</th>
                  <th className="text-right p-2 w-28">Total</th>
                  <th className="w-8" />
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {lines.map((ln, idx) => {
                  const c = calculateLineItem(ln, supplyType);
                  return (
                    <tr key={idx}>
                      <td className="p-2">
                        <select value={ln.productId} onChange={(e) => handleSelectProduct(idx, e.target.value)} className="w-full px-2 py-1.5 rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs">
                          <option value="">Custom item</option>
                          {products.map((p) => (
                            <option key={p.id} value={p.id}>{p.name}</option>
                          ))}
                        </select>
                      </td>
                      <td className="p-2">
                        <input value={ln.name} onChange={(e) => setLines((p) => p.map((x, i) => (i === idx ? { ...x, name: e.target.value } : x)))} className="w-full px-2 py-1.5 rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs" />
                      </td>
                      <td className="p-2">
                        <input type="number" min={0} value={ln.qty} onChange={(e) => setLines((p) => p.map((x, i) => (i === idx ? { ...x, qty: Number(e.target.value) } : x)))} className="w-full px-2 py-1.5 rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs text-right font-mono" />
                      </td>
                      <td className="p-2">
                        <input type="number" min={0} value={ln.rate} onChange={(e) => setLines((p) => p.map((x, i) => (i === idx ? { ...x, rate: Number(e.target.value) } : x)))} className="w-full px-2 py-1.5 rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs text-right font-mono" />
                      </td>
                      <td className="p-2">
                        <select value={ln.gstRate} onChange={(e) => setLines((p) => p.map((x, i) => (i === idx ? { ...x, gstRate: Number(e.target.value) } : x)))} className="w-full px-2 py-1.5 rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-mono">
                          {[0, 5, 12, 18, 28].map((r) => <option key={r} value={r}>{r}%</option>)}
                        </select>
                      </td>
                      <td className="p-2 text-right font-mono">{formatINR(c.lineTotal)}</td>
                      <td className="p-1">
                        {lines.length > 1 && (
                          <button onClick={() => setLines((p) => p.filter((_, i) => i !== idx))} className="text-slate-400 hover:text-red-600 cursor-pointer">
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
            <div className="p-2 border-t border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-900/60">
              <button onClick={() => setLines((p) => [...p, emptyLine()])} className="text-xs font-medium text-blue-700 dark:text-blue-400 hover:underline cursor-pointer">
                + Add Line Item
              </button>
            </div>
          </div>

          <div className="grid sm:grid-cols-3 gap-4">
            <Field label="Freight Charges (₹)">
              <input type="number" min={0} value={freightCharges} onChange={(e) => setFreightCharges(e.target.value)} className={`${inputCls} font-mono`} />
            </Field>
            <Field label="Other Expenses (₹)">
              <input type="number" min={0} value={otherCharges} onChange={(e) => setOtherCharges(e.target.value)} className={`${inputCls} font-mono`} />
            </Field>
            <div className="bg-slate-50 dark:bg-slate-900/70 border border-slate-200 dark:border-slate-800 rounded-lg p-3 flex flex-col justify-center">
              <div className="text-xs text-slate-500">Grand Total</div>
              <div className="text-lg font-mono font-semibold text-blue-700 dark:text-blue-400">{formatINR(totals.grandTotal)}</div>
            </div>
          </div>

          <Field label="Notes">
            <textarea rows={2} value={notes} onChange={(e) => setNotes(e.target.value)} className={inputCls} />
          </Field>

          <div className="flex justify-end gap-2">
            <button onClick={() => setCreateOpen(false)} className={btnSecondary}>Cancel</button>
            <button onClick={() => void handleSave()} disabled={saving} className={btnPrimary}>
              {saving ? 'Saving...' : `Save ${docTypeLabel(docType)}`}
            </button>
          </div>
        </div>
      </Modal>

      {/* Supplier payment modal */}
      <Modal open={Boolean(payTarget)} title={`Pay Supplier · ${payTarget?.docNo}`} onClose={() => setPayTarget(null)} size="sm">
        <div className="space-y-4">
          <Field label="Amount (₹)" required>
            <input type="number" min={1} value={payAmount} onChange={(e) => setPayAmount(e.target.value)} className={`${inputCls} font-mono`} />
          </Field>
          <Field label="Mode">
            <select value={payMode} onChange={(e) => setPayMode(e.target.value as typeof payMode)} className={inputCls}>
              <option value="bank">Bank Transfer</option>
              <option value="upi">UPI</option>
              <option value="cheque">Cheque</option>
              <option value="cash">Cash</option>
            </select>
          </Field>
          <Field label="Reference No">
            <input value={payRef} onChange={(e) => setPayRef(e.target.value)} className={inputCls} />
          </Field>
          <div className="flex justify-end gap-2">
            <button onClick={() => setPayTarget(null)} className={btnSecondary}>Cancel</button>
            <button onClick={() => void handlePaySupplier()} className={btnPrimary}>Record Payment</button>
          </div>
        </div>
      </Modal>
    </div>
  );
}

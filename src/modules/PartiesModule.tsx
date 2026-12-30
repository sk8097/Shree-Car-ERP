import { useEffect, useMemo, useState } from 'react';
import { doc, serverTimestamp, setDoc, updateDoc } from 'firebase/firestore';
import { Plus, Download, Search, Share2, BookOpen } from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import { useErpData } from '../contexts/ErpDataContext';
import { logAudit } from '../lib/erpService';
import { db } from '../lib/firebase';
import { buildWhatsAppLink, downloadCSV, formatDateIN, formatINR, generateId, todayISO } from '../lib/indianFormat';
import { INDIAN_STATES, type Customer, type Supplier } from '../lib/types';
import {
  btnPrimary,
  btnSecondary,
  EmptyState,
  Field,
  inputCls,
  KpiCard,
  Modal,
  PageHeader,
  TableShell,
} from '../components/ui/Primitives';

export function PartiesModule({
  mode,
  openCreateSignal,
  onClearCreateSignal,
  notify,
}: {
  mode: 'customers' | 'suppliers';
  openCreateSignal?: boolean;
  onClearCreateSignal?: () => void;
  notify: (type: 'success' | 'error', msg: string) => void;
}) {
  const { profile, isFinance } = useAuth();
  const { customers, suppliers, salesInvoices, purchaseInvoices, payments, settings, refreshAll } = useErpData();

  const [search, setSearch] = useState('');
  const [modalOpen, setModalOpen] = useState(false);
  const [editingCustomer, setEditingCustomer] = useState<Customer | null>(null);
  const [editingSupplier, setEditingSupplier] = useState<Supplier | null>(null);
  const [ledgerParty, setLedgerParty] = useState<{ id: string; name: string; type: 'customer' | 'supplier' } | null>(null);

  // Common form state
  const [name, setName] = useState('');
  const [businessName, setBusinessName] = useState('');
  const [mobile, setMobile] = useState('');
  const [whatsapp, setWhatsapp] = useState('');
  const [email, setEmail] = useState('');
  const [address, setAddress] = useState('');
  const [gstin, setGstin] = useState('');
  const [pan, setPan] = useState('');
  const [stateCode, setStateCode] = useState('27');
  const [customerType, setCustomerType] = useState<'B2B' | 'B2C'>('B2B');
  const [creditLimit, setCreditLimit] = useState('100000');
  const [termsDays, setTermsDays] = useState('15');
  const [openingBalance, setOpeningBalance] = useState('0');
  const [bankName, setBankName] = useState('');
  const [accountNo, setAccountNo] = useState('');
  const [ifsc, setIfsc] = useState('');
  const [notes, setNotes] = useState('');
  const [nextFollowUp, setNextFollowUp] = useState('');

  useEffect(() => {
    if (openCreateSignal) {
      setModalOpen(true);
      onClearCreateSignal?.();
    }
  }, [openCreateSignal, onClearCreateSignal]);

  const resetForm = () => {
    setEditingCustomer(null);
    setEditingSupplier(null);
    setName('');
    setBusinessName('');
    setMobile('');
    setWhatsapp('');
    setEmail('');
    setAddress('');
    setGstin('');
    setPan('');
    setStateCode(settings.stateCode || '27');
    setCustomerType('B2B');
    setCreditLimit('100000');
    setTermsDays('15');
    setOpeningBalance('0');
    setBankName('');
    setAccountNo('');
    setIfsc('');
    setNotes('');
    setNextFollowUp('');
  };

  const handleSave = async () => {
    if (!profile) return;
    if (!name.trim()) {
      notify('error', mode === 'customers' ? 'Customer name is required.' : 'Company name is required.');
      return;
    }
    const stateObj = INDIAN_STATES.find((s) => s.code === stateCode) || INDIAN_STATES[0];
    try {
      if (mode === 'customers') {
        const data = {
          customerCode: editingCustomer?.customerCode || `CUS-${String(customers.length + 1).padStart(4, '0')}`,
          name: name.trim(),
          businessName: businessName.trim(),
          mobile: mobile.trim(),
          whatsapp: whatsapp.trim() || mobile.trim(),
          email: email.trim(),
          billingAddress: address.trim(),
          gstin: gstin.trim().toUpperCase(),
          pan: pan.trim().toUpperCase(),
          state: stateObj.name,
          stateCode: stateObj.code,
          customerType,
          creditLimit: Number(creditLimit) || 0,
          paymentTermsDays: Number(termsDays) || 15,
          openingBalance: Number(openingBalance) || 0,
          outstandingBalance: editingCustomer ? editingCustomer.outstandingBalance : Number(openingBalance) || 0,
          notes: notes.trim(),
          nextFollowUp: nextFollowUp || '',
        };
        if (editingCustomer) {
          await updateDoc(doc(db, 'customers', editingCustomer.id), { ...data, updatedAt: serverTimestamp() });
          await logAudit('UPDATE_CUSTOMER', 'customer', editingCustomer.id, `Updated customer ${data.name}`, profile);
        } else {
          const id = generateId('cus');
          await setDoc(doc(db, 'customers', id), {
            ...data,
            createdBy: profile.uid,
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          });
          await logAudit('CREATE_CUSTOMER', 'customer', id, `Created customer ${data.name}`, profile);
        }
      } else {
        const data = {
          supplierCode: editingSupplier?.supplierCode || `SUP-${String(suppliers.length + 1).padStart(4, '0')}`,
          companyName: name.trim(),
          contactPerson: businessName.trim(),
          mobile: mobile.trim(),
          email: email.trim(),
          address: address.trim(),
          gstin: gstin.trim().toUpperCase(),
          pan: pan.trim().toUpperCase(),
          state: stateObj.name,
          stateCode: stateObj.code,
          bankName: bankName.trim(),
          accountNo: accountNo.trim(),
          ifsc: ifsc.trim().toUpperCase(),
          paymentTermsDays: Number(termsDays) || 30,
          openingBalance: Number(openingBalance) || 0,
          outstandingPayable: editingSupplier ? editingSupplier.outstandingPayable : Number(openingBalance) || 0,
          notes: notes.trim(),
          status: 'active' as const,
        };
        if (editingSupplier) {
          await updateDoc(doc(db, 'suppliers', editingSupplier.id), { ...data, updatedAt: serverTimestamp() });
          await logAudit('UPDATE_SUPPLIER', 'supplier', editingSupplier.id, `Updated supplier ${data.companyName}`, profile);
        } else {
          const id = generateId('sup');
          await setDoc(doc(db, 'suppliers', id), {
            ...data,
            createdBy: profile.uid,
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          });
          await logAudit('CREATE_SUPPLIER', 'supplier', id, `Created supplier ${data.companyName}`, profile);
        }
      }
      await refreshAll();
      setModalOpen(false);
      notify('success', `${mode === 'customers' ? 'Customer' : 'Supplier'} saved.`);
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'Save failed.');
    }
  };

  const ledgerEntries = useMemo(() => {
    if (!ledgerParty) return [];
    const rows: { date: string; ref: string; desc: string; debit: number; credit: number }[] = [];
    if (ledgerParty.type === 'customer') {
      for (const inv of salesInvoices) {
        if (inv.customerId === ledgerParty.id && inv.status !== 'cancelled' && ['tax_invoice', 'bill_of_supply', 'export'].includes(inv.docType)) {
          rows.push({ date: inv.invoiceDate, ref: inv.invoiceNo, desc: 'Sales Invoice', debit: inv.grandTotal, credit: 0 });
        }
      }
      for (const p of payments) {
        if (p.partyId === ledgerParty.id && p.paymentType === 'receipt') {
          rows.push({ date: p.paymentDate, ref: p.voucherNo, desc: `Payment (${p.paymentMode.toUpperCase()})`, debit: 0, credit: p.amount });
        }
      }
    } else {
      for (const po of purchaseInvoices) {
        if (po.supplierId === ledgerParty.id && po.status !== 'cancelled' && po.docType === 'purchase_invoice') {
          rows.push({ date: po.docDate, ref: po.docNo, desc: 'Purchase Invoice', debit: 0, credit: po.grandTotal });
        }
      }
      for (const p of payments) {
        if (p.partyId === ledgerParty.id && p.paymentType === 'payment') {
          rows.push({ date: p.paymentDate, ref: p.voucherNo, desc: `Payment (${p.paymentMode.toUpperCase()})`, debit: p.amount, credit: 0 });
        }
      }
    }
    return rows.sort((a, b) => a.date.localeCompare(b.date));
  }, [ledgerParty, salesInvoices, purchaseInvoices, payments]);

  const list = mode === 'customers' ? customers : suppliers;
  const filteredCustomers = useMemo(() => {
    const q = search.toLowerCase();
    return customers.filter(
      (c) =>
        !q ||
        c.name.toLowerCase().includes(q) ||
        (c.businessName || '').toLowerCase().includes(q) ||
        (c.mobile || '').toLowerCase().includes(q) ||
        (c.gstin || '').toLowerCase().includes(q)
    );
  }, [customers, search]);

  const filteredSuppliers = useMemo(() => {
    const q = search.toLowerCase();
    return suppliers.filter(
      (s) =>
        !q ||
        s.companyName.toLowerCase().includes(q) ||
        (s.contactPerson || '').toLowerCase().includes(q) ||
        (s.mobile || '').toLowerCase().includes(q)
    );
  }, [suppliers, search]);

  const totalOutstanding =
    mode === 'customers'
      ? customers.reduce((s, c) => s + Math.max(0, c.outstandingBalance || 0), 0)
      : suppliers.reduce((s, x) => s + Math.max(0, x.outstandingPayable || 0), 0);

  return (
    <div className="space-y-5">
      <PageHeader
        title={mode === 'customers' ? 'Customers (CRM)' : 'Suppliers & Vendors'}
        subtitle={
          mode === 'customers'
            ? 'Manage B2B/B2C accounts, credit limits, follow-ups, GSTINs, statements, and payment reminders'
            : 'Track hardware vendors, bank details, payables, GSTINs, and supplier statements'
        }
        actions={
          <>
            <button
              onClick={() => {
                if (mode === 'customers') {
                  downloadCSV(
                    `Customers_${todayISO()}`,
                    ['Code', 'Name', 'Business', 'Type', 'Mobile', 'GSTIN', 'State', 'Outstanding'],
                    customers.map((c) => [c.customerCode, c.name, c.businessName || '', c.customerType, c.mobile || '', c.gstin || '', c.state || '', c.outstandingBalance])
                  );
                } else {
                  downloadCSV(
                    `Suppliers_${todayISO()}`,
                    ['Code', 'Company', 'Contact', 'Mobile', 'GSTIN', 'State', 'Outstanding Payable'],
                    suppliers.map((s) => [s.supplierCode, s.companyName, s.contactPerson || '', s.mobile || '', s.gstin || '', s.state || '', s.outstandingPayable])
                  );
                }
              }}
              className={btnSecondary}
            >
              <Download className="w-4 h-4" /> Export CSV
            </button>
            <button
              onClick={() => {
                resetForm();
                setModalOpen(true);
              }}
              disabled={mode === 'suppliers' && !isFinance}
              className={btnPrimary}
            >
              <Plus className="w-4 h-4" /> Add {mode === 'customers' ? 'Customer' : 'Supplier'}
            </button>
          </>
        }
      />

      <div className="grid grid-cols-2 sm:grid-cols-3 gap-4">
        <KpiCard label={mode === 'customers' ? 'Total Customers' : 'Total Suppliers'} value={String(list.length)} />
        <KpiCard
          label={mode === 'customers' ? 'Total Receivables' : 'Total Payables'}
          value={formatINR(totalOutstanding, 0)}
          tone={totalOutstanding > 0 ? 'warning' : 'positive'}
        />
        <KpiCard
          label={mode === 'customers' ? 'B2B Accounts (GST)' : 'Active Vendors'}
          value={String(mode === 'customers' ? customers.filter((c) => c.customerType === 'B2B').length : suppliers.filter((s) => s.status === 'active').length)}
        />
      </div>

      <div className="relative max-w-sm">
        <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
        <input value={search} onChange={(e) => setSearch(e.target.value)} placeholder={`Search ${mode}...`} className={`${inputCls} pl-9`} />
      </div>

      {list.length === 0 ? (
        <EmptyState
          title={`No ${mode} added yet`}
          description={`Add your first ${mode === 'customers' ? 'customer' : 'supplier'} to streamline GST billing and track real-time ledger balances.`}
          action={<button onClick={() => { resetForm(); setModalOpen(true); }} className={btnPrimary}><Plus className="w-4 h-4" /> Add First {mode === 'customers' ? 'Customer' : 'Supplier'}</button>}
        />
      ) : mode === 'customers' ? (
        <TableShell>
          <table className="w-full text-sm">
            <thead className="bg-slate-50 dark:bg-slate-900/60 border-b border-slate-200 dark:border-slate-800 text-xs text-slate-500">
              <tr>
                <th className="text-left font-medium px-4 py-3">Customer</th>
                <th className="text-left font-medium px-4 py-3">Contact</th>
                <th className="text-left font-medium px-4 py-3">GSTIN / State</th>
                <th className="text-left font-medium px-4 py-3">Follow-Up</th>
                <th className="text-right font-medium px-4 py-3">Outstanding</th>
                <th className="text-right font-medium px-4 py-3">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {filteredCustomers.map((c) => (
                <tr key={c.id} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40">
                  <td className="px-4 py-3">
                    <div className="font-medium">{c.businessName || c.name}</div>
                    <div className="text-xs text-slate-500">{c.customerCode} · {c.customerType} · {c.name}</div>
                  </td>
                  <td className="px-4 py-3 text-xs">
                    <div>{c.mobile || '—'}</div>
                    <div className="text-slate-500">{c.email || ''}</div>
                  </td>
                  <td className="px-4 py-3 text-xs">
                    <div className="font-mono">{c.gstin || 'Unregistered'}</div>
                    <div className="text-slate-500">{c.state} ({c.stateCode})</div>
                  </td>
                  <td className="px-4 py-3 text-xs text-slate-600 dark:text-slate-400">
                    {c.nextFollowUp ? formatDateIN(c.nextFollowUp) : '—'}
                  </td>
                  <td className="px-4 py-3 text-right font-mono font-semibold tabular-nums text-amber-700 dark:text-amber-400">
                    {formatINR(c.outstandingBalance || 0)}
                  </td>
                  <td className="px-4 py-3 text-right">
                    <div className="flex justify-end gap-1">
                      <button
                        onClick={() => setLedgerParty({ id: c.id, name: c.businessName || c.name, type: 'customer' })}
                        title="Customer Ledger"
                        className="p-1.5 rounded hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                      >
                        <BookOpen className="w-4 h-4" />
                      </button>
                      {c.outstandingBalance > 0 && c.mobile && (
                        <a
                          href={buildWhatsAppLink(
                            c.whatsapp || c.mobile,
                            `Dear ${c.name}, gentle payment reminder from ${settings.companyName || 'Shree Car Accessories'}. Outstanding balance: ${formatINR(c.outstandingBalance)}. Please ignore if already paid.`
                          )}
                          target="_blank"
                          rel="noopener noreferrer"
                          title="Send WhatsApp Reminder"
                          className="p-1.5 rounded hover:bg-emerald-50 text-emerald-700"
                        >
                          <Share2 className="w-4 h-4" />
                        </a>
                      )}
                      <button
                        onClick={() => {
                          setEditingCustomer(c);
                          setName(c.name);
                          setBusinessName(c.businessName || '');
                          setMobile(c.mobile || '');
                          setWhatsapp(c.whatsapp || '');
                          setEmail(c.email || '');
                          setAddress(c.billingAddress || '');
                          setGstin(c.gstin || '');
                          setPan(c.pan || '');
                          setStateCode(c.stateCode || '27');
                          setCustomerType(c.customerType);
                          setCreditLimit(String(c.creditLimit || 0));
                          setTermsDays(String(c.paymentTermsDays || 15));
                          setOpeningBalance(String(c.openingBalance || 0));
                          setNotes(c.notes || '');
                          setNextFollowUp(c.nextFollowUp || '');
                          setModalOpen(true);
                        }}
                        className="text-xs font-medium text-blue-700 dark:text-blue-400 hover:underline px-2 cursor-pointer"
                      >
                        Edit
                      </button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </TableShell>
      ) : (
        <TableShell>
          <table className="w-full text-sm">
            <thead className="bg-slate-50 dark:bg-slate-900/60 border-b border-slate-200 dark:border-slate-800 text-xs text-slate-500">
              <tr>
                <th className="text-left font-medium px-4 py-3">Supplier</th>
                <th className="text-left font-medium px-4 py-3">Contact</th>
                <th className="text-left font-medium px-4 py-3">GSTIN / Bank</th>
                <th className="text-right font-medium px-4 py-3">Outstanding Payable</th>
                <th className="text-right font-medium px-4 py-3">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {filteredSuppliers.map((s) => (
                <tr key={s.id} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40">
                  <td className="px-4 py-3">
                    <div className="font-medium">{s.companyName}</div>
                    <div className="text-xs text-slate-500">{s.supplierCode} · {s.contactPerson || '—'}</div>
                  </td>
                  <td className="px-4 py-3 text-xs">
                    <div>{s.mobile || '—'}</div>
                    <div className="text-slate-500">{s.email || ''}</div>
                  </td>
                  <td className="px-4 py-3 text-xs">
                    <div className="font-mono">{s.gstin || 'Unregistered'}</div>
                    <div className="text-slate-500">{s.bankName ? `${s.bankName} · ${s.ifsc || ''}` : s.state}</div>
                  </td>
                  <td className="px-4 py-3 text-right font-mono font-semibold tabular-nums">
                    {formatINR(s.outstandingPayable || 0)}
                  </td>
                  <td className="px-4 py-3 text-right">
                    <button
                      onClick={() => setLedgerParty({ id: s.id, name: s.companyName, type: 'supplier' })}
                      className="text-xs font-medium text-blue-700 dark:text-blue-400 hover:underline px-2 cursor-pointer"
                    >
                      Ledger
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </TableShell>
      )}

      {/* Add/Edit Modal */}
      <Modal
        open={modalOpen}
        title={mode === 'customers' ? (editingCustomer ? 'Edit Customer' : 'Add Customer') : editingSupplier ? 'Edit Supplier' : 'Add Supplier'}
        onClose={() => setModalOpen(false)}
        size="lg"
      >
        <div className="space-y-4">
          <div className="grid sm:grid-cols-2 gap-4">
            <Field label={mode === 'customers' ? 'Customer / Contact Name' : 'Supplier Company Name'} required>
              <input value={name} onChange={(e) => setName(e.target.value)} className={inputCls} />
            </Field>
            <Field label={mode === 'customers' ? 'Business Name' : 'Contact Person'}>
              <input value={businessName} onChange={(e) => setBusinessName(e.target.value)} className={inputCls} />
            </Field>
          </div>
          <div className="grid sm:grid-cols-3 gap-4">
            <Field label="Mobile"><input value={mobile} onChange={(e) => setMobile(e.target.value)} className={inputCls} /></Field>
            <Field label="Email"><input value={email} onChange={(e) => setEmail(e.target.value)} className={inputCls} /></Field>
            <Field label="State">
              <select value={stateCode} onChange={(e) => setStateCode(e.target.value)} className={inputCls}>
                {INDIAN_STATES.map((s) => <option key={s.code} value={s.code}>{s.code} — {s.name}</option>)}
              </select>
            </Field>
          </div>
          <div className="grid sm:grid-cols-3 gap-4">
            <Field label="GSTIN"><input value={gstin} onChange={(e) => setGstin(e.target.value.toUpperCase())} className={`${inputCls} font-mono`} /></Field>
            <Field label="PAN"><input value={pan} onChange={(e) => setPan(e.target.value.toUpperCase())} className={`${inputCls} font-mono`} /></Field>
            {mode === 'customers' ? (
              <Field label="Customer Type">
                <select value={customerType} onChange={(e) => setCustomerType(e.target.value as 'B2B' | 'B2C')} className={inputCls}>
                  <option value="B2B">B2B (Business / GST)</option>
                  <option value="B2C">B2C (Retail / Individual)</option>
                </select>
              </Field>
            ) : (
              <Field label="Payment Terms (Days)"><input type="number" value={termsDays} onChange={(e) => setTermsDays(e.target.value)} className={inputCls} /></Field>
            )}
          </div>
          <Field label="Address"><input value={address} onChange={(e) => setAddress(e.target.value)} className={inputCls} /></Field>
          {mode === 'customers' ? (
            <div className="grid sm:grid-cols-3 gap-4">
              <Field label="Credit Limit (₹)"><input type="number" value={creditLimit} onChange={(e) => setCreditLimit(e.target.value)} className={`${inputCls} font-mono`} /></Field>
              <Field label="Opening Balance (₹)"><input type="number" value={openingBalance} onChange={(e) => setOpeningBalance(e.target.value)} className={`${inputCls} font-mono`} /></Field>
              <Field label="Next Follow-Up"><input type="date" value={nextFollowUp} onChange={(e) => setNextFollowUp(e.target.value)} className={inputCls} /></Field>
            </div>
          ) : (
            <div className="grid sm:grid-cols-3 gap-4">
              <Field label="Bank Name"><input value={bankName} onChange={(e) => setBankName(e.target.value)} className={inputCls} /></Field>
              <Field label="Account Number"><input value={accountNo} onChange={(e) => setAccountNo(e.target.value)} className={`${inputCls} font-mono`} /></Field>
              <Field label="IFSC Code"><input value={ifsc} onChange={(e) => setIfsc(e.target.value.toUpperCase())} className={`${inputCls} font-mono`} /></Field>
            </div>
          )}
          <Field label="Notes"><textarea rows={2} value={notes} onChange={(e) => setNotes(e.target.value)} className={inputCls} /></Field>
          <div className="flex justify-end gap-2">
            <button onClick={() => setModalOpen(false)} className={btnSecondary}>Cancel</button>
            <button onClick={() => void handleSave()} className={btnPrimary}>Save</button>
          </div>
        </div>
      </Modal>

      {/* Party Ledger Modal */}
      <Modal
        open={Boolean(ledgerParty)}
        title={`Account Statement · ${ledgerParty?.name || ''}`}
        subtitle="Real-time ledger compiled from invoices and recorded payments"
        onClose={() => setLedgerParty(null)}
        size="lg"
      >
        {ledgerEntries.length === 0 ? (
          <div className="py-8 text-center text-sm text-slate-500">No posted transactions for this party yet.</div>
        ) : (
          <table className="w-full text-sm">
            <thead className="bg-slate-50 dark:bg-slate-900 border-b border-slate-200 dark:border-slate-800 text-xs text-slate-500">
              <tr>
                <th className="text-left p-2.5">Date</th>
                <th className="text-left p-2.5">Ref</th>
                <th className="text-left p-2.5">Particulars</th>
                <th className="text-right p-2.5">Debit</th>
                <th className="text-right p-2.5">Credit</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {ledgerEntries.map((r, i) => (
                <tr key={i}>
                  <td className="p-2.5">{formatDateIN(r.date)}</td>
                  <td className="p-2.5 font-mono text-xs">{r.ref}</td>
                  <td className="p-2.5">{r.desc}</td>
                  <td className="p-2.5 text-right font-mono">{r.debit ? formatINR(r.debit) : '—'}</td>
                  <td className="p-2.5 text-right font-mono">{r.credit ? formatINR(r.credit) : '—'}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </Modal>
    </div>
  );
}

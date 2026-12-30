import { useEffect, useMemo, useState } from 'react';
import { doc, serverTimestamp, setDoc } from 'firebase/firestore';
import { Plus, CheckCircle2, XCircle, Download } from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import { useErpData } from '../contexts/ErpDataContext';
import { approveExpenseAtomic, logAudit, recordPaymentAtomic } from '../lib/erpService';
import { db } from '../lib/firebase';
import { downloadCSV, formatDateIN, formatINR, generateId, round2, todayISO } from '../lib/indianFormat';
import { EXPENSE_CATEGORIES, type ExpenseRecord, type JournalLine } from '../lib/types';
import {
  btnPrimary,
  btnSecondary,
  EmptyState,
  Field,
  inputCls,
  KpiCard,
  Modal,
  PageHeader,
  StatusText,
  TableShell,
} from '../components/ui/Primitives';

export function AccountingFinanceModule({
  mode,
  openExpenseSignal,
  openPaymentSignal,
  onClearSignals,
  notify,
}: {
  mode: 'accounting' | 'expenses' | 'payments' | 'banking';
  openExpenseSignal?: boolean;
  openPaymentSignal?: boolean;
  onClearSignals?: () => void;
  notify: (type: 'success' | 'error', msg: string) => void;
}) {
  const { profile, isOwnerOrManager, isFinance } = useAuth();
  const { accounts, journalEntries, expenses, payments, customers, suppliers, settings, kpis, refreshAll } = useErpData();

  const [acctTab, setAcctTab] = useState<'journals' | 'coa' | 'trial' | 'pnl' | 'balance'>('journals');
  const [jeOpen, setJeOpen] = useState(false);
  const [jeDate, setJeDate] = useState(todayISO());
  const [jeNarration, setJeNarration] = useState('');
  const [jeLines, setJeLines] = useState<JournalLine[]>([
    { accountCode: '1001', accountName: 'Cash in Hand', debit: 0, credit: 0 },
    { accountCode: '3001', accountName: 'Owner Capital', debit: 0, credit: 0 },
  ]);

  const [expOpen, setExpOpen] = useState(false);
  const [expTitle, setExpTitle] = useState('');
  const [expCategory, setExpCategory] = useState(EXPENSE_CATEGORIES[0]);
  const [expVendor, setExpVendor] = useState('');
  const [expDate, setExpDate] = useState(todayISO());
  const [expAmount, setExpAmount] = useState('');
  const [expGstRate, setExpGstRate] = useState('0');
  const [expMode, setExpMode] = useState<'cash' | 'upi' | 'bank' | 'cheque' | 'online'>('upi');
  const [expNotes, setExpNotes] = useState('');

  const [payOpen, setPayOpen] = useState(false);
  const [payType, setPayType] = useState<'receipt' | 'payment' | 'contra'>('receipt');
  const [partyId, setPartyId] = useState('');
  const [partyName, setPartyName] = useState('');
  const [payAmount, setPayAmount] = useState('');
  const [payMode, setPayMode] = useState<'upi' | 'bank' | 'cash' | 'cheque' | 'online'>('upi');
  const [payRef, setPayRef] = useState('');
  const [payDate, setPayDate] = useState(todayISO());
  const [payNotes, setPayNotes] = useState('');

  useEffect(() => {
    if (openExpenseSignal) {
      setExpOpen(true);
      onClearSignals?.();
    }
  }, [openExpenseSignal, onClearSignals]);

  useEffect(() => {
    if (openPaymentSignal) {
      setPayOpen(true);
      onClearSignals?.();
    }
  }, [openPaymentSignal, onClearSignals]);

  // Compute live ledger balances from Journal Entries
  const accountBalances = useMemo(() => {
    const map = new Map<string, { code: string; name: string; group: string; debit: number; credit: number; balance: number }>();
    for (const a of accounts) {
      map.set(a.code, { code: a.code, name: a.name, group: a.group, debit: 0, credit: 0, balance: 0 });
    }
    for (const je of journalEntries) {
      for (const l of je.lines || []) {
        if (!map.has(l.accountCode)) {
          map.set(l.accountCode, { code: l.accountCode, name: l.accountName, group: 'asset', debit: 0, credit: 0, balance: 0 });
        }
        const entry = map.get(l.accountCode)!;
        entry.debit = round2(entry.debit + (l.debit || 0));
        entry.credit = round2(entry.credit + (l.credit || 0));
      }
    }
    for (const entry of map.values()) {
      entry.balance = round2(entry.debit - entry.credit);
    }
    return Array.from(map.values()).sort((a, b) => a.code.localeCompare(b.code));
  }, [accounts, journalEntries]);

  const trialDebit = round2(accountBalances.reduce((s, a) => s + a.debit, 0));
  const trialCredit = round2(accountBalances.reduce((s, a) => s + a.credit, 0));

  const handleSaveJournal = async () => {
    if (!profile || !isFinance) return;
    const cleanLines = jeLines.filter((l) => l.debit > 0 || l.credit > 0);
    const td = round2(cleanLines.reduce((s, l) => s + (Number(l.debit) || 0), 0));
    const tc = round2(cleanLines.reduce((s, l) => s + (Number(l.credit) || 0), 0));
    if (cleanLines.length < 2 || td <= 0 || Math.abs(td - tc) >= 0.01) {
      notify('error', `Journal entry must balance. Debit: ${formatINR(td)}, Credit: ${formatINR(tc)}.`);
      return;
    }
    try {
      const id = generateId('je');
      const entryNo = `JV-${String(journalEntries.length + 1).padStart(4, '0')}`;
      await setDoc(doc(db, 'journal_entries', id), {
        entryNo,
        entryDate: jeDate,
        financialYear: settings.financialYear,
        voucherType: 'journal',
        narration: jeNarration.trim() || 'Manual journal entry',
        lines: cleanLines,
        totalDebit: td,
        totalCredit: tc,
        createdBy: profile.uid,
        createdAt: serverTimestamp(),
      });
      await logAudit('CREATE_JOURNAL', 'journal_entry', id, `Manual JE ${entryNo} (₹${td.toFixed(2)})`, profile);
      await refreshAll();
      setJeOpen(false);
      notify('success', `Balanced journal entry ${entryNo} posted.`);
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'Failed to post journal.');
    }
  };

  const handleSaveExpense = async () => {
    if (!profile) return;
    const amt = round2(Number(expAmount));
    if (!expTitle.trim() || amt <= 0) {
      notify('error', 'Enter expense title and positive amount.');
      return;
    }
    const rate = Number(expGstRate) || 0;
    const gstAmount = round2(amt * (rate / 100));
    const totalAmount = round2(amt + gstAmount);
    const voucherNo = `EXP-${String(expenses.length + 1).padStart(4, '0')}`;
    const id = generateId('exp');
    const autoApprove = isOwnerOrManager && totalAmount < 25000;
    try {
      await setDoc(doc(db, 'expenses', id), {
        voucherNo,
        category: expCategory,
        title: expTitle.trim(),
        vendorName: expVendor.trim(),
        expenseDate: expDate,
        amount: amt,
        gstRate: rate,
        gstAmount,
        totalAmount,
        paymentMode: expMode,
        status: 'pending',
        notes: expNotes.trim(),
        createdBy: profile.uid,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      if (autoApprove) {
        const expRec: ExpenseRecord = {
          id,
          voucherNo,
          category: expCategory,
          title: expTitle.trim(),
          expenseDate: expDate,
          amount: amt,
          gstRate: rate,
          gstAmount,
          totalAmount,
          paymentMode: expMode,
          status: 'pending',
          createdBy: profile.uid,
        };
        await approveExpenseAtomic(expRec, 'approved', profile);
      }
      await refreshAll();
      setExpOpen(false);
      setExpTitle('');
      setExpAmount('');
      setExpVendor('');
      setExpNotes('');
      notify('success', autoApprove ? `Expense ${voucherNo} recorded & posted.` : `Expense ${voucherNo} submitted for Owner approval.`);
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'Expense save failed.');
    }
  };

  const handleSavePayment = async () => {
    if (!profile) return;
    const amt = round2(Number(payAmount));
    if (!partyName.trim() || amt <= 0) {
      notify('error', 'Enter party name and valid amount.');
      return;
    }
    try {
      const voucherNo = `${payType === 'receipt' ? 'SCA/RCP/' : payType === 'payment' ? 'SCA/PAY/' : 'SCA/CNT/'}${String(payments.length + 1).padStart(4, '0')}`;
      await recordPaymentAtomic({
        payment: {
          voucherNo,
          paymentType: payType,
          partyType: payType === 'receipt' ? 'customer' : payType === 'payment' ? 'supplier' : 'internal',
          partyId: partyId || undefined,
          partyName: partyName.trim(),
          amount: amt,
          paymentMode: payMode,
          referenceNo: payRef.trim() || undefined,
          paymentDate: payDate,
          notes: payNotes.trim() || undefined,
        },
        profile,
        settings,
      });
      await refreshAll();
      setPayOpen(false);
      setPartyId('');
      setPartyName('');
      setPayAmount('');
      setPayRef('');
      setPayNotes('');
      notify('success', `Voucher ${voucherNo} recorded and posted to ledger.`);
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'Payment failed.');
    }
  };

  if (mode === 'expenses') {
    return (
      <div className="space-y-5">
        <PageHeader
          title="Expense Management"
          subtitle="Track operating expenses, GST input tax, and approval workflows (auto-posted to general ledger on approval)"
          actions={
            <button onClick={() => setExpOpen(true)} className={btnPrimary}>
              <Plus className="w-4 h-4" /> Log Expense
            </button>
          }
        />
        <div className="grid grid-cols-2 lg:grid-cols-3 gap-4">
          <KpiCard label="Total Approved Expenses" value={formatINR(expenses.filter((e) => e.status === 'approved').reduce((s, e) => s + e.totalAmount, 0), 0)} />
          <KpiCard label="Pending Approval" value={String(expenses.filter((e) => e.status === 'pending').length)} tone="warning" />
          <KpiCard label="Total Expense Entries" value={String(expenses.length)} />
        </div>
        {expenses.length === 0 ? (
          <EmptyState title="No expenses logged" description="Record office rent, electricity, fuel, transport, internet, or maintenance expenses." />
        ) : (
          <TableShell>
            <table className="w-full text-sm">
              <thead className="bg-slate-50 dark:bg-slate-900/60 border-b border-slate-200 dark:border-slate-800 text-xs text-slate-500">
                <tr>
                  <th className="text-left font-medium px-4 py-3">Voucher</th>
                  <th className="text-left font-medium px-4 py-3">Date</th>
                  <th className="text-left font-medium px-4 py-3">Title &amp; Category</th>
                  <th className="text-left font-medium px-4 py-3">Mode</th>
                  <th className="text-right font-medium px-4 py-3">Total (₹)</th>
                  <th className="text-left font-medium px-4 py-3">Status</th>
                  <th className="text-right font-medium px-4 py-3">Approval</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {expenses.map((e) => (
                  <tr key={e.id}>
                    <td className="px-4 py-3 font-mono text-xs">{e.voucherNo}</td>
                    <td className="px-4 py-3">{formatDateIN(e.expenseDate)}</td>
                    <td className="px-4 py-3">
                      <div className="font-medium">{e.title}</div>
                      <div className="text-xs text-slate-500">{e.category}{e.vendorName ? ` · ${e.vendorName}` : ''}</div>
                    </td>
                    <td className="px-4 py-3 uppercase text-xs">{e.paymentMode}</td>
                    <td className="px-4 py-3 text-right font-mono font-semibold">{formatINR(e.totalAmount)}</td>
                    <td className="px-4 py-3"><StatusText status={e.status} /></td>
                    <td className="px-4 py-3 text-right">
                      {e.status === 'pending' && isOwnerOrManager && (
                        <div className="flex justify-end gap-1">
                          <button onClick={() => void approveExpenseAtomic(e, 'approved', profile!).then(refreshAll)} title="Approve" className="p-1 text-emerald-700 hover:bg-emerald-50 rounded cursor-pointer"><CheckCircle2 className="w-4 h-4" /></button>
                          <button onClick={() => void approveExpenseAtomic(e, 'rejected', profile!).then(refreshAll)} title="Reject" className="p-1 text-red-600 hover:bg-red-50 rounded cursor-pointer"><XCircle className="w-4 h-4" /></button>
                        </div>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </TableShell>
        )}

        <Modal open={expOpen} title="Log Business Expense" onClose={() => setExpOpen(false)} size="md">
          <div className="space-y-4">
            <div className="grid sm:grid-cols-2 gap-4">
              <Field label="Title" required><input value={expTitle} onChange={(e) => setExpTitle(e.target.value)} placeholder="e.g., Site Fuel / Office Rent" className={inputCls} /></Field>
              <Field label="Category">
                <select value={expCategory} onChange={(e) => setExpCategory(e.target.value)} className={inputCls}>
                  {EXPENSE_CATEGORIES.map((c) => <option key={c} value={c}>{c}</option>)}
                </select>
              </Field>
            </div>
            <div className="grid sm:grid-cols-3 gap-4">
              <Field label="Base Amount (₹)" required><input type="number" value={expAmount} onChange={(e) => setExpAmount(e.target.value)} className={`${inputCls} font-mono`} /></Field>
              <Field label="GST %"><select value={expGstRate} onChange={(e) => setExpGstRate(e.target.value)} className={inputCls}>{[0, 5, 12, 18, 28].map((r) => <option key={r} value={r}>{r}%</option>)}</select></Field>
              <Field label="Date"><input type="date" value={expDate} onChange={(e) => setExpDate(e.target.value)} className={inputCls} /></Field>
            </div>
            <div className="grid sm:grid-cols-2 gap-4">
              <Field label="Payment Mode">
                <select value={expMode} onChange={(e) => setExpMode(e.target.value as typeof expMode)} className={inputCls}>
                  <option value="upi">UPI</option><option value="bank">Bank Transfer</option><option value="cash">Cash</option><option value="cheque">Cheque</option><option value="online">Online</option>
                </select>
              </Field>
              <Field label="Vendor / Payee"><input value={expVendor} onChange={(e) => setExpVendor(e.target.value)} className={inputCls} /></Field>
            </div>
            <Field label="Notes"><textarea rows={2} value={expNotes} onChange={(e) => setExpNotes(e.target.value)} className={inputCls} /></Field>
            <div className="flex justify-end gap-2">
              <button onClick={() => setExpOpen(false)} className={btnSecondary}>Cancel</button>
              <button onClick={() => void handleSaveExpense()} className={btnPrimary}>Save Expense</button>
            </div>
          </div>
        </Modal>
      </div>
    );
  }

  if (mode === 'payments' || mode === 'banking') {
    const bankLines = journalEntries.flatMap((je) =>
      (je.lines || [])
        .filter((l) => l.accountCode === '1002')
        .map((l) => ({ date: je.entryDate, ref: je.referenceNo || je.entryNo, narration: je.narration || '', debit: l.debit, credit: l.credit }))
    );
    return (
      <div className="space-y-5">
        <PageHeader
          title={mode === 'banking' ? 'Banking & Cash Book' : 'Payments & Receipts'}
          subtitle="Customer receipts, supplier payments, contra transfers, and live Cash/Bank book balances"
          actions={
            <button onClick={() => setPayOpen(true)} className={btnPrimary}>
              <Plus className="w-4 h-4" /> Record Voucher
            </button>
          }
        />
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
          <KpiCard label="Cash Balance (1001)" value={formatINR(kpis.cashBalance, 0)} />
          <KpiCard label="Bank Balance (1002)" value={formatINR(kpis.bankBalance, 0)} tone="accent" />
          <KpiCard label="Total Receipts" value={formatINR(payments.filter((p) => p.paymentType === 'receipt').reduce((s, p) => s + p.amount, 0), 0)} tone="positive" />
          <KpiCard label="Total Paid Out" value={formatINR(payments.filter((p) => p.paymentType === 'payment').reduce((s, p) => s + p.amount, 0), 0)} />
        </div>

        {mode === 'banking' ? (
          <TableShell>
            <table className="w-full text-sm">
              <thead className="bg-slate-50 dark:bg-slate-900/60 border-b border-slate-200 dark:border-slate-800 text-xs text-slate-500">
                <tr>
                  <th className="text-left font-medium px-4 py-3">Date</th>
                  <th className="text-left font-medium px-4 py-3">Reference</th>
                  <th className="text-left font-medium px-4 py-3">Description</th>
                  <th className="text-right font-medium px-4 py-3">Deposit (DR)</th>
                  <th className="text-right font-medium px-4 py-3">Withdrawal (CR)</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {bankLines.map((b, idx) => (
                  <tr key={idx}>
                    <td className="px-4 py-3">{formatDateIN(b.date)}</td>
                    <td className="px-4 py-3 font-mono text-xs">{b.ref}</td>
                    <td className="px-4 py-3">{b.narration}</td>
                    <td className="px-4 py-3 text-right font-mono text-emerald-700 dark:text-emerald-400">{b.debit ? formatINR(b.debit) : '—'}</td>
                    <td className="px-4 py-3 text-right font-mono text-red-600 dark:text-red-400">{b.credit ? formatINR(b.credit) : '—'}</td>
                  </tr>
                ))}
                {bankLines.length === 0 && (
                  <tr><td colSpan={5} className="px-4 py-10 text-center text-slate-500">No bank book entries yet.</td></tr>
                )}
              </tbody>
            </table>
          </TableShell>
        ) : payments.length === 0 ? (
          <EmptyState title="No payment vouchers recorded" description="Record customer receipts, supplier payments, or cash-to-bank contra transfers." />
        ) : (
          <TableShell>
            <table className="w-full text-sm">
              <thead className="bg-slate-50 dark:bg-slate-900/60 border-b border-slate-200 dark:border-slate-800 text-xs text-slate-500">
                <tr>
                  <th className="text-left font-medium px-4 py-3">Voucher</th>
                  <th className="text-left font-medium px-4 py-3">Date</th>
                  <th className="text-left font-medium px-4 py-3">Type</th>
                  <th className="text-left font-medium px-4 py-3">Party</th>
                  <th className="text-left font-medium px-4 py-3">Mode / Ref</th>
                  <th className="text-right font-medium px-4 py-3">Amount</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {payments.map((p) => (
                  <tr key={p.id}>
                    <td className="px-4 py-3 font-mono text-xs">{p.voucherNo}</td>
                    <td className="px-4 py-3">{formatDateIN(p.paymentDate)}</td>
                    <td className="px-4 py-3 capitalize">{p.paymentType}</td>
                    <td className="px-4 py-3 font-medium">{p.partyName}</td>
                    <td className="px-4 py-3 text-xs uppercase">{p.paymentMode}{p.referenceNo ? ` · ${p.referenceNo}` : ''}</td>
                    <td className="px-4 py-3 text-right font-mono font-semibold">{formatINR(p.amount)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </TableShell>
        )}

        <Modal open={payOpen} title="Record Payment / Receipt / Contra" onClose={() => setPayOpen(false)} size="md">
          <div className="space-y-4">
            <div className="grid sm:grid-cols-2 gap-4">
              <Field label="Voucher Type">
                <select value={payType} onChange={(e) => { setPayType(e.target.value as typeof payType); setPartyId(''); }} className={inputCls}>
                  <option value="receipt">Receipt (From Customer)</option>
                  <option value="payment">Payment (To Supplier)</option>
                  <option value="contra">Contra (Cash → Bank)</option>
                </select>
              </Field>
              <Field label="Date"><input type="date" value={payDate} onChange={(e) => setPayDate(e.target.value)} className={inputCls} /></Field>
            </div>
            {payType !== 'contra' && (
              <Field label={`Select ${payType === 'receipt' ? 'Customer' : 'Supplier'}`}>
                <select
                  value={partyId}
                  onChange={(e) => {
                    const id = e.target.value;
                    setPartyId(id);
                    if (payType === 'receipt') {
                      const c = customers.find((x) => x.id === id);
                      if (c) setPartyName(c.businessName || c.name);
                    } else {
                      const s = suppliers.find((x) => x.id === id);
                      if (s) setPartyName(s.companyName);
                    }
                  }}
                  className={inputCls}
                >
                  <option value="">— Select party —</option>
                  {payType === 'receipt'
                    ? customers.map((c) => <option key={c.id} value={c.id}>{c.businessName || c.name} (Due {formatINR(c.outstandingBalance, 0)})</option>)
                    : suppliers.map((s) => <option key={s.id} value={s.id}>{s.companyName} (Due {formatINR(s.outstandingPayable, 0)})</option>)}
                </select>
              </Field>
            )}
            <div className="grid sm:grid-cols-2 gap-4">
              <Field label="Party / Label" required><input value={partyName} onChange={(e) => setPartyName(e.target.value)} placeholder={payType === 'contra' ? 'Cash Deposit to Bank' : 'Party name'} className={inputCls} /></Field>
              <Field label="Amount (₹)" required><input type="number" value={payAmount} onChange={(e) => setPayAmount(e.target.value)} className={`${inputCls} font-mono`} /></Field>
            </div>
            <div className="grid sm:grid-cols-2 gap-4">
              <Field label="Mode"><select value={payMode} onChange={(e) => setPayMode(e.target.value as typeof payMode)} className={inputCls}><option value="upi">UPI</option><option value="bank">Bank Transfer</option><option value="cash">Cash</option><option value="cheque">Cheque</option></select></Field>
              <Field label="Transaction Ref"><input value={payRef} onChange={(e) => setPayRef(e.target.value)} className={inputCls} /></Field>
            </div>
            <Field label="Notes"><input value={payNotes} onChange={(e) => setPayNotes(e.target.value)} className={inputCls} /></Field>
            <div className="flex justify-end gap-2">
              <button onClick={() => setPayOpen(false)} className={btnSecondary}>Cancel</button>
              <button onClick={() => void handleSavePayment()} className={btnPrimary}>Post Voucher</button>
            </div>
          </div>
        </Modal>
      </div>
    );
  }

  // Accounting main view
  const incomeTotal = round2(accountBalances.filter((a) => a.group === 'income').reduce((s, a) => s + (a.credit - a.debit), 0));
  const expenseTotal = round2(accountBalances.filter((a) => a.group === 'expense').reduce((s, a) => s + (a.debit - a.credit), 0));
  const netProfit = round2(incomeTotal - expenseTotal);

  return (
    <div className="space-y-5">
      <PageHeader
        title="Accounting & Financial Ledgers"
        subtitle="Double-entry Chart of Accounts, Journal Entries, Trial Balance, Profit & Loss, and Balance Sheet"
        actions={
          <>
            <button
              onClick={() =>
                downloadCSV(
                  `Trial_Balance_${todayISO()}`,
                  ['Code', 'Account', 'Group', 'Debit', 'Credit', 'Balance'],
                  accountBalances.map((a) => [a.code, a.name, a.group, a.debit, a.credit, a.balance])
                )
              }
              className={btnSecondary}
            >
              <Download className="w-4 h-4" /> Export Trial Balance
            </button>
            {isFinance && (
              <button onClick={() => setJeOpen(true)} className={btnPrimary}>
                <Plus className="w-4 h-4" /> Manual Journal Entry
              </button>
            )}
          </>
        }
      />

      <div className="flex items-center gap-1 p-1 bg-slate-100 dark:bg-slate-900 rounded-lg w-fit flex-wrap">
        {(
          [
            ['journals', 'Journal Entries'],
            ['coa', 'Chart of Accounts'],
            ['trial', 'Trial Balance'],
            ['pnl', 'Profit & Loss'],
            ['balance', 'Balance Sheet'],
          ] as const
        ).map(([k, label]) => (
          <button
            key={k}
            onClick={() => setAcctTab(k)}
            className={`px-3 py-1.5 text-xs font-medium rounded-md cursor-pointer ${acctTab === k ? 'bg-white dark:bg-slate-800 shadow-sm text-slate-900 dark:text-slate-100' : 'text-slate-600 dark:text-slate-400'}`}
          >
            {label}
          </button>
        ))}
      </div>

      {acctTab === 'journals' && (
        journalEntries.length === 0 ? (
          <EmptyState title="No journal entries yet" description="Invoices, purchases, payments, approved expenses, and payroll post balanced double-entry journals automatically." />
        ) : (
          <TableShell>
            <table className="w-full text-sm">
              <thead className="bg-slate-50 dark:bg-slate-900/60 border-b border-slate-200 dark:border-slate-800 text-xs text-slate-500">
                <tr>
                  <th className="text-left font-medium px-4 py-3">Entry No</th>
                  <th className="text-left font-medium px-4 py-3">Date</th>
                  <th className="text-left font-medium px-4 py-3">Voucher</th>
                  <th className="text-left font-medium px-4 py-3">Narration</th>
                  <th className="text-right font-medium px-4 py-3">Debit</th>
                  <th className="text-right font-medium px-4 py-3">Credit</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {journalEntries.map((je) => (
                  <tr key={je.id}>
                    <td className="px-4 py-3 font-mono text-xs">{je.entryNo}</td>
                    <td className="px-4 py-3">{formatDateIN(je.entryDate)}</td>
                    <td className="px-4 py-3 capitalize text-xs">{je.voucherType}</td>
                    <td className="px-4 py-3">{je.narration}</td>
                    <td className="px-4 py-3 text-right font-mono">{formatINR(je.totalDebit)}</td>
                    <td className="px-4 py-3 text-right font-mono">{formatINR(je.totalCredit)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </TableShell>
        )
      )}

      {(acctTab === 'coa' || acctTab === 'trial') && (
        <TableShell>
          <table className="w-full text-sm">
            <thead className="bg-slate-50 dark:bg-slate-900/60 border-b border-slate-200 dark:border-slate-800 text-xs text-slate-500">
              <tr>
                <th className="text-left font-medium px-4 py-3">Code</th>
                <th className="text-left font-medium px-4 py-3">Account Name</th>
                <th className="text-left font-medium px-4 py-3">Group</th>
                <th className="text-right font-medium px-4 py-3">Total Debit</th>
                <th className="text-right font-medium px-4 py-3">Total Credit</th>
                <th className="text-right font-medium px-4 py-3">Net Balance</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {accountBalances.map((a) => (
                <tr key={a.code}>
                  <td className="px-4 py-3 font-mono text-xs">{a.code}</td>
                  <td className="px-4 py-3 font-medium">{a.name}</td>
                  <td className="px-4 py-3 capitalize text-xs">{a.group}</td>
                  <td className="px-4 py-3 text-right font-mono">{formatINR(a.debit)}</td>
                  <td className="px-4 py-3 text-right font-mono">{formatINR(a.credit)}</td>
                  <td className="px-4 py-3 text-right font-mono font-semibold">{formatINR(a.balance)}</td>
                </tr>
              ))}
              {acctTab === 'trial' && (
                <tr className="bg-slate-50 dark:bg-slate-900 font-semibold">
                  <td colSpan={3} className="px-4 py-3">Trial Balance Totals</td>
                  <td className="px-4 py-3 text-right font-mono">{formatINR(trialDebit)}</td>
                  <td className="px-4 py-3 text-right font-mono">{formatINR(trialCredit)}</td>
                  <td className="px-4 py-3 text-right font-mono">{Math.abs(trialDebit - trialCredit) < 0.02 ? 'Balanced' : formatINR(trialDebit - trialCredit)}</td>
                </tr>
              )}
            </tbody>
          </table>
        </TableShell>
      )}

      {acctTab === 'pnl' && (
        <div className="grid sm:grid-cols-2 gap-4">
          <div className="bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 rounded-xl p-5">
            <h3 className="font-display font-semibold mb-3">Income</h3>
            {accountBalances.filter((a) => a.group === 'income').map((a) => (
              <div key={a.code} className="flex justify-between py-2 border-b border-slate-100 dark:border-slate-800 text-sm">
                <span>{a.name}</span><span className="font-mono">{formatINR(a.credit - a.debit)}</span>
              </div>
            ))}
            <div className="flex justify-between pt-3 font-semibold text-sm"><span>Total Income</span><span className="font-mono">{formatINR(incomeTotal)}</span></div>
          </div>
          <div className="bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 rounded-xl p-5">
            <h3 className="font-display font-semibold mb-3">Expenses &amp; COGS</h3>
            {accountBalances.filter((a) => a.group === 'expense').map((a) => (
              <div key={a.code} className="flex justify-between py-2 border-b border-slate-100 dark:border-slate-800 text-sm">
                <span>{a.name}</span><span className="font-mono">{formatINR(a.debit - a.credit)}</span>
              </div>
            ))}
            <div className="flex justify-between pt-3 font-semibold text-sm"><span>Total Expenses</span><span className="font-mono">{formatINR(expenseTotal)}</span></div>
            <div className={`flex justify-between pt-3 mt-2 border-t border-slate-200 dark:border-slate-700 font-bold text-base ${netProfit >= 0 ? 'text-emerald-700 dark:text-emerald-400' : 'text-red-600'}`}>
              <span>Net Profit / (Loss)</span><span className="font-mono">{formatINR(netProfit)}</span>
            </div>
          </div>
        </div>
      )}

      {acctTab === 'balance' && (
        <div className="grid sm:grid-cols-2 gap-4">
          <div className="bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 rounded-xl p-5">
            <h3 className="font-display font-semibold mb-3">Assets</h3>
            {accountBalances.filter((a) => a.group === 'asset').map((a) => (
              <div key={a.code} className="flex justify-between py-2 border-b border-slate-100 dark:border-slate-800 text-sm">
                <span>{a.name}</span><span className="font-mono">{formatINR(a.debit - a.credit)}</span>
              </div>
            ))}
          </div>
          <div className="bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 rounded-xl p-5">
            <h3 className="font-display font-semibold mb-3">Liabilities &amp; Equity</h3>
            {accountBalances.filter((a) => a.group === 'liability' || a.group === 'equity').map((a) => (
              <div key={a.code} className="flex justify-between py-2 border-b border-slate-100 dark:border-slate-800 text-sm">
                <span>{a.name}</span><span className="font-mono">{formatINR(a.credit - a.debit)}</span>
              </div>
            ))}
            <div className="flex justify-between py-2 border-b border-slate-100 dark:border-slate-800 text-sm font-medium">
              <span>Current Period Profit / (Loss)</span><span className="font-mono">{formatINR(netProfit)}</span>
            </div>
          </div>
        </div>
      )}

      <Modal open={jeOpen} title="Post Manual Double-Entry Journal" onClose={() => setJeOpen(false)} size="lg">
        <div className="space-y-4">
          <div className="grid sm:grid-cols-2 gap-4">
            <Field label="Date"><input type="date" value={jeDate} onChange={(e) => setJeDate(e.target.value)} className={inputCls} /></Field>
            <Field label="Narration"><input value={jeNarration} onChange={(e) => setJeNarration(e.target.value)} placeholder="Owner capital introduction..." className={inputCls} /></Field>
          </div>
          <div className="space-y-2">
            {jeLines.map((ln, idx) => (
              <div key={idx} className="grid grid-cols-12 gap-2 items-center">
                <select
                  value={ln.accountCode}
                  onChange={(e) => {
                    const a = accounts.find((x) => x.code === e.target.value);
                    setJeLines((prev) => prev.map((x, i) => (i === idx && a ? { ...x, accountCode: a.code, accountName: a.name } : x)));
                  }}
                  className={`${inputCls} col-span-6`}
                >
                  {accounts.map((a) => <option key={a.code} value={a.code}>{a.code} — {a.name}</option>)}
                </select>
                <input type="number" placeholder="Debit" value={ln.debit || ''} onChange={(e) => setJeLines((prev) => prev.map((x, i) => (i === idx ? { ...x, debit: Number(e.target.value) || 0, credit: 0 } : x)))} className={`${inputCls} col-span-3 font-mono`} />
                <input type="number" placeholder="Credit" value={ln.credit || ''} onChange={(e) => setJeLines((prev) => prev.map((x, i) => (i === idx ? { ...x, credit: Number(e.target.value) || 0, debit: 0 } : x)))} className={`${inputCls} col-span-3 font-mono`} />
              </div>
            ))}
            <button
              onClick={() => setJeLines((p) => [...p, { accountCode: accounts[0]?.code || '1001', accountName: accounts[0]?.name || 'Cash', debit: 0, credit: 0 }])}
              className="text-xs font-medium text-blue-700 dark:text-blue-400 hover:underline cursor-pointer"
            >
              + Add Line
            </button>
          </div>
          <div className="flex justify-end gap-2">
            <button onClick={() => setJeOpen(false)} className={btnSecondary}>Cancel</button>
            <button onClick={() => void handleSaveJournal()} className={btnPrimary}>Post Balanced Entry</button>
          </div>
        </div>
      </Modal>
    </div>
  );
}

import React, { useEffect, useState } from 'react';
import { doc, getDoc, serverTimestamp, setDoc, updateDoc } from 'firebase/firestore';
import { Download, Upload, Plus, CheckCircle2, FileText } from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import { useErpData } from '../contexts/ErpDataContext';
import {
  exportFullBackupJSON,
  logAudit,
  markNotificationRead,
  restoreBackupJSON,
  syncPublicStoreConfig,
} from '../lib/erpService';
import { auth, db } from '../lib/firebase';
import { downloadJSON, generateId, todayISO } from '../lib/indianFormat';
import {
  DEFAULT_BUSINESS_SETTINGS,
  DOCUMENT_CATEGORIES,
  INDIAN_STATES,
  type BusinessSettings,
  type UserProfile,
  type UserRole,
  type UserStatus,
} from '../lib/types';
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

export function DocumentsModule({ notify }: { notify: (t: 'success' | 'error', m: string) => void }) {
  const { profile } = useAuth();
  const { documents, refreshAll } = useErpData();
  const [open, setOpen] = useState(false);
  const [title, setTitle] = useState('');
  const [category, setCategory] = useState(DOCUMENT_CATEGORIES[0]);
  const [refNo, setRefNo] = useState('');
  const [notes, setNotes] = useState('');
  const [fileName, setFileName] = useState('');
  const [fileType, setFileType] = useState('');
  const [fileSize, setFileSize] = useState(0);
  const [dataUrl, setDataUrl] = useState('');
  const [search, setSearch] = useState('');

  const handleFile = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (file.size > 200 * 1024) {
      notify('error', 'For Firestore document vault preview, keep inline files under 200 KB.');
      return;
    }
    setFileName(file.name);
    setFileType(file.type);
    setFileSize(file.size);
    const reader = new FileReader();
    reader.onload = () => setDataUrl(typeof reader.result === 'string' ? reader.result : '');
    reader.readAsDataURL(file);
  };

  const handleSave = async () => {
    if (!profile || !title.trim()) {
      notify('error', 'Document title is required.');
      return;
    }
    try {
      const id = generateId('doc');
      await setDoc(doc(db, 'documents', id), {
        title: title.trim(),
        category,
        referenceNo: refNo.trim(),
        notes: notes.trim(),
        fileName,
        fileType,
        fileSizeBytes: fileSize,
        dataUrl: dataUrl || '',
        uploadedBy: profile.uid,
        createdAt: serverTimestamp(),
      });
      await logAudit('UPLOAD_DOCUMENT', 'document', id, `Uploaded document ${title}`, profile);
      await refreshAll();
      setOpen(false);
      setTitle('');
      setRefNo('');
      setNotes('');
      setDataUrl('');
      setFileName('');
      notify('success', 'Document saved to vault.');
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'Upload failed.');
    }
  };

  const filtered = documents.filter(
    (d) =>
      !search.trim() ||
      d.title.toLowerCase().includes(search.toLowerCase()) ||
      d.category.toLowerCase().includes(search.toLowerCase())
  );

  return (
    <div className="space-y-5">
      <PageHeader
        title="Document Vault"
        subtitle="Store GST certificates, PAN, warranties, purchase bills, contracts, and employee records"
        actions={<button onClick={() => setOpen(true)} className={btnPrimary}><Plus className="w-4 h-4" /> Add Document</button>}
      />
      <input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search documents..." className={`${inputCls} max-w-sm`} />
      {filtered.length === 0 ? (
        <EmptyState icon={<FileText className="w-8 h-8" />} title="Document vault is empty" description="Upload small files (up to 200 KB) or catalog document references by category." />
      ) : (
        <TableShell>
          <table className="w-full text-sm">
            <thead className="bg-slate-50 dark:bg-slate-900/60 border-b border-slate-200 dark:border-slate-800 text-xs text-slate-500">
              <tr>
                <th className="text-left px-4 py-3">Title</th>
                <th className="text-left px-4 py-3">Category</th>
                <th className="text-left px-4 py-3">Reference</th>
                <th className="text-left px-4 py-3">File</th>
                <th className="text-right px-4 py-3">Download</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {filtered.map((d) => (
                <tr key={d.id}>
                  <td className="px-4 py-3 font-medium">{d.title}</td>
                  <td className="px-4 py-3 text-xs text-slate-500">{d.category}</td>
                  <td className="px-4 py-3 font-mono text-xs">{d.referenceNo || '—'}</td>
                  <td className="px-4 py-3 text-xs">{d.fileName || 'Metadata only'}</td>
                  <td className="px-4 py-3 text-right">
                    {d.dataUrl ? (
                      <a href={d.dataUrl} download={d.fileName || 'document'} className="text-xs font-medium text-blue-700 dark:text-blue-400 hover:underline">
                        Download
                      </a>
                    ) : (
                      <span className="text-xs text-slate-400">—</span>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </TableShell>
      )}
      <Modal open={open} title="Add Document to Vault" onClose={() => setOpen(false)} size="sm">
        <div className="space-y-4">
          <Field label="Title" required><input value={title} onChange={(e) => setTitle(e.target.value)} className={inputCls} /></Field>
          <Field label="Category">
            <select value={category} onChange={(e) => setCategory(e.target.value)} className={inputCls}>
              {DOCUMENT_CATEGORIES.map((c) => <option key={c} value={c}>{c}</option>)}
            </select>
          </Field>
          <Field label="Reference No"><input value={refNo} onChange={(e) => setRefNo(e.target.value)} className={inputCls} /></Field>
          <Field label="Attach File (Max 200 KB)">
            <input type="file" onChange={handleFile} className="text-xs w-full" />
          </Field>
          <Field label="Notes"><textarea rows={2} value={notes} onChange={(e) => setNotes(e.target.value)} className={inputCls} /></Field>
          <div className="flex justify-end gap-2"><button onClick={() => setOpen(false)} className={btnSecondary}>Cancel</button><button onClick={() => void handleSave()} className={btnPrimary}>Save</button></div>
        </div>
      </Modal>
    </div>
  );
}

export function NotificationsModule() {
  const { notifications, kpis, refreshCollection } = useErpData();

  return (
    <div className="space-y-5">
      <PageHeader title="Notifications & Reminders" subtitle="Automated alerts for low stock, overdue payments, pending approvals, and GST reminders" />
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 rounded-xl p-4">
          <div className="text-xs text-slate-500">Out of Stock</div>
          <div className="text-xl font-mono font-semibold mt-1 text-red-600">{kpis.outOfStockCount}</div>
        </div>
        <div className="bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 rounded-xl p-4">
          <div className="text-xs text-slate-500">Low Stock</div>
          <div className="text-xl font-mono font-semibold mt-1 text-amber-600">{kpis.lowStockCount}</div>
        </div>
        <div className="bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 rounded-xl p-4">
          <div className="text-xs text-slate-500">Overdue Invoices</div>
          <div className="text-xl font-mono font-semibold mt-1 text-red-600">{kpis.overdueInvoicesCount}</div>
        </div>
        <div className="bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 rounded-xl p-4">
          <div className="text-xs text-slate-500">Pending Approvals</div>
          <div className="text-xl font-mono font-semibold mt-1 text-blue-700">{kpis.pendingApprovalsCount}</div>
        </div>
      </div>

      {notifications.length === 0 ? (
        <EmptyState title="No notification events yet" description="Low stock triggers and system notifications will appear here automatically." />
      ) : (
        <div className="space-y-2">
          {notifications.map((n) => (
            <div key={n.id} className="bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 rounded-xl p-4 flex items-start justify-between gap-4">
              <div>
                <div className="text-sm font-semibold">{n.title}</div>
                <div className="text-xs text-slate-500 mt-0.5">{n.message}</div>
              </div>
              {!n.read && (
                <button
                  onClick={() => void markNotificationRead(n.id).then(() => refreshCollection('notifications'))}
                  className="inline-flex items-center gap-1 text-xs font-medium text-blue-700 hover:underline shrink-0 cursor-pointer"
                >
                  <CheckCircle2 className="w-3.5 h-3.5" /> Mark Read
                </button>
              )}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

export function SettingsModule({ notify }: { notify: (t: 'success' | 'error', m: string) => void }) {
  const { profile, isOwner, isOwnerOrManager } = useAuth();
  const { settings, hasSettingsDoc, users, auditLogs, refreshAll, applyLocalSettings } = useErpData();
  const [tab, setTab] = useState<'business' | 'users' | 'audit' | 'backup'>('business');
  const [saving, setSaving] = useState(false);
  const [hydratedOnce, setHydratedOnce] = useState(false);

  const [companyName, setCompanyName] = useState(settings.companyName || DEFAULT_BUSINESS_SETTINGS.companyName);
  const [tagline, setTagline] = useState(settings.tagline || DEFAULT_BUSINESS_SETTINGS.tagline || '');
  const [specialty, setSpecialty] = useState(settings.specialty || DEFAULT_BUSINESS_SETTINGS.specialty || '');
  const [contactPerson, setContactPerson] = useState(settings.contactPerson || DEFAULT_BUSINESS_SETTINGS.contactPerson || '');
  const [gstin, setGstin] = useState(settings.gstin || '');
  const [pan, setPan] = useState(settings.pan || '');
  const [address, setAddress] = useState(settings.address || DEFAULT_BUSINESS_SETTINGS.address);
  const [city, setCity] = useState(settings.city || DEFAULT_BUSINESS_SETTINGS.city);
  const [pincode, setPincode] = useState(settings.pincode || DEFAULT_BUSINESS_SETTINGS.pincode);
  const [stateCode, setStateCode] = useState(settings.stateCode || '27');
  const [phone, setPhone] = useState(settings.phone || DEFAULT_BUSINESS_SETTINGS.phone);
  const [email, setEmail] = useState(settings.email || '');
  const [bankName, setBankName] = useState(settings.bankName || '');
  const [accountNo, setAccountNo] = useState(settings.accountNo || '');
  const [ifsc, setIfsc] = useState(settings.ifsc || '');
  const [upiId, setUpiId] = useState(settings.upiId || '');
  const [invoicePrefix, setInvoicePrefix] = useState(settings.invoicePrefix || DEFAULT_BUSINESS_SETTINGS.invoicePrefix);
  const [quotationPrefix, setQuotationPrefix] = useState(settings.quotationPrefix || DEFAULT_BUSINESS_SETTINGS.quotationPrefix);
  const [terms, setTerms] = useState(settings.terms || DEFAULT_BUSINESS_SETTINGS.terms);

  useEffect(() => {
    if (!hydratedOnce && hasSettingsDoc) {
      setCompanyName(settings.companyName || DEFAULT_BUSINESS_SETTINGS.companyName);
      setTagline(settings.tagline || '');
      setSpecialty(settings.specialty || '');
      setContactPerson(settings.contactPerson || '');
      setGstin(settings.gstin || '');
      setPan(settings.pan || '');
      setAddress(settings.address || '');
      setCity(settings.city || '');
      setPincode(settings.pincode || '');
      setStateCode(settings.stateCode || '27');
      setPhone(settings.phone || '');
      setEmail(settings.email || '');
      setBankName(settings.bankName || '');
      setAccountNo(settings.accountNo || '');
      setIfsc(settings.ifsc || '');
      setUpiId(settings.upiId || '');
      setInvoicePrefix(settings.invoicePrefix || DEFAULT_BUSINESS_SETTINGS.invoicePrefix);
      setQuotationPrefix(settings.quotationPrefix || DEFAULT_BUSINESS_SETTINGS.quotationPrefix);
      setTerms(settings.terms || '');
      setHydratedOnce(true);
    }
  }, [hasSettingsDoc, hydratedOnce, settings]);

  const applyShreeDefaultsToForm = () => {
    setCompanyName(DEFAULT_BUSINESS_SETTINGS.companyName);
    setTagline(DEFAULT_BUSINESS_SETTINGS.tagline || '');
    setSpecialty(DEFAULT_BUSINESS_SETTINGS.specialty || '');
    setContactPerson(DEFAULT_BUSINESS_SETTINGS.contactPerson || '');
    setPhone(DEFAULT_BUSINESS_SETTINGS.phone);
    setAddress(DEFAULT_BUSINESS_SETTINGS.address);
    setCity(DEFAULT_BUSINESS_SETTINGS.city);
    setPincode(DEFAULT_BUSINESS_SETTINGS.pincode);
    setStateCode(DEFAULT_BUSINESS_SETTINGS.stateCode);
    setInvoicePrefix(DEFAULT_BUSINESS_SETTINGS.invoicePrefix);
    setQuotationPrefix(DEFAULT_BUSINESS_SETTINGS.quotationPrefix);
    setTerms(DEFAULT_BUSINESS_SETTINGS.terms);
    notify('success', 'Shree Car Accessories details loaded — click "Save Settings" to apply.');
  };

  const handleSaveSettings = async (override?: Partial<typeof DEFAULT_BUSINESS_SETTINGS>) => {
    if (!profile) return;
    if (!isOwnerOrManager) {
      notify('error', 'Only Owner or Manager can update business settings.');
      return;
    }
    const finalName = (override?.companyName ?? companyName).trim();
    if (!finalName) {
      notify('error', 'Business name cannot be empty.');
      return;
    }
    setSaving(true);
    let currentStep = 'settings/business';
    try {
      const targetStateCode = override?.stateCode ?? stateCode;
      const stateObj = INDIAN_STATES.find((s) => s.code === targetStateCode) || INDIAN_STATES[0];
      const editableFields = {
        companyName: finalName.slice(0, 160),
        legalName: finalName.slice(0, 160),
        tagline: (override?.tagline ?? tagline).trim().slice(0, 120),
        specialty: (override?.specialty ?? specialty).trim().slice(0, 300),
        contactPerson: (override?.contactPerson ?? contactPerson).trim().slice(0, 100),
        gstin: gstin.trim().toUpperCase().slice(0, 20),
        pan: pan.trim().toUpperCase().slice(0, 16),
        address: (override?.address ?? address).trim().slice(0, 400),
        city: (override?.city ?? city).trim().slice(0, 80),
        pincode: (override?.pincode ?? pincode).trim().slice(0, 12),
        state: stateObj.name.slice(0, 80),
        stateCode: stateObj.code.slice(0, 4),
        phone: (override?.phone ?? phone).trim().slice(0, 40),
        email: email.trim().slice(0, 160),
        bankName: bankName.trim().slice(0, 120),
        accountNo: accountNo.trim().slice(0, 40),
        ifsc: ifsc.trim().toUpperCase().slice(0, 20),
        upiId: upiId.trim().slice(0, 120),
        invoicePrefix: ((override?.invoicePrefix ?? invoicePrefix).trim() || DEFAULT_BUSINESS_SETTINGS.invoicePrefix).slice(0, 24),
        quotationPrefix: ((override?.quotationPrefix ?? quotationPrefix).trim() || DEFAULT_BUSINESS_SETTINGS.quotationPrefix).slice(0, 24),
        terms: (override?.terms ?? terms).trim().slice(0, 1000),
      };

      const settingsRef = doc(db, 'settings', 'business');
      let existingData: Partial<BusinessSettings> = settings;
      try {
        const existingSnap = await getDoc(settingsRef);
        if (existingSnap.exists()) {
          existingData = existingSnap.data() as Partial<BusinessSettings>;
        }
      } catch {
        // Proceed with full clean setDoc using current state defaults
      }

      const toSeq = (v: unknown) => {
        const n = Number(v);
        return Number.isFinite(n) && n >= 1 ? Math.floor(n) : 1;
      };
      const toStr = (v: unknown, fallback: string, max: number) =>
        (typeof v === 'string' && v.trim() ? v.trim() : fallback).slice(0, max);

      // Full clean replace with strictly allowed BusinessSetting keys so legacy/extra fields cannot fail hasOnly validation
      const cleanPayload = {
        key: 'business',
        ...editableFields,
        website: (typeof existingData.website === 'string' ? existingData.website : '').slice(0, 160),
        branch: (typeof existingData.branch === 'string' ? existingData.branch : '').slice(0, 120),
        purchasePrefix: toStr(existingData.purchasePrefix, DEFAULT_BUSINESS_SETTINGS.purchasePrefix, 24),
        poPrefix: toStr(existingData.poPrefix, DEFAULT_BUSINESS_SETTINGS.poPrefix, 24),
        receiptPrefix: toStr(existingData.receiptPrefix, DEFAULT_BUSINESS_SETTINGS.receiptPrefix, 24),
        challanPrefix: toStr(existingData.challanPrefix, DEFAULT_BUSINESS_SETTINGS.challanPrefix, 24),
        nextInvoiceSeq: toSeq(existingData.nextInvoiceSeq),
        nextQuotationSeq: toSeq(existingData.nextQuotationSeq),
        nextPurchaseSeq: toSeq(existingData.nextPurchaseSeq),
        nextPoSeq: toSeq(existingData.nextPoSeq),
        nextReceiptSeq: toSeq(existingData.nextReceiptSeq),
        nextChallanSeq: toSeq(existingData.nextChallanSeq),
        financialYear: toStr(existingData.financialYear, DEFAULT_BUSINESS_SETTINGS.financialYear, 24),
        defaultLanguage: (['en', 'mr', 'hi'].includes(String(existingData.defaultLanguage))
          ? String(existingData.defaultLanguage)
          : 'en'
        ).slice(0, 8),
        taxRates:
          Array.isArray(existingData.taxRates) && existingData.taxRates.length > 0 && existingData.taxRates.length <= 20
            ? existingData.taxRates
            : DEFAULT_BUSINESS_SETTINGS.taxRates,
        setupCompleted: true,
        updatedAt: serverTimestamp(),
      };

      await setDoc(settingsRef, cleanPayload);
      applyLocalSettings(editableFields);

      currentStep = 'public_store/config';
      try {
        await syncPublicStoreConfig({
          companyName: editableFields.companyName,
          tagline: editableFields.tagline,
          specialty: editableFields.specialty,
          contactPerson: editableFields.contactPerson,
          phone: editableFields.phone,
          address: editableFields.address,
          city: editableFields.city,
          state: editableFields.state,
          pincode: editableFields.pincode,
        });
      } catch (storeErr) {
        console.warn('Online store config sync failed:', storeErr);
      }

      currentStep = 'audit_logs';
      try {
        await logAudit('UPDATE_SETTINGS', 'settings', 'business', `Updated business profile: ${finalName}`, profile);
      } catch (auditErr) {
        console.warn('Audit log write failed:', auditErr);
      }

      try {
        await refreshAll();
      } catch (refreshErr) {
        console.warn('Refresh after settings save failed:', refreshErr);
      }
      notify('success', `Saved! Business profile updated to "${finalName}".`);
    } catch (err: unknown) {
      const code =
        err && typeof err === 'object' && 'code' in err ? String((err as { code?: unknown }).code) : 'unknown';
      const msg = err instanceof Error ? err.message : 'Save failed.';
      const diag = `email=${auth.currentUser?.email || 'none'}, verified=${String(auth.currentUser?.emailVerified)}, role=${profile?.role || 'none'}`;
      console.error('Settings save failed:', { step: currentStep, code, msg, diag, err });
      notify('error', `Could not save ${currentStep} [${code}] (${msg}) | ${diag}`);
    } finally {
      setSaving(false);
    }
  };

  const handleUpdateUserRole = async (target: UserProfile, role: UserRole, status: UserStatus) => {
    if (!profile || !isOwner) return;
    try {
      await updateDoc(doc(db, 'users', target.uid), { role, status, updatedAt: serverTimestamp() });
      await logAudit('UPDATE_USER_ROLE', 'user', target.uid, `Set ${target.email} → ${role} (${status})`, profile);
      await refreshAll();
      notify('success', `Updated ${target.email}.`);
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'Failed to update role.');
    }
  };

  const handleExportBackup = async () => {
    try {
      const data = await exportFullBackupJSON();
      const safeName = (settings.companyName || DEFAULT_BUSINESS_SETTINGS.companyName).replace(/[^\w-]+/g, '_');
      downloadJSON(`${safeName}_Backup_${todayISO()}.json`, data);
      notify('success', 'Full database backup downloaded.');
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'Backup export failed.');
    }
  };

  const handleRestoreFile = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file || !profile) return;
    const reader = new FileReader();
    reader.onload = async () => {
      try {
        const parsed = JSON.parse(String(reader.result));
        const count = await restoreBackupJSON(parsed, profile);
        await refreshAll();
        notify('success', `Backup restored (${count} records).`);
      } catch (err) {
        notify('error', err instanceof Error ? err.message : 'Restore failed.');
      }
    };
    reader.readAsText(file);
  };

  return (
    <div className="space-y-5">
      <PageHeader title="Settings, Security & Backup" subtitle="Business profile, GSTIN, numbering series, RBAC user management, audit trail, and JSON backup/restore" />

      <div className="flex items-center gap-1 p-1 bg-slate-100 dark:bg-slate-900 rounded-lg w-fit flex-wrap">
        {(
          [
            ['business', 'Business & GST'],
            ['users', 'Users & Roles'],
            ['audit', 'Audit Logs'],
            ['backup', 'Backup & Restore'],
          ] as const
        ).map(([k, label]) => (
          <button
            key={k}
            onClick={() => setTab(k)}
            className={`px-3 py-1.5 text-xs font-medium rounded-md cursor-pointer ${tab === k ? 'bg-white dark:bg-slate-800 shadow-sm text-slate-900 dark:text-slate-100' : 'text-slate-600 dark:text-slate-400'}`}
          >
            {label}
          </button>
        ))}
      </div>

      {tab === 'business' && (
        <div className="bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 rounded-xl p-6 space-y-5 max-w-4xl">
          {settings.companyName &&
            settings.companyName.trim().toLowerCase() !== DEFAULT_BUSINESS_SETTINGS.companyName.toLowerCase() &&
            isOwnerOrManager && (
            <div className="p-3.5 rounded-lg border border-orange-200 dark:border-orange-900/60 bg-orange-50 dark:bg-orange-950/30 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="text-xs text-orange-900 dark:text-orange-200">
                Your saved database currently shows <strong>{settings.companyName}</strong>. Click to update everything to <strong>{DEFAULT_BUSINESS_SETTINGS.companyName}</strong> (Vashi, Navi Mumbai).
              </div>
              <button
                onClick={() => {
                  applyShreeDefaultsToForm();
                  void handleSaveSettings({
                    companyName: DEFAULT_BUSINESS_SETTINGS.companyName,
                    tagline: DEFAULT_BUSINESS_SETTINGS.tagline,
                    specialty: DEFAULT_BUSINESS_SETTINGS.specialty,
                    contactPerson: DEFAULT_BUSINESS_SETTINGS.contactPerson,
                    phone: DEFAULT_BUSINESS_SETTINGS.phone,
                    address: DEFAULT_BUSINESS_SETTINGS.address,
                    city: DEFAULT_BUSINESS_SETTINGS.city,
                    pincode: DEFAULT_BUSINESS_SETTINGS.pincode,
                    stateCode: DEFAULT_BUSINESS_SETTINGS.stateCode,
                    invoicePrefix: DEFAULT_BUSINESS_SETTINGS.invoicePrefix,
                    quotationPrefix: DEFAULT_BUSINESS_SETTINGS.quotationPrefix,
                    terms: DEFAULT_BUSINESS_SETTINGS.terms,
                  });
                }}
                disabled={saving}
                className="px-3 py-1.5 rounded-lg bg-orange-600 hover:bg-orange-700 text-white text-xs font-medium shrink-0 cursor-pointer disabled:opacity-60"
              >
                Apply {DEFAULT_BUSINESS_SETTINGS.companyName}
              </button>
            </div>
          )}

          <div className="grid sm:grid-cols-2 gap-4">
            <Field label="Business Name" required>
              <input value={companyName} onChange={(e) => setCompanyName(e.target.value)} placeholder="Shree Car Accessories" className={inputCls} />
            </Field>
            <Field label="Tagline">
              <input value={tagline} onChange={(e) => setTagline(e.target.value)} placeholder="DRIVE IN STYLE" className={inputCls} />
            </Field>
            <div className="sm:col-span-2">
              <Field label="Specialty / Products Summary (Shown on Quotation & Invoice)">
                <input
                  value={specialty}
                  onChange={(e) => setSpecialty(e.target.value)}
                  placeholder="Car Seat Cover, Floor Lamination, LED Lights, Audio Systems..."
                  className={inputCls}
                />
              </Field>
            </div>
            <Field label="Contact Person">
              <input value={contactPerson} onChange={(e) => setContactPerson(e.target.value)} placeholder="Vikas" className={inputCls} />
            </Field>
            <Field label="Phone / Mobile">
              <input value={phone} onChange={(e) => setPhone(e.target.value)} placeholder="8652420002" className={inputCls} />
            </Field>
            <Field label="GSTIN"><input value={gstin} onChange={(e) => setGstin(e.target.value.toUpperCase())} placeholder="27AAAAA0000A1Z5" className={`${inputCls} font-mono`} /></Field>
            <Field label="PAN"><input value={pan} onChange={(e) => setPan(e.target.value.toUpperCase())} className={`${inputCls} font-mono`} /></Field>
            <div className="sm:col-span-2">
              <Field label="Shop Address">
                <input value={address} onChange={(e) => setAddress(e.target.value)} placeholder="Shop No. 4, Agarwal Chamber No. 1, Plot No 12, Sector-19C, Vashi" className={inputCls} />
              </Field>
            </div>
            <Field label="City"><input value={city} onChange={(e) => setCity(e.target.value)} placeholder="Navi Mumbai" className={inputCls} /></Field>
            <div className="grid grid-cols-2 gap-3">
              <Field label="Pincode"><input value={pincode} onChange={(e) => setPincode(e.target.value)} placeholder="400703" className={`${inputCls} font-mono`} /></Field>
              <Field label="State">
                <select value={stateCode} onChange={(e) => setStateCode(e.target.value)} className={inputCls}>
                  {INDIAN_STATES.map((s) => <option key={s.code} value={s.code}>{s.code} — {s.name}</option>)}
                </select>
              </Field>
            </div>
            <Field label="Business Email"><input value={email} onChange={(e) => setEmail(e.target.value)} className={inputCls} /></Field>
          </div>
          <div className="pt-4 border-t border-slate-200 dark:border-slate-800 grid sm:grid-cols-2 gap-4">
            <Field label="Bank Name"><input value={bankName} onChange={(e) => setBankName(e.target.value)} className={inputCls} /></Field>
            <Field label="Account Number"><input value={accountNo} onChange={(e) => setAccountNo(e.target.value)} className={`${inputCls} font-mono`} /></Field>
            <Field label="IFSC Code"><input value={ifsc} onChange={(e) => setIfsc(e.target.value.toUpperCase())} className={`${inputCls} font-mono`} /></Field>
            <Field label="UPI ID"><input value={upiId} onChange={(e) => setUpiId(e.target.value)} className={inputCls} /></Field>
          </div>
          <div className="pt-4 border-t border-slate-200 dark:border-slate-800 grid sm:grid-cols-2 gap-4">
            <Field label="Invoice Prefix"><input value={invoicePrefix} onChange={(e) => setInvoicePrefix(e.target.value)} placeholder="SCA/INV/" className={`${inputCls} font-mono`} /></Field>
            <Field label="Quotation Prefix"><input value={quotationPrefix} onChange={(e) => setQuotationPrefix(e.target.value)} placeholder="SCA/QT/" className={`${inputCls} font-mono`} /></Field>
            <div className="sm:col-span-2">
              <Field label="Invoice & Quotation Terms"><textarea rows={2} value={terms} onChange={(e) => setTerms(e.target.value)} className={inputCls} /></Field>
            </div>
          </div>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <button type="button" onClick={applyShreeDefaultsToForm} className={btnSecondary}>
              Fill Shree Car Accessories Defaults
            </button>
            <button onClick={() => void handleSaveSettings()} disabled={saving || !isOwnerOrManager} className={btnPrimary}>
              {saving ? 'Saving...' : 'Save Settings'}
            </button>
          </div>
        </div>
      )}

      {tab === 'users' && (
        <TableShell>
          <table className="w-full text-sm">
            <thead className="bg-slate-50 dark:bg-slate-900/60 border-b border-slate-200 dark:border-slate-800 text-xs text-slate-500">
              <tr>
                <th className="text-left px-4 py-3">User</th>
                <th className="text-left px-4 py-3">Email</th>
                <th className="text-left px-4 py-3">Role</th>
                <th className="text-left px-4 py-3">Status</th>
                <th className="text-right px-4 py-3">Manage</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {users.map((u) => (
                <tr key={u.uid}>
                  <td className="px-4 py-3 font-medium">{u.displayName}</td>
                  <td className="px-4 py-3 text-xs font-mono">{u.email}</td>
                  <td className="px-4 py-3 capitalize">{u.role}</td>
                  <td className="px-4 py-3"><StatusText status={u.status} /></td>
                  <td className="px-4 py-3 text-right">
                    {isOwner && u.uid !== profile?.uid ? (
                      <div className="inline-flex items-center gap-2">
                        <select
                          value={u.role}
                          onChange={(e) => void handleUpdateUserRole(u, e.target.value as UserRole, u.status)}
                          className="text-xs rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-2 py-1"
                        >
                          <option value="owner">Owner</option>
                          <option value="manager">Manager</option>
                          <option value="accountant">Accountant</option>
                          <option value="staff">Staff</option>
                        </select>
                        <select
                          value={u.status}
                          onChange={(e) => void handleUpdateUserRole(u, u.role, e.target.value as UserStatus)}
                          className="text-xs rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-2 py-1"
                        >
                          <option value="active">Active</option>
                          <option value="pending">Pending</option>
                          <option value="inactive">Inactive</option>
                        </select>
                      </div>
                    ) : (
                      <span className="text-xs text-slate-400">Owner</span>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </TableShell>
      )}

      {tab === 'audit' && (
        <TableShell>
          <table className="w-full text-sm">
            <thead className="bg-slate-50 dark:bg-slate-900/60 border-b border-slate-200 dark:border-slate-800 text-xs text-slate-500">
              <tr>
                <th className="text-left px-4 py-3">Action</th>
                <th className="text-left px-4 py-3">Summary</th>
                <th className="text-left px-4 py-3">Actor</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {auditLogs.map((log) => (
                <tr key={log.id}>
                  <td className="px-4 py-3 font-mono text-xs">{log.action}</td>
                  <td className="px-4 py-3">{log.summary}</td>
                  <td className="px-4 py-3 text-xs text-slate-500">{log.actorEmail || log.actorUid} ({log.actorRole || 'user'})</td>
                </tr>
              ))}
              {auditLogs.length === 0 && (
                <tr><td colSpan={3} className="px-4 py-10 text-center text-slate-500">No audit entries recorded yet.</td></tr>
              )}
            </tbody>
          </table>
        </TableShell>
      )}

      {tab === 'backup' && (
        <div className="bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 rounded-xl p-6 space-y-5 max-w-2xl">
          <div>
            <h3 className="font-display font-semibold">Manual Database Backup (JSON)</h3>
            <p className="text-sm text-slate-500 mt-1">
              Download a full snapshot of {settings.companyName || DEFAULT_BUSINESS_SETTINGS.companyName} collections including settings, customers, suppliers, products, invoices, purchases, payments, accounts, journals, payroll, and audit logs.
            </p>
            <button onClick={() => void handleExportBackup()} className={`${btnPrimary} mt-4`}>
              <Download className="w-4 h-4" /> Download Full Backup
            </button>
          </div>
          <div className="pt-5 border-t border-slate-200 dark:border-slate-800">
            <h3 className="font-display font-semibold">Restore from Backup (Owner Only)</h3>
            <p className="text-sm text-slate-500 mt-1">
              Restores master records (settings, warehouses, products, customers, suppliers, chart of accounts, employees) from a verified backup JSON file.
            </p>
            {isOwner ? (
              <label className={`${btnSecondary} mt-4 inline-flex`}>
                <Upload className="w-4 h-4" /> Choose Backup JSON
                <input type="file" accept="application/json" onChange={handleRestoreFile} className="hidden" />
              </label>
            ) : (
              <p className="mt-2 text-xs text-amber-700">Restricted to Business Owner role.</p>
            )}
          </div>
        </div>
      )}
    </div>
  );
}

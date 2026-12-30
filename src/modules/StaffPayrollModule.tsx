import { useState } from 'react';
import { doc, serverTimestamp, setDoc } from 'firebase/firestore';
import { Plus, Download, CheckCircle2 } from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import { useErpData } from '../contexts/ErpDataContext';
import { logAudit, payPayrollAtomic } from '../lib/erpService';
import { db } from '../lib/firebase';
import { formatDateIN, formatINR, generateId, round2, todayISO } from '../lib/indianFormat';
import { generateSalarySlipPDF } from '../lib/pdfGenerator';
import type { EmployeeRecord } from '../lib/types';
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

export function StaffPayrollModule({
  notify,
}: {
  notify: (type: 'success' | 'error', msg: string) => void;
}) {
  const { profile, isOwner, isOwnerOrManager } = useAuth();
  const { employees, attendance, payroll, settings, refreshAll } = useErpData();

  const [tab, setTab] = useState<'employees' | 'attendance' | 'payroll'>('employees');
  const [empOpen, setEmpOpen] = useState(false);
  const [attOpen, setAttOpen] = useState(false);
  const [payOpen, setPayOpen] = useState(false);

  // Employee form
  const [name, setName] = useState('');
  const [mobile, setMobile] = useState('');
  const [designation, setDesignation] = useState('Car Accessories Installer');
  const [department, setDepartment] = useState('Fitting & Detailing');
  const [basicSalary, setBasicSalary] = useState('18000');
  const [allowances, setAllowances] = useState('2000');
  const [bankName, setBankName] = useState('');
  const [accountNo, setAccountNo] = useState('');
  const [ifsc, setIfsc] = useState('');

  // Attendance form
  const [attEmpId, setAttEmpId] = useState('');
  const [attDate, setAttDate] = useState(todayISO());
  const [attIn, setAttIn] = useState('09:30');
  const [attOut, setAttOut] = useState('18:30');
  const [attStatus, setAttStatus] = useState<'present' | 'late' | 'half_day' | 'leave' | 'absent'>('present');

  // Payroll form
  const [payEmpId, setPayEmpId] = useState('');
  const [payMonth, setPayMonth] = useState(String(new Date().getMonth() + 1));
  const [payYear, setPayYear] = useState(String(new Date().getFullYear()));
  const [incentives, setIncentives] = useState('0');
  const [overtime, setOvertime] = useState('0');
  const [deductions, setDeductions] = useState('0');
  const [advances, setAdvances] = useState('0');

  if (!isOwnerOrManager) {
    return (
      <EmptyState
        title="Restricted Module"
        description="Staff records and payroll data are restricted to Business Owner and Manager roles."
      />
    );
  }

  const handleSaveEmployee = async () => {
    if (!profile || !name.trim()) {
      notify('error', 'Employee name is required.');
      return;
    }
    try {
      const id = generateId('emp');
      const empCode = `EMP-${String(employees.length + 1).padStart(3, '0')}`;
      await setDoc(doc(db, 'employees', id), {
        empCode,
        name: name.trim(),
        mobile: mobile.trim(),
        designation: designation.trim(),
        department: department.trim(),
        basicSalary: Number(basicSalary) || 0,
        allowances: Number(allowances) || 0,
        bankName: bankName.trim(),
        accountNo: accountNo.trim(),
        ifsc: ifsc.trim().toUpperCase(),
        joiningDate: todayISO(),
        status: 'active',
        createdBy: profile.uid,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      await logAudit('CREATE_EMPLOYEE', 'employee', id, `Added employee ${name} (${empCode})`, profile);
      await refreshAll();
      setEmpOpen(false);
      setName('');
      setMobile('');
      notify('success', `Employee ${empCode} added.`);
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'Failed to save employee.');
    }
  };

  const handleSaveAttendance = async () => {
    if (!profile) return;
    const emp = employees.find((e) => e.id === attEmpId);
    if (!emp) {
      notify('error', 'Select an employee.');
      return;
    }
    try {
      const id = generateId('att');
      await setDoc(doc(db, 'attendance', id), {
        employeeId: emp.id,
        employeeName: emp.name,
        date: attDate,
        checkIn: attIn,
        checkOut: attOut,
        workingHours: attStatus === 'half_day' ? 4.5 : attStatus === 'present' || attStatus === 'late' ? 8 : 0,
        status: attStatus,
        createdBy: profile.uid,
        createdAt: serverTimestamp(),
      });
      await refreshAll();
      setAttOpen(false);
      notify('success', `Attendance logged for ${emp.name}.`);
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'Attendance save failed.');
    }
  };

  const handleGeneratePayroll = async () => {
    if (!profile) return;
    const emp: EmployeeRecord | undefined = employees.find((e) => e.id === payEmpId);
    if (!emp) {
      notify('error', 'Select an employee.');
      return;
    }
    const basic = emp.basicSalary || 0;
    const allow = emp.allowances || 0;
    const inc = Number(incentives) || 0;
    const ot = Number(overtime) || 0;
    const ded = Number(deductions) || 0;
    const adv = Number(advances) || 0;
    const net = round2(Math.max(0, basic + allow + inc + ot - ded - adv));
    try {
      const id = generateId('pr');
      const payrollNo = `SAL-${payYear}${String(payMonth).padStart(2, '0')}-${String(payroll.length + 1).padStart(3, '0')}`;
      await setDoc(doc(db, 'payroll', id), {
        payrollNo,
        employeeId: emp.id,
        employeeName: emp.name,
        month: Number(payMonth),
        year: Number(payYear),
        basicSalary: basic,
        allowances: allow,
        incentives: inc,
        overtime: ot,
        deductions: ded,
        advances: adv,
        netSalary: net,
        paymentMode: 'bank',
        status: 'draft',
        createdBy: profile.uid,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      await refreshAll();
      setPayOpen(false);
      notify('success', `Payroll draft ${payrollNo} generated (${formatINR(net)}).`);
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'Payroll creation failed.');
    }
  };

  return (
    <div className="space-y-5">
      <PageHeader
        title="Staff, Attendance & Payroll"
        subtitle="Manage field technicians, office staff, daily attendance logs, salary slips, and owner-approved payroll payouts"
        actions={
          <div className="flex flex-wrap gap-2">
            <button onClick={() => setAttOpen(true)} className={btnSecondary}><Plus className="w-4 h-4" /> Mark Attendance</button>
            <button onClick={() => setPayOpen(true)} className={btnSecondary}><Plus className="w-4 h-4" /> Generate Payroll</button>
            <button onClick={() => setEmpOpen(true)} className={btnPrimary}><Plus className="w-4 h-4" /> Add Employee</button>
          </div>
        }
      />

      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <KpiCard label="Active Staff" value={String(employees.filter((e) => e.status === 'active').length)} />
        <KpiCard label="Attendance Records" value={String(attendance.length)} />
        <KpiCard label="Pending Payroll" value={String(payroll.filter((p) => p.status !== 'paid').length)} tone="warning" />
        <KpiCard label="Total Salary Paid" value={formatINR(payroll.filter((p) => p.status === 'paid').reduce((s, p) => s + p.netSalary, 0), 0)} />
      </div>

      <div className="flex items-center gap-1 p-1 bg-slate-100 dark:bg-slate-900 rounded-lg w-fit">
        {(['employees', 'attendance', 'payroll'] as const).map((k) => (
          <button
            key={k}
            onClick={() => setTab(k)}
            className={`px-3 py-1.5 text-xs font-medium rounded-md capitalize cursor-pointer ${tab === k ? 'bg-white dark:bg-slate-800 shadow-sm text-slate-900 dark:text-slate-100' : 'text-slate-600 dark:text-slate-400'}`}
          >
            {k}
          </button>
        ))}
      </div>

      {tab === 'employees' && (
        employees.length === 0 ? (
          <EmptyState title="No employees added yet" description="Add technicians, electricians, networking engineers, and office staff." />
        ) : (
          <TableShell>
            <table className="w-full text-sm">
              <thead className="bg-slate-50 dark:bg-slate-900/60 border-b border-slate-200 dark:border-slate-800 text-xs text-slate-500">
                <tr>
                  <th className="text-left font-medium px-4 py-3">Employee</th>
                  <th className="text-left font-medium px-4 py-3">Department / Role</th>
                  <th className="text-left font-medium px-4 py-3">Mobile</th>
                  <th className="text-right font-medium px-4 py-3">Monthly CTC</th>
                  <th className="text-left font-medium px-4 py-3">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {employees.map((e) => (
                  <tr key={e.id}>
                    <td className="px-4 py-3"><div className="font-medium">{e.name}</div><div className="text-xs font-mono text-slate-500">{e.empCode}</div></td>
                    <td className="px-4 py-3">{e.designation} · {e.department}</td>
                    <td className="px-4 py-3 font-mono text-xs">{e.mobile || '—'}</td>
                    <td className="px-4 py-3 text-right font-mono font-semibold">{formatINR((e.basicSalary || 0) + (e.allowances || 0), 0)}</td>
                    <td className="px-4 py-3"><StatusText status={e.status} /></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </TableShell>
        )
      )}

      {tab === 'attendance' && (
        attendance.length === 0 ? (
          <EmptyState title="No attendance logged" description="Mark check-in/check-out, late entries, half days, and leaves." />
        ) : (
          <TableShell>
            <table className="w-full text-sm">
              <thead className="bg-slate-50 dark:bg-slate-900/60 border-b border-slate-200 dark:border-slate-800 text-xs text-slate-500">
                <tr>
                  <th className="text-left font-medium px-4 py-3">Date</th>
                  <th className="text-left font-medium px-4 py-3">Employee</th>
                  <th className="text-left font-medium px-4 py-3">Check-In / Out</th>
                  <th className="text-right font-medium px-4 py-3">Hours</th>
                  <th className="text-left font-medium px-4 py-3">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {attendance.map((a) => (
                  <tr key={a.id}>
                    <td className="px-4 py-3">{formatDateIN(a.date)}</td>
                    <td className="px-4 py-3 font-medium">{a.employeeName}</td>
                    <td className="px-4 py-3 font-mono text-xs">{a.checkIn || '—'} → {a.checkOut || '—'}</td>
                    <td className="px-4 py-3 text-right font-mono">{a.workingHours ?? 0}h</td>
                    <td className="px-4 py-3"><StatusText status={a.status} /></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </TableShell>
        )
      )}

      {tab === 'payroll' && (
        payroll.length === 0 ? (
          <EmptyState title="No payroll slips generated" description="Generate monthly salary slips and finalize payouts as Owner." />
        ) : (
          <TableShell>
            <table className="w-full text-sm">
              <thead className="bg-slate-50 dark:bg-slate-900/60 border-b border-slate-200 dark:border-slate-800 text-xs text-slate-500">
                <tr>
                  <th className="text-left font-medium px-4 py-3">Slip No</th>
                  <th className="text-left font-medium px-4 py-3">Employee</th>
                  <th className="text-left font-medium px-4 py-3">Period</th>
                  <th className="text-right font-medium px-4 py-3">Net Salary</th>
                  <th className="text-left font-medium px-4 py-3">Status</th>
                  <th className="text-right font-medium px-4 py-3">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {payroll.map((p) => (
                  <tr key={p.id}>
                    <td className="px-4 py-3 font-mono text-xs">{p.payrollNo}</td>
                    <td className="px-4 py-3 font-medium">{p.employeeName}</td>
                    <td className="px-4 py-3 font-mono">{p.month}/{p.year}</td>
                    <td className="px-4 py-3 text-right font-mono font-semibold">{formatINR(p.netSalary)}</td>
                    <td className="px-4 py-3"><StatusText status={p.status} /></td>
                    <td className="px-4 py-3 text-right">
                      <div className="flex justify-end gap-1.5">
                        <button onClick={() => generateSalarySlipPDF(p, settings)} title="Download Salary Slip PDF" className="p-1.5 rounded hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer">
                          <Download className="w-4 h-4" />
                        </button>
                        {isOwner && p.status !== 'paid' && (
                          <button
                            onClick={() => void payPayrollAtomic(p, 'bank', profile!).then(refreshAll).then(() => notify('success', `Salary paid for ${p.employeeName}.`))}
                            title="Approve & Mark Paid"
                            className="p-1.5 rounded text-emerald-700 hover:bg-emerald-50 cursor-pointer"
                          >
                            <CheckCircle2 className="w-4 h-4" />
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </TableShell>
        )
      )}

      {/* Employee modal */}
      <Modal open={empOpen} title="Add Employee" onClose={() => setEmpOpen(false)} size="md">
        <div className="space-y-4">
          <div className="grid sm:grid-cols-2 gap-4">
            <Field label="Full Name" required><input value={name} onChange={(e) => setName(e.target.value)} className={inputCls} /></Field>
            <Field label="Mobile"><input value={mobile} onChange={(e) => setMobile(e.target.value)} className={inputCls} /></Field>
          </div>
          <div className="grid sm:grid-cols-2 gap-4">
            <Field label="Designation"><input value={designation} onChange={(e) => setDesignation(e.target.value)} className={inputCls} /></Field>
            <Field label="Department"><input value={department} onChange={(e) => setDepartment(e.target.value)} className={inputCls} /></Field>
          </div>
          <div className="grid sm:grid-cols-2 gap-4">
            <Field label="Basic Salary (₹)"><input type="number" value={basicSalary} onChange={(e) => setBasicSalary(e.target.value)} className={`${inputCls} font-mono`} /></Field>
            <Field label="Allowances (₹)"><input type="number" value={allowances} onChange={(e) => setAllowances(e.target.value)} className={`${inputCls} font-mono`} /></Field>
          </div>
          <div className="grid sm:grid-cols-3 gap-4">
            <Field label="Bank Name"><input value={bankName} onChange={(e) => setBankName(e.target.value)} className={inputCls} /></Field>
            <Field label="Account No"><input value={accountNo} onChange={(e) => setAccountNo(e.target.value)} className={`${inputCls} font-mono`} /></Field>
            <Field label="IFSC"><input value={ifsc} onChange={(e) => setIfsc(e.target.value)} className={`${inputCls} font-mono`} /></Field>
          </div>
          <div className="flex justify-end gap-2"><button onClick={() => setEmpOpen(false)} className={btnSecondary}>Cancel</button><button onClick={() => void handleSaveEmployee()} className={btnPrimary}>Save Employee</button></div>
        </div>
      </Modal>

      {/* Attendance modal */}
      <Modal open={attOpen} title="Mark Daily Attendance" onClose={() => setAttOpen(false)} size="sm">
        <div className="space-y-4">
          <Field label="Employee" required>
            <select value={attEmpId} onChange={(e) => setAttEmpId(e.target.value)} className={inputCls}>
              <option value="">— Select —</option>
              {employees.map((e) => <option key={e.id} value={e.id}>{e.name}</option>)}
            </select>
          </Field>
          <Field label="Date"><input type="date" value={attDate} onChange={(e) => setAttDate(e.target.value)} className={inputCls} /></Field>
          <div className="grid grid-cols-2 gap-3">
            <Field label="Check-In"><input type="time" value={attIn} onChange={(e) => setAttIn(e.target.value)} className={inputCls} /></Field>
            <Field label="Check-Out"><input type="time" value={attOut} onChange={(e) => setAttOut(e.target.value)} className={inputCls} /></Field>
          </div>
          <Field label="Status">
            <select value={attStatus} onChange={(e) => setAttStatus(e.target.value as typeof attStatus)} className={inputCls}>
              <option value="present">Present</option><option value="late">Late Entry</option><option value="half_day">Half Day</option><option value="leave">Leave</option><option value="absent">Absent</option>
            </select>
          </Field>
          <div className="flex justify-end gap-2"><button onClick={() => setAttOpen(false)} className={btnSecondary}>Cancel</button><button onClick={() => void handleSaveAttendance()} className={btnPrimary}>Save</button></div>
        </div>
      </Modal>

      {/* Payroll modal */}
      <Modal open={payOpen} title="Generate Monthly Payroll Slip" onClose={() => setPayOpen(false)} size="sm">
        <div className="space-y-4">
          <Field label="Employee" required>
            <select value={payEmpId} onChange={(e) => setPayEmpId(e.target.value)} className={inputCls}>
              <option value="">— Select —</option>
              {employees.map((e) => <option key={e.id} value={e.id}>{e.name} (Base {formatINR((e.basicSalary || 0) + (e.allowances || 0), 0)})</option>)}
            </select>
          </Field>
          <div className="grid grid-cols-2 gap-3">
            <Field label="Month (1-12)"><input type="number" min={1} max={12} value={payMonth} onChange={(e) => setPayMonth(e.target.value)} className={inputCls} /></Field>
            <Field label="Year"><input type="number" value={payYear} onChange={(e) => setPayYear(e.target.value)} className={inputCls} /></Field>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <Field label="Incentives (₹)"><input type="number" value={incentives} onChange={(e) => setIncentives(e.target.value)} className={`${inputCls} font-mono`} /></Field>
            <Field label="Overtime (₹)"><input type="number" value={overtime} onChange={(e) => setOvertime(e.target.value)} className={`${inputCls} font-mono`} /></Field>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <Field label="Deductions (₹)"><input type="number" value={deductions} onChange={(e) => setDeductions(e.target.value)} className={`${inputCls} font-mono`} /></Field>
            <Field label="Advances (₹)"><input type="number" value={advances} onChange={(e) => setAdvances(e.target.value)} className={`${inputCls} font-mono`} /></Field>
          </div>
          <div className="flex justify-end gap-2"><button onClick={() => setPayOpen(false)} className={btnSecondary}>Cancel</button><button onClick={() => void handleGeneratePayroll()} className={btnPrimary}>Generate Slip</button></div>
        </div>
      </Modal>
    </div>
  );
}

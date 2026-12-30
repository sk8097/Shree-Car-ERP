import { useMemo, useState } from 'react';
import { Download, FileJson, Printer } from 'lucide-react';
import { useErpData } from '../contexts/ErpDataContext';
import { docTypeLabel, downloadCSV, downloadJSON, formatINR, round2, todayISO } from '../lib/indianFormat';
import { generateReportPDF } from '../lib/pdfGenerator';
import { btnPrimary, btnSecondary, KpiCard, PageHeader, TableShell } from '../components/ui/Primitives';

export function ReportsModule({ fy }: { fy: string }) {
  const { salesInvoices, purchaseInvoices, products, settings, kpis } = useErpData();
  const [tab, setTab] = useState<'gst' | 'hsn' | 'sales' | 'purchase' | 'inventory'>('gst');
  const [fromDate, setFromDate] = useState('');
  const [toDate, setToDate] = useState('');

  const inRange = (d?: string) => {
    if (!d) return true;
    if (fromDate && d < fromDate) return false;
    if (toDate && d > toDate) return false;
    return true;
  };

  const validSales = useMemo(
    () =>
      salesInvoices.filter(
        (i) =>
          i.status !== 'cancelled' &&
          ['tax_invoice', 'bill_of_supply', 'export', 'credit_note'].includes(i.docType) &&
          inRange(i.invoiceDate)
      ),
    [salesInvoices, fromDate, toDate]
  );

  const validPurchases = useMemo(
    () =>
      purchaseInvoices.filter(
        (p) => p.status !== 'cancelled' && ['purchase_invoice', 'purchase_return'].includes(p.docType) && inRange(p.docDate)
      ),
    [purchaseInvoices, fromDate, toDate]
  );

  const gstr1B2B = validSales.filter((i) => Boolean(i.customerGstin) && i.docType !== 'credit_note');
  const gstr1B2C = validSales.filter((i) => !i.customerGstin && i.docType !== 'credit_note');

  const outCgst = round2(validSales.reduce((s, i) => s + (i.docType === 'credit_note' ? -1 : 1) * (i.cgstTotal || 0), 0));
  const outSgst = round2(validSales.reduce((s, i) => s + (i.docType === 'credit_note' ? -1 : 1) * (i.sgstTotal || 0), 0));
  const outIgst = round2(validSales.reduce((s, i) => s + (i.docType === 'credit_note' ? -1 : 1) * (i.igstTotal || 0), 0));

  const inCgst = round2(validPurchases.reduce((s, p) => s + (p.docType === 'purchase_return' ? -1 : 1) * (p.cgstTotal || 0), 0));
  const inSgst = round2(validPurchases.reduce((s, p) => s + (p.docType === 'purchase_return' ? -1 : 1) * (p.sgstTotal || 0), 0));
  const inIgst = round2(validPurchases.reduce((s, p) => s + (p.docType === 'purchase_return' ? -1 : 1) * (p.igstTotal || 0), 0));

  const hsnSummary = useMemo(() => {
    const map = new Map<string, { hsn: string; qty: number; taxable: number; cgst: number; sgst: number; igst: number }>();
    for (const inv of validSales) {
      const sign = inv.docType === 'credit_note' ? -1 : 1;
      for (const it of inv.items || []) {
        const key = it.hsnCode || 'NA';
        if (!map.has(key)) map.set(key, { hsn: key, qty: 0, taxable: 0, cgst: 0, sgst: 0, igst: 0 });
        const row = map.get(key)!;
        row.qty = round2(row.qty + sign * it.qty);
        row.taxable = round2(row.taxable + sign * it.taxableValue);
        row.cgst = round2(row.cgst + sign * it.cgst);
        row.sgst = round2(row.sgst + sign * it.sgst);
        row.igst = round2(row.igst + sign * it.igst);
      }
    }
    return Array.from(map.values()).sort((a, b) => b.taxable - a.taxable);
  }, [validSales]);

  const exportCurrentPDF = () => {
    if (tab === 'sales' || tab === 'gst') {
      generateReportPDF(
        tab === 'gst' ? 'GSTR-1 Sales Summary' : 'Sales Register',
        `Financial Year ${fy} · Generated ${todayISO()}`,
        ['Invoice No', 'Date', 'Customer', 'GSTIN', 'Taxable', 'CGST', 'SGST', 'IGST', 'Total'],
        validSales.map((i) => [i.invoiceNo, i.invoiceDate, i.customerName, i.customerGstin || 'B2C', i.taxableTotal, i.cgstTotal, i.sgstTotal, i.igstTotal, i.grandTotal]),
        settings
      );
    } else if (tab === 'hsn') {
      generateReportPDF(
        'HSN-wise Sales Summary',
        `Financial Year ${fy}`,
        ['HSN/SAC', 'Qty', 'Taxable Value', 'CGST', 'SGST', 'IGST'],
        hsnSummary.map((r) => [r.hsn, r.qty, r.taxable, r.cgst, r.sgst, r.igst]),
        settings
      );
    } else if (tab === 'purchase') {
      generateReportPDF(
        'Purchase Register',
        `Financial Year ${fy}`,
        ['Doc No', 'Date', 'Supplier', 'GSTIN', 'Taxable', 'ITC GST', 'Total'],
        validPurchases.map((p) => [p.docNo, p.docDate, p.supplierName, p.supplierGstin || '', p.taxableTotal, p.cgstTotal + p.sgstTotal + p.igstTotal, p.grandTotal]),
        settings
      );
    } else {
      generateReportPDF(
        'Inventory Valuation Report',
        `As of ${todayISO()}`,
        ['SKU', 'Product', 'HSN', 'Qty', 'Cost', 'Valuation'],
        products.map((p) => [p.sku, p.name, p.hsnCode || '', p.stockQty, p.purchasePrice || p.sellingPrice, round2(p.stockQty * (p.purchasePrice || p.sellingPrice))]),
        settings
      );
    }
  };

  return (
    <div className="space-y-5">
      <PageHeader
        title="Reports & GST Compliance"
        subtitle="GSTR-1 & GSTR-3B preparation summaries, HSN report, ITC reconciliation, and financial registers (export only — no simulated portal filing)"
        actions={
          <>
            <button onClick={() => window.print()} className={btnSecondary}><Printer className="w-4 h-4" /> Print</button>
            <button
              onClick={() =>
                downloadJSON(`${(settings.companyName || 'Shree_Car_Accessories').replace(/[^\w-]+/g, '_')}_GSTR1_EInvoice_Ready_${fy}.json`, {
                  gstin: settings.gstin || 'CONFIGURE_IN_SETTINGS',
                  financialYear: fy,
                  note: 'Preparation schema only. Submit via authorized GSTN/GSP portal.',
                  b2b: gstr1B2B,
                  b2cCount: gstr1B2C.length,
                  hsnSummary,
                })
              }
              className={btnSecondary}
            >
              <FileJson className="w-4 h-4" /> E-Invoice / GSTR JSON
            </button>
            <button onClick={exportCurrentPDF} className={btnPrimary}><Download className="w-4 h-4" /> Export PDF</button>
          </>
        }
      />

      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 no-print">
        <div className="flex items-center gap-1 p-1 bg-slate-100 dark:bg-slate-900 rounded-lg w-fit flex-wrap">
          {(
            [
              ['gst', 'GSTR-1 & GSTR-3B'],
              ['hsn', 'HSN Summary'],
              ['sales', 'Sales Register'],
              ['purchase', 'Purchase Register'],
              ['inventory', 'Inventory Valuation'],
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

        <div className="flex items-center gap-2 text-xs">
          <input type="date" value={fromDate} onChange={(e) => setFromDate(e.target.value)} className="px-2.5 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900" />
          <span className="text-slate-400">to</span>
          <input type="date" value={toDate} onChange={(e) => setToDate(e.target.value)} className="px-2.5 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900" />
        </div>
      </div>

      {tab === 'gst' && (
        <div className="space-y-5">
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
            <KpiCard label="Output GST (Sales)" value={formatINR(outCgst + outSgst + outIgst)} subtext={`B2B: ${gstr1B2B.length} · B2C: ${gstr1B2C.length}`} />
            <KpiCard label="Input GST (ITC)" value={formatINR(inCgst + inSgst + inIgst)} tone="accent" />
            <KpiCard label="Net GST Payable" value={formatINR(Math.max(0, outCgst + outSgst + outIgst - (inCgst + inSgst + inIgst)))} tone="warning" />
            <KpiCard label="Excess ITC Credit" value={formatINR(Math.max(0, inCgst + inSgst + inIgst - (outCgst + outSgst + outIgst)))} tone="positive" />
          </div>

          <TableShell>
            <table className="w-full text-sm">
              <thead className="bg-slate-50 dark:bg-slate-900/60 border-b border-slate-200 dark:border-slate-800 text-xs text-slate-500">
                <tr>
                  <th className="text-left font-medium px-4 py-3">GSTR-3B Component</th>
                  <th className="text-right font-medium px-4 py-3">CGST</th>
                  <th className="text-right font-medium px-4 py-3">SGST</th>
                  <th className="text-right font-medium px-4 py-3">IGST</th>
                  <th className="text-right font-medium px-4 py-3">Total Tax</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                <tr>
                  <td className="px-4 py-3 font-medium">3.1 Outward Taxable Supplies (Output GST)</td>
                  <td className="px-4 py-3 text-right font-mono">{formatINR(outCgst)}</td>
                  <td className="px-4 py-3 text-right font-mono">{formatINR(outSgst)}</td>
                  <td className="px-4 py-3 text-right font-mono">{formatINR(outIgst)}</td>
                  <td className="px-4 py-3 text-right font-mono font-semibold">{formatINR(outCgst + outSgst + outIgst)}</td>
                </tr>
                <tr>
                  <td className="px-4 py-3 font-medium">4. Eligible Input Tax Credit (Purchases)</td>
                  <td className="px-4 py-3 text-right font-mono">{formatINR(inCgst)}</td>
                  <td className="px-4 py-3 text-right font-mono">{formatINR(inSgst)}</td>
                  <td className="px-4 py-3 text-right font-mono">{formatINR(inIgst)}</td>
                  <td className="px-4 py-3 text-right font-mono font-semibold">{formatINR(inCgst + inSgst + inIgst)}</td>
                </tr>
                <tr className="bg-slate-50 dark:bg-slate-900 font-semibold">
                  <td className="px-4 py-3">Net Tax Liability / (ITC Balance)</td>
                  <td className="px-4 py-3 text-right font-mono">{formatINR(outCgst - inCgst)}</td>
                  <td className="px-4 py-3 text-right font-mono">{formatINR(outSgst - inSgst)}</td>
                  <td className="px-4 py-3 text-right font-mono">{formatINR(outIgst - inIgst)}</td>
                  <td className="px-4 py-3 text-right font-mono">{formatINR(outCgst + outSgst + outIgst - (inCgst + inSgst + inIgst))}</td>
                </tr>
              </tbody>
            </table>
          </TableShell>

          <p className="text-xs text-slate-500 dark:text-slate-400">
            Note: Direct GST portal filing and GSTR-2B live download are not performed here without authorized GSP API integration. Use the CSV/JSON exports to reconcile and file on the official GST portal.
          </p>
        </div>
      )}

      {tab === 'hsn' && (
        <TableShell>
          <table className="w-full text-sm">
            <thead className="bg-slate-50 dark:bg-slate-900/60 border-b border-slate-200 dark:border-slate-800 text-xs text-slate-500">
              <tr>
                <th className="text-left font-medium px-4 py-3">HSN / SAC</th>
                <th className="text-right font-medium px-4 py-3">Total Qty</th>
                <th className="text-right font-medium px-4 py-3">Taxable Value</th>
                <th className="text-right font-medium px-4 py-3">CGST</th>
                <th className="text-right font-medium px-4 py-3">SGST</th>
                <th className="text-right font-medium px-4 py-3">IGST</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {hsnSummary.map((r) => (
                <tr key={r.hsn}>
                  <td className="px-4 py-3 font-mono font-medium">{r.hsn}</td>
                  <td className="px-4 py-3 text-right font-mono">{r.qty}</td>
                  <td className="px-4 py-3 text-right font-mono">{formatINR(r.taxable)}</td>
                  <td className="px-4 py-3 text-right font-mono">{formatINR(r.cgst)}</td>
                  <td className="px-4 py-3 text-right font-mono">{formatINR(r.sgst)}</td>
                  <td className="px-4 py-3 text-right font-mono">{formatINR(r.igst)}</td>
                </tr>
              ))}
              {hsnSummary.length === 0 && (
                <tr><td colSpan={6} className="px-4 py-10 text-center text-slate-500">No HSN data available for the selected range.</td></tr>
              )}
            </tbody>
          </table>
        </TableShell>
      )}

      {tab === 'sales' && (
        <div className="space-y-3">
          <button
            onClick={() =>
              downloadCSV(
                `Sales_Register_${todayISO()}`,
                ['Type', 'Invoice No', 'Date', 'Customer', 'GSTIN', 'Taxable', 'CGST', 'SGST', 'IGST', 'Grand Total', 'Balance'],
                validSales.map((i) => [docTypeLabel(i.docType), i.invoiceNo, i.invoiceDate, i.customerName, i.customerGstin || '', i.taxableTotal, i.cgstTotal, i.sgstTotal, i.igstTotal, i.grandTotal, i.balanceDue])
              )
            }
            className={btnSecondary}
          >
            <Download className="w-4 h-4" /> Download Sales Register CSV
          </button>
          <TableShell>
            <table className="w-full text-sm">
              <thead className="bg-slate-50 dark:bg-slate-900/60 border-b border-slate-200 dark:border-slate-800 text-xs text-slate-500">
                <tr>
                  <th className="text-left px-4 py-3">Invoice</th>
                  <th className="text-left px-4 py-3">Date</th>
                  <th className="text-left px-4 py-3">Customer</th>
                  <th className="text-right px-4 py-3">Taxable</th>
                  <th className="text-right px-4 py-3">Total Tax</th>
                  <th className="text-right px-4 py-3">Grand Total</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {validSales.map((i) => (
                  <tr key={i.id}>
                    <td className="px-4 py-3 font-mono text-xs">{i.invoiceNo}</td>
                    <td className="px-4 py-3">{i.invoiceDate}</td>
                    <td className="px-4 py-3">{i.customerName}</td>
                    <td className="px-4 py-3 text-right font-mono">{formatINR(i.taxableTotal)}</td>
                    <td className="px-4 py-3 text-right font-mono">{formatINR(i.cgstTotal + i.sgstTotal + i.igstTotal)}</td>
                    <td className="px-4 py-3 text-right font-mono font-semibold">{formatINR(i.grandTotal)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </TableShell>
        </div>
      )}

      {tab === 'purchase' && (
        <TableShell>
          <table className="w-full text-sm">
            <thead className="bg-slate-50 dark:bg-slate-900/60 border-b border-slate-200 dark:border-slate-800 text-xs text-slate-500">
              <tr>
                <th className="text-left px-4 py-3">Doc No</th>
                <th className="text-left px-4 py-3">Date</th>
                <th className="text-left px-4 py-3">Supplier</th>
                <th className="text-right px-4 py-3">Taxable</th>
                <th className="text-right px-4 py-3">ITC GST</th>
                <th className="text-right px-4 py-3">Total</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {validPurchases.map((p) => (
                <tr key={p.id}>
                  <td className="px-4 py-3 font-mono text-xs">{p.docNo}</td>
                  <td className="px-4 py-3">{p.docDate}</td>
                  <td className="px-4 py-3">{p.supplierName}</td>
                  <td className="px-4 py-3 text-right font-mono">{formatINR(p.taxableTotal)}</td>
                  <td className="px-4 py-3 text-right font-mono">{formatINR(p.cgstTotal + p.sgstTotal + p.igstTotal)}</td>
                  <td className="px-4 py-3 text-right font-mono font-semibold">{formatINR(p.grandTotal)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </TableShell>
      )}

      {tab === 'inventory' && (
        <div className="space-y-4">
          <KpiCard label="Total Inventory Valuation (at Cost)" value={formatINR(kpis.inventoryValue)} tone="accent" />
          <TableShell>
            <table className="w-full text-sm">
              <thead className="bg-slate-50 dark:bg-slate-900/60 border-b border-slate-200 dark:border-slate-800 text-xs text-slate-500">
                <tr>
                  <th className="text-left px-4 py-3">SKU</th>
                  <th className="text-left px-4 py-3">Product</th>
                  <th className="text-right px-4 py-3">Qty</th>
                  <th className="text-right px-4 py-3">Unit Cost</th>
                  <th className="text-right px-4 py-3">Valuation</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {products.filter((p) => p.itemType === 'product').map((p) => {
                  const unitCost = p.purchasePrice || p.sellingPrice;
                  return (
                    <tr key={p.id}>
                      <td className="px-4 py-3 font-mono text-xs">{p.sku}</td>
                      <td className="px-4 py-3">{p.name}</td>
                      <td className="px-4 py-3 text-right font-mono">{p.stockQty}</td>
                      <td className="px-4 py-3 text-right font-mono">{formatINR(unitCost)}</td>
                      <td className="px-4 py-3 text-right font-mono font-semibold">{formatINR(round2(Math.max(0, p.stockQty) * unitCost))}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </TableShell>
        </div>
      )}
    </div>
  );
}

import type { InvoiceLineItem, SupplyType } from './types';

export function formatINR(value: number, decimals = 2): string {
  const safe = Number.isFinite(value) ? value : 0;
  return new Intl.NumberFormat('en-IN', {
    style: 'currency',
    currency: 'INR',
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals,
  }).format(safe);
}

export function formatINRCompact(value: number): string {
  const safe = Number.isFinite(value) ? value : 0;
  const abs = Math.abs(safe);
  const sign = safe < 0 ? '-' : '';
  if (abs >= 1e7) return `${sign}₹${(abs / 1e7).toFixed(2)} Cr`;
  if (abs >= 1e5) return `${sign}₹${(abs / 1e5).toFixed(2)} L`;
  if (abs >= 1e3) return `${sign}₹${(abs / 1e3).toFixed(1)}k`;
  return formatINR(safe, 0);
}

export function todayISO(): string {
  // Format in Asia/Kolkata timezone
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Kolkata',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(new Date());
}

export function formatDateIN(dateStr?: string): string {
  if (!dateStr) return '—';
  const d = new Date(dateStr);
  if (Number.isNaN(d.getTime())) return dateStr;
  return new Intl.DateTimeFormat('en-IN', {
    timeZone: 'Asia/Kolkata',
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  }).format(d);
}

export function round2(n: number): number {
  return Math.round((Number(n) || 0) * 100) / 100;
}

const ONES = [
  '', 'One', 'Two', 'Three', 'Four', 'Five', 'Six', 'Seven', 'Eight', 'Nine',
  'Ten', 'Eleven', 'Twelve', 'Thirteen', 'Fourteen', 'Fifteen', 'Sixteen',
  'Seventeen', 'Eighteen', 'Nineteen',
];
const TENS = [
  '', '', 'Twenty', 'Thirty', 'Forty', 'Fifty', 'Sixty', 'Seventy', 'Eighty', 'Ninety',
];

function twoDigitWords(n: number): string {
  if (n < 20) return ONES[n];
  return `${TENS[Math.floor(n / 10)]}${n % 10 ? ' ' + ONES[n % 10] : ''}`.trim();
}

function threeDigitWords(n: number): string {
  const h = Math.floor(n / 100);
  const rest = n % 100;
  return [h ? `${ONES[h]} Hundred` : '', rest ? twoDigitWords(rest) : '']
    .filter(Boolean)
    .join(' ');
}

export function amountInWordsINR(amount: number): string {
  const safe = Math.max(0, round2(amount));
  const rupees = Math.floor(safe);
  const paise = Math.round((safe - rupees) * 100);

  if (rupees === 0 && paise === 0) return 'Rupees Zero Only';

  const crore = Math.floor(rupees / 10000000);
  const lakh = Math.floor((rupees % 10000000) / 100000);
  const thousand = Math.floor((rupees % 100000) / 1000);
  const hundred = rupees % 1000;

  const parts: string[] = [];
  if (crore) parts.push(`${twoDigitWords(crore)} Crore`);
  if (lakh) parts.push(`${twoDigitWords(lakh)} Lakh`);
  if (thousand) parts.push(`${twoDigitWords(thousand)} Thousand`);
  if (hundred) parts.push(threeDigitWords(hundred));

  let result = `Rupees ${parts.join(' ')}`;
  if (paise > 0) {
    result += ` and ${twoDigitWords(paise)} Paise`;
  }
  return `${result} Only`;
}

export function calculateLineItem(
  item: Pick<InvoiceLineItem, 'productId' | 'name' | 'hsnCode' | 'qty' | 'unit' | 'rate' | 'discountPct' | 'gstRate' | 'serialNo'>,
  supplyType: SupplyType,
  reverseCharge = false
): InvoiceLineItem {
  const gross = round2((item.qty || 0) * (item.rate || 0));
  const discountAmt = round2(gross * ((item.discountPct || 0) / 100));
  const taxableValue = round2(Math.max(0, gross - discountAmt));

  const effectiveRate =
    supplyType === 'exempt' || supplyType === 'nil' || supplyType === 'zero'
      ? 0
      : Number(item.gstRate) || 0;

  let cgst = 0;
  let sgst = 0;
  let igst = 0;
  const cess = 0;

  if (!reverseCharge && effectiveRate > 0) {
    if (supplyType === 'intra') {
      cgst = round2(taxableValue * (effectiveRate / 200));
      sgst = round2(taxableValue * (effectiveRate / 200));
    } else {
      igst = round2(taxableValue * (effectiveRate / 100));
    }
  }

  const lineTotal = round2(taxableValue + cgst + sgst + igst + cess);

  return {
    productId: item.productId,
    name: item.name,
    hsnCode: item.hsnCode,
    qty: Number(item.qty) || 0,
    unit: item.unit || 'Nos',
    rate: Number(item.rate) || 0,
    discountPct: Number(item.discountPct) || 0,
    taxableValue,
    gstRate: effectiveRate,
    cgst,
    sgst,
    igst,
    cess,
    lineTotal,
    serialNo: item.serialNo,
  };
}

export function calculateInvoiceTotals(items: InvoiceLineItem[], extraCharges = 0) {
  const subtotal = round2(items.reduce((s, it) => s + round2(it.qty * it.rate), 0));
  const totalDiscount = round2(items.reduce((s, it) => s + round2(it.qty * it.rate - it.taxableValue), 0));
  const taxableTotal = round2(items.reduce((s, it) => s + it.taxableValue, 0));
  const cgstTotal = round2(items.reduce((s, it) => s + it.cgst, 0));
  const sgstTotal = round2(items.reduce((s, it) => s + it.sgst, 0));
  const igstTotal = round2(items.reduce((s, it) => s + it.igst, 0));
  const cessTotal = round2(items.reduce((s, it) => s + it.cess, 0));
  const rawGrand = round2(taxableTotal + cgstTotal + sgstTotal + igstTotal + cessTotal + (extraCharges || 0));
  const grandTotal = Math.round(rawGrand);
  const roundOff = round2(grandTotal - rawGrand);

  return {
    subtotal,
    totalDiscount,
    taxableTotal,
    cgstTotal,
    sgstTotal,
    igstTotal,
    cessTotal,
    roundOff,
    grandTotal,
    amountInWords: amountInWordsINR(grandTotal),
  };
}

export function downloadCSV(filename: string, headers: string[], rows: (string | number | undefined | null)[][]): void {
  const escape = (val: string | number | undefined | null) => {
    const s = String(val ?? '');
    if (s.includes(',') || s.includes('"') || s.includes('\n')) {
      return `"${s.replace(/"/g, '""')}"`;
    }
    return s;
  };
  const csv = [headers.map(escape).join(','), ...rows.map((r) => r.map(escape).join(','))].join('\n');
  const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename.endsWith('.csv') ? filename : `${filename}.csv`;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

export function downloadJSON(filename: string, data: unknown): void {
  const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename.endsWith('.json') ? filename : `${filename}.json`;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

export function buildWhatsAppLink(phone: string | undefined, message: string): string {
  const cleaned = (phone || '').replace(/\D/g, '');
  const withCountry = cleaned.length === 10 ? `91${cleaned}` : cleaned;
  const base = withCountry ? `https://wa.me/${withCountry}` : 'https://wa.me/';
  return `${base}?text=${encodeURIComponent(message)}`;
}

export function docTypeLabel(docType: string): string {
  const map: Record<string, string> = {
    tax_invoice: 'Tax Invoice',
    bill_of_supply: 'Bill of Supply',
    proforma: 'Proforma Invoice',
    export: 'Export Invoice',
    credit_note: 'Credit Note',
    debit_note: 'Debit Note',
    delivery_challan: 'Delivery Challan',
    receipt: 'Payment Receipt',
    quotation: 'Quotation',
    sales_order: 'Sales Order',
    enquiry: 'Enquiry',
    requisition: 'Purchase Requisition',
    po: 'Purchase Order',
    grn: 'Goods Receipt Note',
    purchase_invoice: 'Purchase Invoice',
    purchase_return: 'Purchase Return',
  };
  return map[docType] || docType;
}

export function generateId(prefix = 'id'): string {
  const rand = Math.random().toString(36).slice(2, 10);
  return `${prefix}_${Date.now().toString(36)}_${rand}`;
}

import jsPDF from 'jspdf';
import autoTable from 'jspdf-autotable';
import { amountInWordsINR, docTypeLabel, formatDateIN } from './indianFormat';
import { DEFAULT_BUSINESS_SETTINGS, type BusinessSettings, type PayrollRecord, type SalesInvoice } from './types';

function pdfINR(val: number): string {
  return `Rs. ${new Intl.NumberFormat('en-IN', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(Number(val) || 0)}`;
}

export function generateInvoicePDF(invoice: SalesInvoice, business: BusinessSettings): void {
  const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
  const pageWidth = doc.internal.pageSize.getWidth();

  const companyTitle = business.companyName?.trim() || DEFAULT_BUSINESS_SETTINGS.companyName;
  const tagline = business.tagline?.trim() || DEFAULT_BUSINESS_SETTINGS.tagline || '';
  const specialty = business.specialty?.trim() || DEFAULT_BUSINESS_SETTINGS.specialty || '';

  // Header band with Shree Car Accessories orange-red accent stripe
  doc.setFillColor(15, 23, 42);
  doc.rect(0, 0, pageWidth, 31, 'F');
  doc.setFillColor(234, 88, 12);
  doc.rect(0, 31, pageWidth, 2, 'F');

  doc.setTextColor(255, 255, 255);
  doc.setFontSize(17);
  doc.setFont('helvetica', 'bold');
  doc.text(companyTitle.toUpperCase(), 14, 11);
  if (tagline) {
    doc.setTextColor(251, 146, 60);
    doc.setFontSize(8);
    doc.setFont('helvetica', 'bold');
    doc.text(tagline.toUpperCase(), 14, 16);
  }
  doc.setTextColor(226, 232, 240);
  doc.setFontSize(7.5);
  doc.setFont('helvetica', 'normal');
  if (specialty) {
    const specLine = doc.splitTextToSize(`Spe. In: ${specialty}`, 128);
    doc.text(specLine[0] || '', 14, 21);
  }
  const contactLine = [business.address, business.city, business.state, business.pincode]
    .filter(Boolean)
    .join(', ');
  if (contactLine) {
    const addrShort = doc.splitTextToSize(contactLine, 128);
    doc.text(addrShort[0] || '', 14, 26);
  }

  // Document type label right
  doc.setTextColor(255, 255, 255);
  doc.setFontSize(12);
  doc.setFont('helvetica', 'bold');
  doc.text(docTypeLabel(invoice.docType).toUpperCase(), pageWidth - 14, 11, { align: 'right' });
  doc.setFontSize(8.5);
  doc.setFont('helvetica', 'normal');
  if (business.phone) {
    const phLabel = business.contactPerson ? `${business.contactPerson}: ${business.phone}` : `Ph: ${business.phone}`;
    doc.text(phLabel, pageWidth - 14, 17, { align: 'right' });
  }
  if (business.gstin) {
    doc.text(`GSTIN: ${business.gstin}`, pageWidth - 14, 22, { align: 'right' });
  }
  if (business.email) {
    doc.text(business.email, pageWidth - 14, 27, { align: 'right' });
  }

  // Metadata boxes
  doc.setTextColor(15, 23, 42);
  doc.setDrawColor(203, 213, 225);
  doc.rect(14, 38, 92, 33);
  doc.rect(108, 38, 88, 33);

  doc.setFontSize(8);
  doc.setFont('helvetica', 'bold');
  doc.text('M/s. (BILL TO)', 18, 43);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(10);
  doc.text(invoice.customerName || 'Walk-in Customer', 18, 49);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.5);
  if (invoice.customerAddress) {
    const addrLines = doc.splitTextToSize(invoice.customerAddress, 84);
    doc.text(addrLines.slice(0, 2), 18, 54);
  }
  if (invoice.customerPhone) doc.text(`Mob No: ${invoice.customerPhone}`, 18, 63);
  if (invoice.customerGstin) doc.text(`GSTIN: ${invoice.customerGstin}`, 18, 68);

  doc.setFontSize(8);
  doc.setFont('helvetica', 'bold');
  doc.text('BILL / DOCUMENT DETAILS', 112, 43);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.5);
  doc.text(`Bill No: ${invoice.invoiceNo}`, 112, 49);
  doc.text(`Date: ${formatDateIN(invoice.invoiceDate)}`, 112, 54);
  if (invoice.vehicleNo) {
    doc.setFont('helvetica', 'bold');
    doc.text(`Vehicle No: ${invoice.vehicleNo.toUpperCase()}`, 112, 59);
    doc.setFont('helvetica', 'normal');
  } else {
    doc.text(`Due Date: ${invoice.dueDate ? formatDateIN(invoice.dueDate) : 'On Receipt'}`, 112, 59);
  }
  doc.text(`Place of Supply: ${invoice.placeOfSupply || invoice.customerState || business.state}`, 112, 64);
  doc.text(
    `State Code: ${invoice.customerStateCode || business.stateCode || '27'}  |  RCM: ${invoice.reverseCharge ? 'Yes' : 'No'}`,
    112,
    68.5
  );

  // Line items table
  const isIntra = invoice.supplyType === 'intra';
  const head = isIntra
    ? [['#', 'Description', 'HSN/SAC', 'Qty', 'Unit', 'Rate', 'Disc%', 'Taxable', 'CGST', 'SGST', 'Total']]
    : [['#', 'Description', 'HSN/SAC', 'Qty', 'Unit', 'Rate', 'Disc%', 'Taxable', 'IGST', 'Rate%', 'Total']];

  const body = (invoice.items || []).map((item, idx) =>
    isIntra
      ? [
          String(idx + 1),
          item.name,
          item.hsnCode || '-',
          String(item.qty),
          item.unit || 'Nos',
          item.rate.toFixed(2),
          item.discountPct ? `${item.discountPct}%` : '-',
          item.taxableValue.toFixed(2),
          item.cgst.toFixed(2),
          item.sgst.toFixed(2),
          item.lineTotal.toFixed(2),
        ]
      : [
          String(idx + 1),
          item.name,
          item.hsnCode || '-',
          String(item.qty),
          item.unit || 'Nos',
          item.rate.toFixed(2),
          item.discountPct ? `${item.discountPct}%` : '-',
          item.taxableValue.toFixed(2),
          item.igst.toFixed(2),
          `${item.gstRate}%`,
          item.lineTotal.toFixed(2),
        ]
  );

  autoTable(doc, {
    startY: 77,
    head,
    body,
    theme: 'grid',
    headStyles: { fillColor: [30, 41, 59], textColor: 255, fontSize: 7.5 },
    bodyStyles: { fontSize: 7.5, textColor: [15, 23, 42] },
    columnStyles: {
      0: { cellWidth: 7, halign: 'center' },
      3: { halign: 'right' },
      5: { halign: 'right' },
      6: { halign: 'right' },
      7: { halign: 'right' },
      8: { halign: 'right' },
      9: { halign: 'right' },
      10: { halign: 'right' },
    },
    margin: { left: 14, right: 14 },
  });

  const afterTableY = (doc as unknown as { lastAutoTable: { finalY: number } }).lastAutoTable.finalY + 8;

  // Totals box on right
  const rightX = 122;
  doc.setFontSize(8.5);
  doc.text('Taxable Value:', rightX, afterTableY);
  doc.text(pdfINR(invoice.taxableTotal || 0), pageWidth - 14, afterTableY, { align: 'right' });

  let y = afterTableY + 5;
  if (isIntra) {
    doc.text('CGST:', rightX, y);
    doc.text(pdfINR(invoice.cgstTotal || 0), pageWidth - 14, y, { align: 'right' });
    y += 5;
    doc.text('SGST:', rightX, y);
    doc.text(pdfINR(invoice.sgstTotal || 0), pageWidth - 14, y, { align: 'right' });
    y += 5;
  } else {
    doc.text('IGST:', rightX, y);
    doc.text(pdfINR(invoice.igstTotal || 0), pageWidth - 14, y, { align: 'right' });
    y += 5;
  }
  doc.text('Round Off:', rightX, y);
  doc.text(pdfINR(invoice.roundOff || 0), pageWidth - 14, y, { align: 'right' });
  y += 6;

  doc.setFillColor(241, 245, 249);
  doc.rect(rightX - 2, y - 4.5, pageWidth - 14 - rightX + 2, 8, 'F');
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(10);
  doc.text('Grand Total:', rightX, y + 1);
  doc.text(pdfINR(invoice.grandTotal), pageWidth - 14, y + 1, { align: 'right' });

  // Amount in words & Bank details on left
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8);
  doc.text('Amount in Words:', 14, afterTableY);
  doc.setFont('helvetica', 'normal');
  const wordLines = doc.splitTextToSize(invoice.amountInWords || amountInWordsINR(invoice.grandTotal), 98);
  doc.text(wordLines, 14, afterTableY + 4.5);

  let leftY = afterTableY + 18;
  if (business.bankName || business.accountNo) {
    doc.setFont('helvetica', 'bold');
    doc.text('Bank Details:', 14, leftY);
    doc.setFont('helvetica', 'normal');
    leftY += 4.5;
    if (business.bankName) {
      doc.text(`Bank: ${business.bankName} ${business.branch ? `(${business.branch})` : ''}`, 14, leftY);
      leftY += 4;
    }
    if (business.accountNo) {
      doc.text(`A/C: ${business.accountNo}  |  IFSC: ${business.ifsc || '-'}`, 14, leftY);
      leftY += 4;
    }
    if (business.upiId) {
      doc.text(`UPI: ${business.upiId}`, 14, leftY);
      leftY += 4;
    }
  }

  // Terms & signature
  const footY = Math.max(y + 18, leftY + 10);
  if (business.terms || invoice.paymentTerms) {
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8);
    doc.text('Terms & Conditions:', 14, footY);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7.5);
    const termLines = doc.splitTextToSize(invoice.paymentTerms || business.terms, 110);
    doc.text(termLines, 14, footY + 4);
  }

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8.5);
  doc.text(`For ${companyTitle}`, pageWidth - 14, footY, { align: 'right' });
  doc.setDrawColor(148, 163, 184);
  doc.line(pageWidth - 62, footY + 16, pageWidth - 14, footY + 16);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8);
  doc.text('Authorized Signatory', pageWidth - 14, footY + 20, { align: 'right' });

  doc.save(`${invoice.invoiceNo.replace(/[^\w-]/g, '_')}.pdf`);
}

export function generateSalarySlipPDF(slip: PayrollRecord, business: BusinessSettings): void {
  const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
  const pw = doc.internal.pageSize.getWidth();

  doc.setFillColor(15, 23, 42);
  doc.rect(0, 0, pw, 24, 'F');
  doc.setTextColor(255, 255, 255);
  doc.setFontSize(15);
  doc.setFont('helvetica', 'bold');
  doc.text(business.companyName || DEFAULT_BUSINESS_SETTINGS.companyName, 14, 11);
  doc.setFontSize(9);
  doc.setFont('helvetica', 'normal');
  doc.text(`Salary Slip · ${slip.payrollNo}`, 14, 17);
  doc.text(`${slip.month}/${slip.year}`, pw - 14, 14, { align: 'right' });

  doc.setTextColor(15, 23, 42);
  doc.setFontSize(10);
  doc.text(`Employee: ${slip.employeeName}`, 14, 36);
  doc.text(`Status: ${slip.status.toUpperCase()}`, pw - 14, 36, { align: 'right' });
  doc.text(`Payment Mode: ${(slip.paymentMode || 'bank').toUpperCase()}`, 14, 42);
  if (slip.paidDate) doc.text(`Paid Date: ${formatDateIN(slip.paidDate)}`, pw - 14, 42, { align: 'right' });

  autoTable(doc, {
    startY: 50,
    head: [['Earnings', 'Amount (Rs.)', 'Deductions', 'Amount (Rs.)']],
    body: [
      ['Basic Salary', (slip.basicSalary || 0).toFixed(2), 'Deductions', (slip.deductions || 0).toFixed(2)],
      ['Allowances', (slip.allowances || 0).toFixed(2), 'Advances', (slip.advances || 0).toFixed(2)],
      ['Incentives', (slip.incentives || 0).toFixed(2), '', ''],
      ['Overtime', (slip.overtime || 0).toFixed(2), '', ''],
    ],
    theme: 'grid',
    headStyles: { fillColor: [30, 41, 59], fontSize: 9 },
  });

  const endY = (doc as unknown as { lastAutoTable: { finalY: number } }).lastAutoTable.finalY + 12;
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(12);
  doc.text(`Net Payable Salary: ${pdfINR(slip.netSalary)}`, 14, endY);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9);
  doc.text(amountInWordsINR(slip.netSalary), 14, endY + 7);

  doc.save(`Salary_Slip_${slip.payrollNo.replace(/[^\w-]/g, '_')}.pdf`);
}

export function generateReportPDF(
  title: string,
  subtitle: string,
  headers: string[],
  rows: (string | number)[][],
  business: BusinessSettings
): void {
  const doc = new jsPDF({ orientation: 'landscape', unit: 'mm', format: 'a4' });
  doc.setFontSize(15);
  doc.setFont('helvetica', 'bold');
  doc.text(`${business.companyName || DEFAULT_BUSINESS_SETTINGS.companyName} — ${title}`, 14, 15);
  doc.setFontSize(9);
  doc.setFont('helvetica', 'normal');
  doc.text(subtitle, 14, 21);

  autoTable(doc, {
    startY: 27,
    head: [headers],
    body: rows.map((r) => r.map((c) => String(c ?? ''))),
    theme: 'grid',
    headStyles: { fillColor: [30, 41, 59], fontSize: 8 },
    bodyStyles: { fontSize: 7.5 },
    margin: { left: 14, right: 14 },
  });

  doc.save(`${title.replace(/[^\w-]/g, '_')}.pdf`);
}

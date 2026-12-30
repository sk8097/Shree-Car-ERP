import { useState } from 'react';
import {
  Store,
  RefreshCw,
  ReceiptIndianRupee,
  ExternalLink,
  Share2,
  PackagePlus,
  ShoppingBag,
} from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import { useErpData } from '../contexts/ErpDataContext';
import {
  createSalesDocumentAtomic,
  seedStarterCarCatalog,
  syncAllProductsToPublicCatalog,
  syncPublicStoreConfig,
  updateStoreOrderStatus,
} from '../lib/erpService';
import {
  amountInWordsINR,
  buildWhatsAppLink,
  calculateLineItem,
  formatINR,
  round2,
  todayISO,
} from '../lib/indianFormat';
import { DEFAULT_BUSINESS_SETTINGS, type StoreOrder } from '../lib/types';
import {
  btnPrimary,
  btnSecondary,
  EmptyState,
  KpiCard,
  PageHeader,
  StatusText,
  TableShell,
} from '../components/ui/Primitives';

export function OnlineShopAdminModule({
  fy,
  onOpenStorefront,
  notify,
}: {
  fy: string;
  onOpenStorefront: () => void;
  notify: (t: 'success' | 'error', m: string) => void;
}) {
  const { profile, isOwnerOrManager } = useAuth();
  const { storeOrders, products, settings, refreshAll } = useErpData();
  const [busy, setBusy] = useState(false);

  const pendingCount = storeOrders.filter((o) => o.status === 'pending').length;
  const completedRevenue = round2(
    storeOrders.filter((o) => o.status !== 'cancelled').reduce((s, o) => s + (o.totalAmount || 0), 0)
  );

  const handleSyncStore = async () => {
    setBusy(true);
    try {
      await syncPublicStoreConfig({
        companyName: settings.companyName || DEFAULT_BUSINESS_SETTINGS.companyName,
        tagline: settings.tagline || DEFAULT_BUSINESS_SETTINGS.tagline,
        specialty: settings.specialty || DEFAULT_BUSINESS_SETTINGS.specialty,
        contactPerson: settings.contactPerson || DEFAULT_BUSINESS_SETTINGS.contactPerson,
        phone: settings.phone || DEFAULT_BUSINESS_SETTINGS.phone,
        address: settings.address || DEFAULT_BUSINESS_SETTINGS.address,
        city: settings.city || DEFAULT_BUSINESS_SETTINGS.city,
        state: settings.state || DEFAULT_BUSINESS_SETTINGS.state,
        pincode: settings.pincode || DEFAULT_BUSINESS_SETTINGS.pincode,
      });
      const count = await syncAllProductsToPublicCatalog(products);
      notify('success', `Online shop synced! ${count} products & business profile are live.`);
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'Sync failed.');
    } finally {
      setBusy(false);
    }
  };

  const handleLoadStarter = async () => {
    if (!profile || !isOwnerOrManager) return;
    setBusy(true);
    try {
      await syncPublicStoreConfig({
        companyName: settings.companyName || DEFAULT_BUSINESS_SETTINGS.companyName,
        tagline: settings.tagline || DEFAULT_BUSINESS_SETTINGS.tagline,
        specialty: settings.specialty || DEFAULT_BUSINESS_SETTINGS.specialty,
        contactPerson: settings.contactPerson || DEFAULT_BUSINESS_SETTINGS.contactPerson,
        phone: settings.phone || DEFAULT_BUSINESS_SETTINGS.phone,
        address: settings.address || DEFAULT_BUSINESS_SETTINGS.address,
        city: settings.city || DEFAULT_BUSINESS_SETTINGS.city,
        state: settings.state || DEFAULT_BUSINESS_SETTINGS.state,
        pincode: settings.pincode || DEFAULT_BUSINESS_SETTINGS.pincode,
      });
      const count = await seedStarterCarCatalog(profile);
      await refreshAll();
      notify('success', `Loaded ${count} Car Accessories products into ERP & Online Shop!`);
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'Could not load starter catalog.');
    } finally {
      setBusy(false);
    }
  };

  const handleStatusChange = async (order: StoreOrder, status: StoreOrder['status']) => {
    if (!profile) return;
    try {
      await updateStoreOrderStatus(order.id, { status }, profile);
      await refreshAll();
      notify('success', `Order ${order.orderNo} updated to ${status}.`);
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'Update failed.');
    }
  };

  const handlePaymentToggle = async (order: StoreOrder) => {
    if (!profile) return;
    try {
      const nextPay = order.paymentStatus === 'paid' ? 'unpaid' : 'paid';
      await updateStoreOrderStatus(order.id, { paymentStatus: nextPay }, profile);
      await refreshAll();
      notify('success', `Order ${order.orderNo} marked ${nextPay}.`);
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'Payment update failed.');
    }
  };

  const handleConvertToInvoice = async (order: StoreOrder) => {
    if (!profile) return;
    if (order.linkedInvoiceNo) {
      notify('error', `Order ${order.orderNo} already converted to ${order.linkedInvoiceNo}.`);
      return;
    }
    setBusy(true);
    try {
      const seq = settings.nextInvoiceSeq || 1;
      const prefix = settings.invoicePrefix || DEFAULT_BUSINESS_SETTINGS.invoicePrefix;
      const invoiceNo = `${prefix}${fy.replace('-', '')}/${String(seq).padStart(4, '0')}`;

      const lineItems = order.items.map((it) => {
        const rateExclGst = it.gstRate > 0 ? round2(it.price / (1 + it.gstRate / 100)) : it.price;
        return calculateLineItem(
          {
            productId: it.productId,
            name: it.name,
            hsnCode: it.hsnCode || '8512',
            qty: it.qty,
            unit: it.unit || 'Nos',
            rate: rateExclGst,
            discountPct: 0,
            gstRate: it.gstRate,
          },
          'intra',
          false
        );
      });

      const taxableTotal = round2(lineItems.reduce((s, l) => s + l.taxableValue, 0));
      const cgstTotal = round2(lineItems.reduce((s, l) => s + l.cgst, 0));
      const sgstTotal = round2(lineItems.reduce((s, l) => s + l.sgst, 0));
      const rawTotal = round2(taxableTotal + cgstTotal + sgstTotal + (order.deliveryCharge || 0));
      const grandTotal = Math.round(rawTotal);
      const roundOff = round2(grandTotal - rawTotal);
      const paid = order.paymentStatus === 'paid' ? grandTotal : 0;

      await createSalesDocumentAtomic({
        invoice: {
          docType: 'tax_invoice',
          invoiceNo,
          invoiceDate: todayISO(),
          financialYear: fy,
          customerName: order.customerName,
          vehicleNo: order.vehicleNo,
          customerPhone: order.customerPhone,
          customerEmail: order.customerEmail,
          customerAddress: order.address,
          customerState: settings.state || 'Maharashtra',
          customerStateCode: settings.stateCode || '27',
          placeOfSupply: settings.state || 'Maharashtra',
          supplyType: 'intra',
          reverseCharge: false,
          items: lineItems,
          subtotal: taxableTotal,
          totalDiscount: 0,
          taxableTotal,
          cgstTotal,
          sgstTotal,
          igstTotal: 0,
          cessTotal: 0,
          roundOff,
          grandTotal,
          paidAmount: paid,
          balanceDue: round2(grandTotal - paid),
          status: paid >= grandTotal ? 'paid' : 'issued',
          amountInWords: amountInWordsINR(grandTotal),
          notes: `Converted from Online Order ${order.orderNo}`,
          salesperson: profile.displayName,
        },
        products,
        profile,
        settings,
        allowNegativeStock: true,
      });

      await updateStoreOrderStatus(
        order.id,
        { linkedInvoiceNo: invoiceNo, status: order.status === 'pending' ? 'confirmed' : order.status },
        profile
      );
      await refreshAll();
      notify('success', `Converted ${order.orderNo} → Tax Invoice ${invoiceNo}!`);
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'Conversion failed.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-5">
      <PageHeader
        title="Online Shop & E-Commerce Orders"
        subtitle="Manage live storefront orders, sync products, convert orders to GST invoices, and preview your customer shop"
        actions={
          <>
            <button onClick={onOpenStorefront} className={btnSecondary}>
              <ExternalLink className="w-4 h-4" /> Open Online Shop
            </button>
            <button onClick={() => void handleSyncStore()} disabled={busy} className={btnSecondary}>
              <RefreshCw className={`w-4 h-4 ${busy ? 'animate-spin' : ''}`} /> Sync Storefront
            </button>
            {isOwnerOrManager && (
              <button onClick={() => void handleLoadStarter()} disabled={busy} className={btnPrimary}>
                <PackagePlus className="w-4 h-4" /> Load 10 Car Accessories
              </button>
            )}
          </>
        }
      />

      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <KpiCard label="Total Online Orders" value={String(storeOrders.length)} />
        <KpiCard label="Pending Orders" value={String(pendingCount)} tone={pendingCount > 0 ? 'warning' : 'positive'} />
        <KpiCard label="Online Order Value" value={formatINR(completedRevenue, 0)} tone="accent" />
        <KpiCard label="Live Catalog Items" value={String(products.filter((p) => p.status === 'active').length)} />
      </div>

      {storeOrders.length === 0 ? (
        <EmptyState
          icon={<ShoppingBag className="w-8 h-8" />}
          title="No online orders yet"
          description="Share your Online Shop with customers. When they place pickup/fitting or delivery orders, they will appear here ready to convert into GST invoices."
          action={
            <div className="flex flex-wrap justify-center gap-2">
              <button onClick={onOpenStorefront} className={btnPrimary}>
                <Store className="w-4 h-4" /> Preview Customer Storefront
              </button>
              {isOwnerOrManager && products.length === 0 && (
                <button onClick={() => void handleLoadStarter()} disabled={busy} className={btnSecondary}>
                  <PackagePlus className="w-4 h-4" /> Load Starter Catalog (10 items)
                </button>
              )}
            </div>
          }
        />
      ) : (
        <TableShell>
          <table className="w-full text-sm">
            <thead className="bg-slate-50 dark:bg-slate-900/60 border-b border-slate-200 dark:border-slate-800 text-xs text-slate-500">
              <tr>
                <th className="text-left px-4 py-3">Order &amp; Items</th>
                <th className="text-left px-4 py-3">Customer / Vehicle</th>
                <th className="text-left px-4 py-3">Fulfillment</th>
                <th className="text-right px-4 py-3">Total</th>
                <th className="text-left px-4 py-3">Status</th>
                <th className="text-right px-4 py-3">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {storeOrders.map((ord) => (
                <tr key={ord.id} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40">
                  <td className="px-4 py-3">
                    <div className="font-mono font-semibold text-xs text-orange-700 dark:text-orange-400">
                      {ord.orderNo}
                    </div>
                    <div className="text-xs text-slate-500 mt-0.5 line-clamp-1">
                      {ord.items.map((i) => `${i.qty}× ${i.name}`).join(', ')}
                    </div>
                    {ord.linkedInvoiceNo && (
                      <div className="text-[11px] font-mono text-emerald-700 dark:text-emerald-400">
                        Inv: {ord.linkedInvoiceNo}
                      </div>
                    )}
                  </td>
                  <td className="px-4 py-3">
                    <div className="font-medium">{ord.customerName}</div>
                    <div className="text-xs font-mono text-slate-500">
                      {ord.customerPhone}{ord.vehicleNo ? ` · ${ord.vehicleNo}` : ''}
                    </div>
                  </td>
                  <td className="px-4 py-3 text-xs">
                    <div>{ord.fulfillmentType === 'pickup_fitting' ? 'Shop Fitting' : 'Delivery'}</div>
                    <div className="text-slate-500">{ord.preferredSlot || ord.city || ''}</div>
                  </td>
                  <td className="px-4 py-3 text-right">
                    <div className="font-mono font-semibold tabular-nums">{formatINR(ord.totalAmount, 0)}</div>
                    <button
                      onClick={() => void handlePaymentToggle(ord)}
                      className={`text-[11px] font-medium hover:underline cursor-pointer ${
                        ord.paymentStatus === 'paid' ? 'text-emerald-600' : 'text-amber-600'
                      }`}
                    >
                      {ord.paymentStatus.toUpperCase()}
                    </button>
                  </td>
                  <td className="px-4 py-3">
                    <select
                      value={ord.status}
                      onChange={(e) => void handleStatusChange(ord, e.target.value as StoreOrder['status'])}
                      className="text-xs rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-2 py-1"
                    >
                      <option value="pending">Pending</option>
                      <option value="confirmed">Confirmed</option>
                      <option value="fitting">Fitting / Packing</option>
                      <option value="completed">Completed</option>
                      <option value="cancelled">Cancelled</option>
                    </select>
                    <div className="mt-0.5"><StatusText status={ord.status} /></div>
                  </td>
                  <td className="px-4 py-3">
                    <div className="flex justify-end gap-1">
                      <a
                        href={buildWhatsAppLink(
                          ord.customerPhone,
                          `Hello ${ord.customerName}, update from ${settings.companyName || DEFAULT_BUSINESS_SETTINGS.companyName} for Order ${ord.orderNo}: Status is now ${ord.status.toUpperCase()}. Total: ${formatINR(ord.totalAmount, 0)}.`
                        )}
                        target="_blank"
                        rel="noopener noreferrer"
                        title="Notify Customer on WhatsApp"
                        className="p-1.5 rounded hover:bg-emerald-50 dark:hover:bg-emerald-950/40 text-emerald-700 dark:text-emerald-400"
                      >
                        <Share2 className="w-4 h-4" />
                      </a>
                      {!ord.linkedInvoiceNo && ord.status !== 'cancelled' && (
                        <button
                          onClick={() => void handleConvertToInvoice(ord)}
                          disabled={busy}
                          title="Convert to GST Tax Invoice"
                          className="p-1.5 rounded hover:bg-blue-50 dark:hover:bg-blue-950/40 text-blue-700 dark:text-blue-400 cursor-pointer"
                        >
                          <ReceiptIndianRupee className="w-4 h-4" />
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
    </div>
  );
}

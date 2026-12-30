import { useEffect, useMemo, useState } from 'react';
import { doc, serverTimestamp, setDoc, updateDoc } from 'firebase/firestore';
import { Plus, ArrowUpDown, Download, Search, Warehouse as WarehouseIcon } from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import { useErpData } from '../contexts/ErpDataContext';
import { logAudit, recordStockMovementAtomic, syncPublicProduct } from '../lib/erpService';
import { db } from '../lib/firebase';
import { downloadCSV, formatDateIN, formatINR, generateId, round2, todayISO } from '../lib/indianFormat';
import { PRODUCT_CATEGORIES, type Product, type StockMovementType } from '../lib/types';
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

export function InventoryProductsModule({
  mode,
  openCreateSignal,
  onClearCreateSignal,
  notify,
}: {
  mode: 'inventory' | 'products';
  openCreateSignal?: boolean;
  onClearCreateSignal?: () => void;
  notify: (type: 'success' | 'error', msg: string) => void;
}) {
  const { profile, isOwnerOrManager } = useAuth();
  const { products, stockMovements, warehouses, refreshAll } = useErpData();

  const [tab, setTab] = useState<'catalog' | 'movements' | 'warehouses' | 'reorder'>(
    mode === 'inventory' ? 'movements' : 'catalog'
  );
  const [search, setSearch] = useState('');
  const [prodOpen, setProdOpen] = useState(false);
  const [editingProd, setEditingProd] = useState<Product | null>(null);
  const [moveOpen, setMoveOpen] = useState(false);
  const [selectedProd, setSelectedProd] = useState<Product | null>(null);
  const [whOpen, setWhOpen] = useState(false);

  // Product form
  const [name, setName] = useState('');
  const [sku, setSku] = useState('');
  const [barcode, setBarcode] = useState('');
  const [itemType, setItemType] = useState<'product' | 'service'>('product');
  const [category, setCategory] = useState(PRODUCT_CATEGORIES[0]);
  const [brand, setBrand] = useState('');
  const [modelNumber, setModelNumber] = useState('');
  const [hsnCode, setHsnCode] = useState('8525');
  const [gstRate, setGstRate] = useState('18');
  const [purchasePrice, setPurchasePrice] = useState('0');
  const [sellingPrice, setSellingPrice] = useState('0');
  const [mrp, setMrp] = useState('0');
  const [unit, setUnit] = useState('Nos');
  const [stockQty, setStockQty] = useState('0');
  const [minStock, setMinStock] = useState('5');
  const [warehouse, setWarehouse] = useState('Main Warehouse');
  const [warrantyMonths, setWarrantyMonths] = useState('12');
  const [serialTracking, setSerialTracking] = useState(false);

  // Movement form
  const [mvType, setMvType] = useState<StockMovementType>('stock_in');
  const [mvQty, setMvQty] = useState('1');
  const [mvWarehouse, setMvWarehouse] = useState('Main Warehouse');
  const [mvRef, setMvRef] = useState('');
  const [mvReason, setMvReason] = useState('');
  const [mvSerials, setMvSerials] = useState('');

  // Warehouse form
  const [whName, setWhName] = useState('');
  const [whCode, setWhCode] = useState('');
  const [whAddress, setWhAddress] = useState('');
  const [whManager, setWhManager] = useState('');

  useEffect(() => {
    if (openCreateSignal) {
      setEditingProd(null);
      setProdOpen(true);
      onClearCreateSignal?.();
    }
  }, [openCreateSignal, onClearCreateSignal]);

  const openEditProduct = (p: Product) => {
    setEditingProd(p);
    setName(p.name);
    setSku(p.sku);
    setBarcode(p.barcode || '');
    setItemType(p.itemType);
    setCategory(p.category || PRODUCT_CATEGORIES[0]);
    setBrand(p.brand || '');
    setModelNumber(p.modelNumber || '');
    setHsnCode(p.hsnCode || '');
    setGstRate(String(p.gstRate));
    setPurchasePrice(String(p.purchasePrice || 0));
    setSellingPrice(String(p.sellingPrice));
    setMrp(String(p.mrp || 0));
    setUnit(p.unit || 'Nos');
    setStockQty(String(p.stockQty));
    setMinStock(String(p.minStock ?? 5));
    setWarehouse(p.warehouse || 'Main Warehouse');
    setWarrantyMonths(String(p.warrantyMonths ?? 12));
    setSerialTracking(Boolean(p.serialTracking));
    setProdOpen(true);
  };

  const resetProdForm = () => {
    setEditingProd(null);
    setName('');
    setSku(`SCA-${String(products.length + 1).padStart(3, '0')}`);
    setBarcode('');
    setItemType('product');
    setCategory(PRODUCT_CATEGORIES[0]);
    setBrand('');
    setModelNumber('');
    setHsnCode('8512');
    setGstRate('18');
    setPurchasePrice('0');
    setSellingPrice('0');
    setMrp('0');
    setUnit('Nos');
    setStockQty('0');
    setMinStock('5');
    setWarehouse(warehouses[0]?.name || 'Main Shop & Store');
    setWarrantyMonths('12');
    setSerialTracking(false);
  };

  const handleSaveProduct = async () => {
    if (!profile) return;
    if (!name.trim() || !sku.trim()) {
      notify('error', 'Product name and SKU are required.');
      return;
    }
    try {
      const payload = {
        name: name.trim(),
        sku: sku.trim(),
        barcode: barcode.trim(),
        itemType,
        category,
        brand: brand.trim(),
        modelNumber: modelNumber.trim(),
        hsnCode: hsnCode.trim(),
        gstRate: Number(gstRate) || 0,
        purchasePrice: Number(purchasePrice) || 0,
        sellingPrice: Number(sellingPrice) || 0,
        mrp: Number(mrp) || 0,
        unit: unit.trim() || 'Nos',
        stockQty: itemType === 'service' ? 0 : Number(stockQty) || 0,
        minStock: Number(minStock) || 0,
        warehouse,
        warrantyMonths: Number(warrantyMonths) || 0,
        serialTracking,
        status: 'active' as const,
      };
      if (editingProd) {
        await updateDoc(doc(db, 'products', editingProd.id), {
          ...payload,
          updatedAt: serverTimestamp(),
        });
        await syncPublicProduct({ id: editingProd.id, ...payload });
        await logAudit('UPDATE_PRODUCT', 'product', editingProd.id, `Updated product ${payload.name}`, profile);
        notify('success', `Updated ${payload.name}.`);
      } else {
        const id = generateId('prd');
        await setDoc(doc(db, 'products', id), {
          ...payload,
          createdBy: profile.uid,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
        await syncPublicProduct({ id, ...payload });
        await logAudit('CREATE_PRODUCT', 'product', id, `Created ${itemType} ${payload.name} (SKU ${payload.sku})`, profile);
        notify('success', `Added ${payload.name} (live on Online Shop).`);
      }
      await refreshAll();
      setProdOpen(false);
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'Save failed.');
    }
  };

  const handleStockMove = async () => {
    if (!selectedProd || !profile) return;
    const qty = Number(mvQty);
    if (!qty || qty === 0) {
      notify('error', 'Enter a non-zero quantity.');
      return;
    }
    try {
      await recordStockMovementAtomic({
        product: selectedProd,
        movementType: mvType,
        qty,
        warehouse: mvWarehouse,
        referenceNo: mvRef.trim(),
        reason: mvReason.trim() || `Manual ${mvType}`,
        serialNumbers: mvSerials.split(',').map((s) => s.trim()).filter(Boolean),
        allowNegative: false,
        profile,
      });
      await refreshAll();
      setMoveOpen(false);
      setMvQty('1');
      setMvRef('');
      setMvReason('');
      setMvSerials('');
      notify('success', `Stock updated for ${selectedProd.name}.`);
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'Stock operation failed.');
    }
  };

  const handleSaveWarehouse = async () => {
    if (!profile || !whName.trim() || !whCode.trim()) {
      notify('error', 'Warehouse name and code are required.');
      return;
    }
    try {
      const id = generateId('wh');
      await setDoc(doc(db, 'warehouses', id), {
        name: whName.trim(),
        code: whCode.trim().toUpperCase(),
        address: whAddress.trim(),
        managerName: whManager.trim(),
        status: 'active',
        createdBy: profile.uid,
        createdAt: serverTimestamp(),
      });
      await refreshAll();
      setWhOpen(false);
      setWhName('');
      setWhCode('');
      setWhAddress('');
      setWhManager('');
      notify('success', 'Warehouse created.');
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'Failed to create warehouse.');
    }
  };

  const filteredProducts = useMemo(() => {
    const q = search.trim().toLowerCase();
    return products.filter(
      (p) =>
        !q ||
        p.name.toLowerCase().includes(q) ||
        p.sku.toLowerCase().includes(q) ||
        (p.barcode || '').toLowerCase().includes(q) ||
        (p.category || '').toLowerCase().includes(q)
    );
  }, [products, search]);

  const reorderItems = useMemo(
    () => products.filter((p) => p.itemType === 'product' && p.stockQty <= (p.minStock ?? 5)),
    [products]
  );

  const inventoryValue = useMemo(
    () => round2(products.filter((p) => p.itemType === 'product').reduce((s, p) => s + Math.max(0, p.stockQty) * (p.purchasePrice || p.sellingPrice), 0)),
    [products]
  );

  return (
    <div className="space-y-5">
      <PageHeader
        title={mode === 'inventory' ? 'Inventory & Warehouses' : 'Products & Services Catalog'}
        subtitle="Track seat covers, floor mats, LED lights, audio systems, speakers, dashcams, car care products, and fitting services"
        actions={
          <>
            <button
              onClick={() =>
                downloadCSV(
                  `Shree_Car_Accessories_Stock_${todayISO()}`,
                  ['SKU', 'Name', 'Type', 'Category', 'HSN', 'GST%', 'Stock Qty', 'Min Stock', 'Purchase Price', 'Selling Price', 'Valuation'],
                  products.map((p) => [
                    p.sku, p.name, p.itemType, p.category || '', p.hsnCode || '', p.gstRate, p.stockQty, p.minStock ?? 0, p.purchasePrice ?? 0, p.sellingPrice, round2(p.stockQty * (p.purchasePrice || p.sellingPrice)),
                  ])
                )
              }
              className={btnSecondary}
            >
              <Download className="w-4 h-4" /> Export CSV
            </button>
            {isOwnerOrManager && (
              <button onClick={() => setWhOpen(true)} className={btnSecondary}>
                <WarehouseIcon className="w-4 h-4" /> Add Warehouse
              </button>
            )}
            <button
              onClick={() => {
                resetProdForm();
                setProdOpen(true);
              }}
              className={btnPrimary}
            >
              <Plus className="w-4 h-4" /> Add Product / Service
            </button>
          </>
        }
      />

      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <KpiCard label="Total SKUs & Services" value={String(products.length)} />
        <KpiCard label="Stock Valuation" value={formatINR(inventoryValue, 0)} tone="accent" />
        <KpiCard label="Low / Reorder Items" value={String(reorderItems.length)} tone={reorderItems.length > 0 ? 'warning' : 'positive'} />
        <KpiCard label="Active Warehouses" value={String(warehouses.length)} />
      </div>

      {/* Tabs + Search */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="flex items-center gap-1 p-1 bg-slate-100 dark:bg-slate-900 rounded-lg w-fit">
          {(
            [
              ['catalog', 'Catalog & Stock'],
              ['movements', 'Movement History'],
              ['reorder', `Reorder (${reorderItems.length})`],
              ['warehouses', 'Warehouses'],
            ] as const
          ).map(([k, label]) => (
            <button
              key={k}
              onClick={() => setTab(k)}
              className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors cursor-pointer whitespace-nowrap ${
                tab === k
                  ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 shadow-sm'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100'
              }`}
            >
              {label}
            </button>
          ))}
        </div>

        <div className="relative w-full sm:max-w-xs">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search SKU, barcode, name..." className={`${inputCls} pl-9`} />
        </div>
      </div>

      {tab === 'catalog' && (
        filteredProducts.length === 0 ? (
          <EmptyState
            title="No products or services yet"
            description="Add car seat covers, 7D floor mats, LED headlights, Android stereos, dashcams, polish kits, or fitting services."
            action={<button onClick={() => { resetProdForm(); setProdOpen(true); }} className={btnPrimary}><Plus className="w-4 h-4" /> Add First Item</button>}
          />
        ) : (
          <TableShell>
            <table className="w-full text-sm">
              <thead className="bg-slate-50 dark:bg-slate-900/60 border-b border-slate-200 dark:border-slate-800 text-xs text-slate-500">
                <tr>
                  <th className="text-left font-medium px-4 py-3">Item &amp; SKU</th>
                  <th className="text-left font-medium px-4 py-3">Category</th>
                  <th className="text-left font-medium px-4 py-3">HSN / GST</th>
                  <th className="text-right font-medium px-4 py-3">Cost</th>
                  <th className="text-right font-medium px-4 py-3">Selling</th>
                  <th className="text-right font-medium px-4 py-3">Margin%</th>
                  <th className="text-right font-medium px-4 py-3">Stock</th>
                  <th className="text-right font-medium px-4 py-3">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {filteredProducts.map((p) => {
                  const cost = p.purchasePrice || 0;
                  const margin = cost > 0 ? round2(((p.sellingPrice - cost) / p.sellingPrice) * 100) : 0;
                  const isLow = p.itemType === 'product' && p.stockQty <= (p.minStock ?? 0);
                  return (
                    <tr key={p.id} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40">
                      <td className="px-4 py-3">
                        <div className="font-medium text-slate-900 dark:text-slate-100">{p.name}</div>
                        <div className="text-xs text-slate-500 font-mono">
                          {p.sku} · {p.itemType}
                        </div>
                      </td>
                      <td className="px-4 py-3 text-slate-600 dark:text-slate-300">{p.category || '—'}</td>
                      <td className="px-4 py-3 font-mono text-xs">{p.hsnCode || '—'} · {p.gstRate}%</td>
                      <td className="px-4 py-3 text-right font-mono tabular-nums">{formatINR(cost, 0)}</td>
                      <td className="px-4 py-3 text-right font-mono font-medium tabular-nums">{formatINR(p.sellingPrice, 0)}</td>
                      <td className="px-4 py-3 text-right font-mono tabular-nums text-emerald-700 dark:text-emerald-400">
                        {cost > 0 ? `${margin}%` : '—'}
                      </td>
                      <td className={`px-4 py-3 text-right font-mono font-semibold tabular-nums ${isLow ? 'text-red-600 dark:text-red-400' : ''}`}>
                        {p.itemType === 'service' ? 'Service' : `${p.stockQty} ${p.unit || 'Nos'}`}
                      </td>
                      <td className="px-4 py-3 text-right">
                        <div className="flex justify-end gap-1.5">
                          {p.itemType === 'product' && (
                            <button
                              onClick={() => {
                                setSelectedProd(p);
                                setMvWarehouse(p.warehouse || warehouses[0]?.name || 'Main Warehouse');
                                setMoveOpen(true);
                              }}
                              title="Stock In / Out / Adjust"
                              className="p-1.5 rounded hover:bg-blue-50 dark:hover:bg-blue-950/50 text-blue-700 dark:text-blue-400 cursor-pointer"
                            >
                              <ArrowUpDown className="w-4 h-4" />
                            </button>
                          )}
                          {isOwnerOrManager && (
                            <button onClick={() => openEditProduct(p)} className="text-xs font-medium text-slate-700 dark:text-slate-300 hover:underline px-2 cursor-pointer">
                              Edit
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
        )
      )}

      {tab === 'movements' && (
        stockMovements.length === 0 ? (
          <EmptyState title="No stock movements logged" description="Purchases, sales, returns, and manual stock adjustments generate permanent ledger entries here." />
        ) : (
          <TableShell>
            <table className="w-full text-sm">
              <thead className="bg-slate-50 dark:bg-slate-900/60 border-b border-slate-200 dark:border-slate-800 text-xs text-slate-500">
                <tr>
                  <th className="text-left font-medium px-4 py-3">Product</th>
                  <th className="text-left font-medium px-4 py-3">Type</th>
                  <th className="text-right font-medium px-4 py-3">Prev</th>
                  <th className="text-right font-medium px-4 py-3">Change</th>
                  <th className="text-right font-medium px-4 py-3">New</th>
                  <th className="text-left font-medium px-4 py-3">Warehouse</th>
                  <th className="text-left font-medium px-4 py-3">Reference / Reason</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {stockMovements.map((m) => (
                  <tr key={m.id}>
                    <td className="px-4 py-3 font-medium">{m.productName}</td>
                    <td className="px-4 py-3 capitalize text-xs">{m.movementType.replace(/_/g, ' ')}</td>
                    <td className="px-4 py-3 text-right font-mono">{m.previousQty}</td>
                    <td className={`px-4 py-3 text-right font-mono font-semibold ${m.qtyChange >= 0 ? 'text-emerald-700 dark:text-emerald-400' : 'text-red-600 dark:text-red-400'}`}>
                      {m.qtyChange >= 0 ? '+' : ''}{m.qtyChange}
                    </td>
                    <td className="px-4 py-3 text-right font-mono">{m.newQty}</td>
                    <td className="px-4 py-3 text-xs text-slate-500">{m.warehouse || '—'}</td>
                    <td className="px-4 py-3 text-xs text-slate-600 dark:text-slate-400">
                      {m.referenceNo ? `${m.referenceNo} · ` : ''}{m.reason || formatDateIN(undefined)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </TableShell>
        )
      )}

      {tab === 'reorder' && (
        reorderItems.length === 0 ? (
          <EmptyState title="All stock levels healthy" description="No products are currently at or below their minimum reorder threshold." />
        ) : (
          <TableShell>
            <table className="w-full text-sm">
              <thead className="bg-slate-50 dark:bg-slate-900/60 border-b border-slate-200 dark:border-slate-800 text-xs text-slate-500">
                <tr>
                  <th className="text-left font-medium px-4 py-3">Product</th>
                  <th className="text-right font-medium px-4 py-3">Current Stock</th>
                  <th className="text-right font-medium px-4 py-3">Min Stock</th>
                  <th className="text-right font-medium px-4 py-3">Suggested Reorder</th>
                  <th className="text-right font-medium px-4 py-3">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {reorderItems.map((p) => {
                  const suggest = Math.max(10, (p.minStock || 5) * 2 - p.stockQty);
                  return (
                    <tr key={p.id}>
                      <td className="px-4 py-3 font-medium">{p.name}</td>
                      <td className="px-4 py-3 text-right font-mono text-red-600 dark:text-red-400 font-semibold">{p.stockQty}</td>
                      <td className="px-4 py-3 text-right font-mono">{p.minStock ?? 0}</td>
                      <td className="px-4 py-3 text-right font-mono">{suggest} {p.unit || 'Nos'}</td>
                      <td className="px-4 py-3 text-right">
                        <button
                          onClick={() => { setSelectedProd(p); setMvType('stock_in'); setMvQty(String(suggest)); setMoveOpen(true); }}
                          className="text-xs font-medium text-blue-700 dark:text-blue-400 hover:underline cursor-pointer"
                        >
                          Stock In
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </TableShell>
        )
      )}

      {tab === 'warehouses' && (
        warehouses.length === 0 ? (
          <EmptyState title="No warehouses configured" description="Initialize the workspace or add your first warehouse location." />
        ) : (
          <TableShell>
            <table className="w-full text-sm">
              <thead className="bg-slate-50 dark:bg-slate-900/60 border-b border-slate-200 dark:border-slate-800 text-xs text-slate-500">
                <tr>
                  <th className="text-left font-medium px-4 py-3">Warehouse Name</th>
                  <th className="text-left font-medium px-4 py-3">Code</th>
                  <th className="text-left font-medium px-4 py-3">Address</th>
                  <th className="text-left font-medium px-4 py-3">Manager</th>
                  <th className="text-left font-medium px-4 py-3">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {warehouses.map((w) => (
                  <tr key={w.id}>
                    <td className="px-4 py-3 font-medium">{w.name}</td>
                    <td className="px-4 py-3 font-mono text-xs">{w.code}</td>
                    <td className="px-4 py-3 text-slate-600 dark:text-slate-300">{w.address || '—'}</td>
                    <td className="px-4 py-3">{w.managerName || '—'}</td>
                    <td className="px-4 py-3"><StatusText status={w.status} /></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </TableShell>
        )
      )}

      {/* Product Modal */}
      <Modal open={prodOpen} title={editingProd ? 'Edit Product / Service' : 'Add Product / Service'} onClose={() => setProdOpen(false)} size="lg">
        <div className="space-y-4">
          <div className="grid sm:grid-cols-3 gap-4">
            <Field label="Name" required>
              <input value={name} onChange={(e) => setName(e.target.value)} placeholder="e.g., Leatherette Seat Cover Set" className={inputCls} />
            </Field>
            <Field label="SKU" required>
              <input value={sku} onChange={(e) => setSku(e.target.value)} className={`${inputCls} font-mono`} />
            </Field>
            <Field label="Type">
              <select value={itemType} onChange={(e) => setItemType(e.target.value as 'product' | 'service')} className={inputCls}>
                <option value="product">Physical Product</option>
                <option value="service">Fitting / Detailing Service</option>
              </select>
            </Field>
          </div>

          <div className="grid sm:grid-cols-3 gap-4">
            <Field label="Category">
              <select value={category} onChange={(e) => setCategory(e.target.value)} className={inputCls}>
                {PRODUCT_CATEGORIES.map((c) => <option key={c} value={c}>{c}</option>)}
              </select>
            </Field>
            <Field label="Brand">
              <input value={brand} onChange={(e) => setBrand(e.target.value)} placeholder="Pioneer, JBL, Blaupunkt, 70mai, Autoform..." className={inputCls} />
            </Field>
            <Field label="Model / Barcode">
              <input value={barcode} onChange={(e) => setBarcode(e.target.value)} placeholder="Optional barcode" className={`${inputCls} font-mono`} />
            </Field>
          </div>

          <div className="grid sm:grid-cols-4 gap-4">
            <Field label="HSN / SAC Code">
              <input value={hsnCode} onChange={(e) => setHsnCode(e.target.value)} className={`${inputCls} font-mono`} />
            </Field>
            <Field label="GST Rate %">
              <select value={gstRate} onChange={(e) => setGstRate(e.target.value)} className={inputCls}>
                {[0, 5, 12, 18, 28].map((r) => <option key={r} value={r}>{r}%</option>)}
              </select>
            </Field>
            <Field label="Purchase Price (₹)">
              <input type="number" value={purchasePrice} onChange={(e) => setPurchasePrice(e.target.value)} className={`${inputCls} font-mono`} />
            </Field>
            <Field label="Selling Price (₹)" required>
              <input type="number" value={sellingPrice} onChange={(e) => setSellingPrice(e.target.value)} className={`${inputCls} font-mono`} />
            </Field>
          </div>

          {itemType === 'product' && (
            <div className="grid sm:grid-cols-4 gap-4">
              <Field label="Opening / Current Stock">
                <input type="number" value={stockQty} onChange={(e) => setStockQty(e.target.value)} className={`${inputCls} font-mono`} />
              </Field>
              <Field label="Minimum Stock Alert">
                <input type="number" value={minStock} onChange={(e) => setMinStock(e.target.value)} className={`${inputCls} font-mono`} />
              </Field>
              <Field label="Unit">
                <select value={unit} onChange={(e) => setUnit(e.target.value)} className={inputCls}>
                  {['Nos', 'Pcs', 'Set', 'Mtr', 'Box', 'Roll', 'Kg', 'Service'].map((u) => <option key={u} value={u}>{u}</option>)}
                </select>
              </Field>
              <Field label="Warranty (Months)">
                <input type="number" value={warrantyMonths} onChange={(e) => setWarrantyMonths(e.target.value)} className={`${inputCls} font-mono`} />
              </Field>
            </div>
          )}

          <label className="flex items-center gap-2 text-xs text-slate-600 dark:text-slate-400 cursor-pointer">
            <input type="checkbox" checked={serialTracking} onChange={(e) => setSerialTracking(e.target.checked)} />
            Enable serial number tracking for this item
          </label>

          <div className="flex justify-end gap-2 pt-2 border-t border-slate-200 dark:border-slate-800">
            <button onClick={() => setProdOpen(false)} className={btnSecondary}>Cancel</button>
            <button onClick={() => void handleSaveProduct()} className={btnPrimary}>Save Item</button>
          </div>
        </div>
      </Modal>

      {/* Stock Movement Modal */}
      <Modal
        open={moveOpen}
        title={`Stock Operation · ${selectedProd?.name || ''}`}
        subtitle={`Current quantity: ${selectedProd?.stockQty ?? 0} ${selectedProd?.unit || 'Nos'}`}
        onClose={() => setMoveOpen(false)}
        size="sm"
      >
        <div className="space-y-4">
          <Field label="Movement Type">
            <select value={mvType} onChange={(e) => setMvType(e.target.value as StockMovementType)} className={inputCls}>
              <option value="stock_in">Stock In</option>
              <option value="stock_out">Stock Out</option>
              <option value="adjustment">Adjustment (+/-)</option>
              <option value="damaged">Damaged Stock</option>
              <option value="transfer">Warehouse Transfer</option>
              <option value="sales_return">Sales Return</option>
              <option value="purchase_return">Purchase Return</option>
            </select>
          </Field>
          <Field label="Quantity" required>
            <input type="number" value={mvQty} onChange={(e) => setMvQty(e.target.value)} className={`${inputCls} font-mono`} />
          </Field>
          <Field label="Warehouse">
            <input value={mvWarehouse} onChange={(e) => setMvWarehouse(e.target.value)} className={inputCls} />
          </Field>
          <Field label="Reference No">
            <input value={mvRef} onChange={(e) => setMvRef(e.target.value)} placeholder="Optional challan/ref" className={inputCls} />
          </Field>
          <Field label="Serial Numbers (comma separated)">
            <input value={mvSerials} onChange={(e) => setMvSerials(e.target.value)} placeholder="SN001, SN002" className={inputCls} />
          </Field>
          <Field label="Reason" required>
            <input value={mvReason} onChange={(e) => setMvReason(e.target.value)} placeholder="Physical audit / damaged transit..." className={inputCls} />
          </Field>
          <div className="flex justify-end gap-2">
            <button onClick={() => setMoveOpen(false)} className={btnSecondary}>Cancel</button>
            <button onClick={() => void handleStockMove()} className={btnPrimary}>Commit Movement</button>
          </div>
        </div>
      </Modal>

      {/* Warehouse Modal */}
      <Modal open={whOpen} title="Add Warehouse" onClose={() => setWhOpen(false)} size="sm">
        <div className="space-y-4">
          <Field label="Warehouse Name" required><input value={whName} onChange={(e) => setWhName(e.target.value)} className={inputCls} /></Field>
          <Field label="Code" required><input value={whCode} onChange={(e) => setWhCode(e.target.value)} placeholder="WH-02" className={`${inputCls} font-mono`} /></Field>
          <Field label="Address"><input value={whAddress} onChange={(e) => setWhAddress(e.target.value)} className={inputCls} /></Field>
          <Field label="Manager Name"><input value={whManager} onChange={(e) => setWhManager(e.target.value)} className={inputCls} /></Field>
          <div className="flex justify-end gap-2">
            <button onClick={() => setWhOpen(false)} className={btnSecondary}>Cancel</button>
            <button onClick={() => void handleSaveWarehouse()} className={btnPrimary}>Save Warehouse</button>
          </div>
        </div>
      </Modal>
    </div>
  );
}

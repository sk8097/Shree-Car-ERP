import { useEffect, useMemo, useState } from 'react';
import { collection, doc, getDoc, getDocs, limit, query } from 'firebase/firestore';
import {
  ShoppingBag,
  Search,
  ShoppingCart,
  Plus,
  Minus,
  Trash2,
  X,
  CheckCircle2,
  MapPin,
  Phone,
  ShieldCheck,
  Sparkles,
  Wrench,
  Lightbulb,
  Volume2,
  Camera,
  Car,
  Layers,
  Package,
  ArrowLeft,
  Share2,
  Truck,
  Store,
  Clock,
  SlidersHorizontal,
} from 'lucide-react';
import { db } from '../lib/firebase';
import { placePublicStoreOrder } from '../lib/erpService';
import { buildWhatsAppLink, formatDateIN, formatINR, round2 } from '../lib/indianFormat';
import {
  DEFAULT_BUSINESS_SETTINGS,
  PRODUCT_CATEGORIES,
  type PublicProduct,
  type PublicStoreConfig,
  type StoreOrder,
} from '../lib/types';
import { BrandEmblem } from './BrandMark';
import { inputCls, Modal, StatusText } from './ui/Primitives';

interface CartItem {
  product: PublicProduct;
  qty: number;
}

const CART_STORAGE_KEY = 'sca_store_cart_v1';

function categoryIcon(cat?: string) {
  const c = (cat || '').toLowerCase();
  if (c.includes('seat') || c.includes('interior')) return Car;
  if (c.includes('floor') || c.includes('mat') || c.includes('tint')) return Layers;
  if (c.includes('led') || c.includes('light')) return Lightbulb;
  if (c.includes('audio') || c.includes('speaker')) return Volume2;
  if (c.includes('dashcam') || c.includes('camera')) return Camera;
  if (c.includes('polish') || c.includes('care')) return Sparkles;
  if (c.includes('service') || c.includes('install') || c.includes('exterior')) return Wrench;
  return Package;
}

function categoryAccent(cat?: string): string {
  const c = (cat || '').toLowerCase();
  if (c.includes('led') || c.includes('light')) return 'from-amber-500/15 to-orange-500/10 text-orange-700 dark:text-orange-400';
  if (c.includes('audio') || c.includes('speaker')) return 'from-slate-800/10 to-blue-600/10 text-slate-800 dark:text-blue-300';
  if (c.includes('dashcam') || c.includes('camera')) return 'from-sky-500/15 to-slate-500/10 text-sky-800 dark:text-sky-300';
  if (c.includes('polish') || c.includes('care')) return 'from-emerald-500/15 to-teal-500/10 text-emerald-800 dark:text-emerald-300';
  return 'from-orange-500/15 to-slate-900/5 text-orange-700 dark:text-orange-400';
}

export function OnlineStorefront({
  onSwitchToErp,
  isErpSignedIn,
}: {
  onSwitchToErp: () => void;
  isErpSignedIn: boolean;
}) {
  const [storeConfig, setStoreConfig] = useState<PublicStoreConfig>({
    companyName: DEFAULT_BUSINESS_SETTINGS.companyName,
    tagline: DEFAULT_BUSINESS_SETTINGS.tagline,
    specialty: DEFAULT_BUSINESS_SETTINGS.specialty,
    contactPerson: DEFAULT_BUSINESS_SETTINGS.contactPerson,
    phone: DEFAULT_BUSINESS_SETTINGS.phone,
    address: DEFAULT_BUSINESS_SETTINGS.address,
    city: DEFAULT_BUSINESS_SETTINGS.city,
    state: DEFAULT_BUSINESS_SETTINGS.state,
    pincode: DEFAULT_BUSINESS_SETTINGS.pincode,
    storeEnabled: true,
    deliveryCharge: 199,
    freeDeliveryAbove: 2999,
    whatsappEnabled: true,
  });
  const [catalog, setCatalog] = useState<PublicProduct[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [category, setCategory] = useState<string>('All');
  const [sortBy, setSortBy] = useState<'featured' | 'price_asc' | 'price_desc'>('featured');
  const [inStockOnly, setInStockOnly] = useState(false);

  // Cart & Modals
  const [cart, setCart] = useState<CartItem[]>(() => {
    try {
      const raw = localStorage.getItem(CART_STORAGE_KEY);
      return raw ? (JSON.parse(raw) as CartItem[]) : [];
    } catch {
      return [];
    }
  });
  const [cartOpen, setCartOpen] = useState(false);
  const [selectedProd, setSelectedProd] = useState<PublicProduct | null>(null);
  const [checkoutOpen, setCheckoutOpen] = useState(false);
  const [placing, setPlacing] = useState(false);
  const [orderSuccess, setOrderSuccess] = useState<{ orderNo: string; total: number; name: string; phone: string; vehicleNo: string } | null>(null);

  // Tracking modal
  const [trackOpen, setTrackOpen] = useState(false);
  const [trackId, setTrackId] = useState('');
  const [trackResult, setTrackResult] = useState<StoreOrder | null>(null);
  const [trackError, setTrackError] = useState('');
  const [tracking, setTracking] = useState(false);

  // Checkout fields
  const [custName, setCustName] = useState('');
  const [custPhone, setCustPhone] = useState('');
  const [custEmail, setCustEmail] = useState('');
  const [vehicleNo, setVehicleNo] = useState('');
  const [fulfillment, setFulfillment] = useState<'pickup_fitting' | 'home_delivery'>('pickup_fitting');
  const [preferredSlot, setPreferredSlot] = useState('Morning (10 AM - 1 PM)');
  const [address, setAddress] = useState('');
  const [city, setCity] = useState('Navi Mumbai');
  const [pincode, setPincode] = useState('');
  const [payMethod, setPayMethod] = useState<'cod_or_shop' | 'upi_on_delivery' | 'whatsapp_confirm'>('cod_or_shop');
  const [notes, setNotes] = useState('');
  const [checkoutErr, setCheckoutErr] = useState('');

  useEffect(() => {
    try {
      localStorage.setItem(CART_STORAGE_KEY, JSON.stringify(cart));
    } catch {
      // ignore storage quota errors
    }
  }, [cart]);

  useEffect(() => {
    const loadStore = async () => {
      setLoading(true);
      try {
        const [cfgSnap, catSnap] = await Promise.allSettled([
          getDoc(doc(db, 'public_store', 'config')),
          getDocs(query(collection(db, 'public_catalog'), limit(200))),
        ]);
        if (cfgSnap.status === 'fulfilled' && cfgSnap.value.exists()) {
          setStoreConfig((prev) => ({ ...prev, ...(cfgSnap.value.data() as Partial<PublicStoreConfig>) }));
        }
        if (catSnap.status === 'fulfilled') {
          const items = catSnap.value.docs
            .map((d) => ({ id: d.id, ...(d.data() as Omit<PublicProduct, 'id'>) }))
            .filter((p) => p.status === 'active');
          setCatalog(items);
        }
      } finally {
        setLoading(false);
      }
    };
    void loadStore();
  }, []);

  useEffect(() => {
    document.title = `${storeConfig.companyName || DEFAULT_BUSINESS_SETTINGS.companyName} — Online Shop`;
  }, [storeConfig.companyName]);

  const categories = useMemo(() => {
    const dynamic = Array.from(new Set(catalog.map((p) => p.category || '').filter(Boolean)));
    const ordered = PRODUCT_CATEGORIES.filter((c) => dynamic.includes(c));
    const extras = dynamic.filter((c) => !ordered.includes(c));
    return ['All', ...ordered, ...extras];
  }, [catalog]);

  const filteredProducts = useMemo(() => {
    return catalog
      .filter((p) => {
        if (category !== 'All' && p.category !== category) return false;
        if (inStockOnly && !p.inStock) return false;
        if (search.trim()) {
          const q = search.toLowerCase();
          return (
            p.name.toLowerCase().includes(q) ||
            (p.brand || '').toLowerCase().includes(q) ||
            (p.category || '').toLowerCase().includes(q) ||
            p.sku.toLowerCase().includes(q)
          );
        }
        return true;
      })
      .sort((a, b) => {
        if (sortBy === 'price_asc') return a.sellingPrice - b.sellingPrice;
        if (sortBy === 'price_desc') return b.sellingPrice - a.sellingPrice;
        return a.name.localeCompare(b.name);
      });
  }, [catalog, category, inStockOnly, search, sortBy]);

  const addToCart = (prod: PublicProduct, qty = 1) => {
    setCart((prev) => {
      const idx = prev.findIndex((i) => i.product.id === prod.id);
      if (idx >= 0) {
        return prev.map((item, i) => (i === idx ? { ...item, qty: Math.min(20, item.qty + qty) } : item));
      }
      return [...prev, { product: prod, qty }];
    });
    setCartOpen(true);
  };

  const updateCartQty = (prodId: string, delta: number) => {
    setCart((prev) =>
      prev
        .map((i) => (i.product.id === prodId ? { ...i, qty: i.qty + delta } : i))
        .filter((i) => i.qty > 0)
    );
  };

  const removeFromCart = (prodId: string) => {
    setCart((prev) => prev.filter((i) => i.product.id !== prodId));
  };

  const cartCount = useMemo(() => cart.reduce((s, i) => s + i.qty, 0), [cart]);
  const subtotal = useMemo(() => round2(cart.reduce((s, i) => s + i.product.sellingPrice * i.qty, 0)), [cart]);
  const deliveryFee = useMemo(() => {
    if (fulfillment === 'pickup_fitting' || subtotal === 0) return 0;
    const freeAbove = storeConfig.freeDeliveryAbove ?? 2999;
    return subtotal >= freeAbove ? 0 : storeConfig.deliveryCharge ?? 199;
  }, [fulfillment, subtotal, storeConfig.deliveryCharge, storeConfig.freeDeliveryAbove]);
  const grandTotal = round2(subtotal + deliveryFee);
  const gstIncluded = useMemo(
    () =>
      round2(
        cart.reduce((s, i) => {
          const lineTotal = i.product.sellingPrice * i.qty;
          const rate = i.product.gstRate || 0;
          return s + (rate > 0 ? lineTotal - lineTotal / (1 + rate / 100) : 0);
        }, 0)
      ),
    [cart]
  );

  const handlePlaceOrder = async () => {
    setCheckoutErr('');
    if (!custName.trim()) {
      setCheckoutErr('Please enter your name.');
      return;
    }
    if (custPhone.trim().replace(/\D/g, '').length < 10) {
      setCheckoutErr('Please enter a valid 10-digit mobile number.');
      return;
    }
    if (fulfillment === 'home_delivery' && !address.trim()) {
      setCheckoutErr('Please enter your delivery address.');
      return;
    }
    if (cart.length === 0) {
      setCheckoutErr('Your cart is empty.');
      return;
    }

    setPlacing(true);
    try {
      const orderNo = await placePublicStoreOrder({
        customerName: custName.trim(),
        customerPhone: custPhone.trim(),
        customerEmail: custEmail.trim() || undefined,
        vehicleNo: vehicleNo.trim().toUpperCase() || undefined,
        address: fulfillment === 'home_delivery' ? address.trim() : storeConfig.address,
        city: fulfillment === 'home_delivery' ? city.trim() : storeConfig.city,
        pincode: fulfillment === 'home_delivery' ? pincode.trim() : storeConfig.pincode,
        fulfillmentType: fulfillment,
        preferredSlot: fulfillment === 'pickup_fitting' ? preferredSlot : undefined,
        paymentMethod: payMethod,
        items: cart.map((i) => ({
          productId: i.product.id,
          name: i.product.name,
          sku: i.product.sku,
          hsnCode: i.product.hsnCode || '',
          qty: i.qty,
          unit: i.product.unit || 'Nos',
          price: i.product.sellingPrice,
          gstRate: i.product.gstRate,
          lineTotal: round2(i.product.sellingPrice * i.qty),
        })),
        subtotal,
        deliveryCharge: deliveryFee,
        gstIncluded,
        totalAmount: grandTotal,
        notes: notes.trim() || undefined,
      });

      setOrderSuccess({
        orderNo,
        total: grandTotal,
        name: custName.trim(),
        phone: custPhone.trim(),
        vehicleNo: vehicleNo.trim().toUpperCase(),
      });
      setCart([]);
      setCheckoutOpen(false);
      setCartOpen(false);
    } catch (err) {
      setCheckoutErr(err instanceof Error ? err.message : 'Unable to place order right now. Please try WhatsApp order.');
    } finally {
      setPlacing(false);
    }
  };

  const handleTrackOrder = async () => {
    setTrackError('');
    setTrackResult(null);
    const id = trackId.trim().toUpperCase();
    if (!id) {
      setTrackError('Enter your Order Number (e.g. ORD-20261230-1234).');
      return;
    }
    setTracking(true);
    try {
      const snap = await getDoc(doc(db, 'store_orders', id));
      if (!snap.exists()) {
        setTrackError('No order found with this Order Number. Double-check and try again.');
      } else {
        setTrackResult({ id: snap.id, ...(snap.data() as Omit<StoreOrder, 'id'>) });
      }
    } catch {
      setTrackError('Unable to fetch order status right now.');
    } finally {
      setTracking(false);
    }
  };

  const shopPhone = storeConfig.phone || DEFAULT_BUSINESS_SETTINGS.phone;
  const shopName = storeConfig.companyName || DEFAULT_BUSINESS_SETTINGS.companyName;

  return (
    <div className="min-h-screen bg-[#F8FAFC] dark:bg-[#0B1120] text-slate-900 dark:text-slate-100 flex flex-col">
      {/* Top Info Strip */}
      <div className="bg-slate-950 text-slate-200 text-[11px] px-4 py-1.5 border-b border-slate-800">
        <div className="max-w-7xl mx-auto flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-3 min-w-0">
            <span className="inline-flex items-center gap-1 truncate">
              <MapPin className="w-3 h-3 text-orange-400 shrink-0" />
              {storeConfig.city || 'Navi Mumbai'} ({storeConfig.pincode || '400703'})
            </span>
            <span className="hidden sm:inline text-slate-600">|</span>
            <span className="hidden sm:inline">Free fitting booking at Vashi workshop</span>
          </div>
          <a
            href={`tel:${shopPhone}`}
            className="inline-flex items-center gap-1 font-mono text-orange-300 hover:text-orange-200 shrink-0"
          >
            <Phone className="w-3 h-3" />
            {storeConfig.contactPerson || 'Vikas'}: {shopPhone}
          </a>
        </div>
      </div>

      {/* Storefront Sticky Navbar */}
      <header className="sticky top-0 z-30 bg-white/95 dark:bg-[#0F172A]/95 backdrop-blur border-b border-slate-200 dark:border-slate-800">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 min-w-0">
            <BrandEmblem companyName={shopName} size="sm" />
            <div className="min-w-0 leading-tight">
              <div className="font-display font-bold text-sm sm:text-base text-slate-900 dark:text-slate-100 truncate">
                {shopName}
              </div>
              <div className="text-[10px] font-semibold tracking-[0.18em] text-orange-600 dark:text-orange-400 truncate">
                {storeConfig.tagline || 'DRIVE IN STYLE'}
              </div>
            </div>
          </div>

          <div className="hidden md:flex flex-1 max-w-md mx-4 relative">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search seat covers, LED lights, stereos, dashcams..."
              className="w-full pl-9 pr-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 focus:outline-none focus:ring-2 focus:ring-orange-500/30 focus:border-orange-500"
            />
          </div>

          <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
            <button
              onClick={() => {
                setTrackOpen(true);
                setTrackError('');
                setTrackResult(null);
              }}
              className="px-2.5 sm:px-3 py-2 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors cursor-pointer whitespace-nowrap"
            >
              Track Order
            </button>
            <button
              onClick={() => setCartOpen(true)}
              className="relative inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold rounded-lg bg-orange-600 hover:bg-orange-700 text-white transition-colors cursor-pointer whitespace-nowrap"
            >
              <ShoppingCart className="w-4 h-4" />
              <span className="hidden sm:inline">Cart</span>
              {cartCount > 0 && (
                <span className="font-mono bg-white text-orange-700 rounded px-1.5 py-0.5 text-[10px] leading-none font-bold">
                  {cartCount}
                </span>
              )}
            </button>
            <button
              onClick={onSwitchToErp}
              className="inline-flex items-center gap-1 px-2.5 sm:px-3 py-2 text-xs font-medium rounded-lg bg-slate-900 hover:bg-slate-800 dark:bg-slate-800 dark:hover:bg-slate-700 text-white transition-colors cursor-pointer whitespace-nowrap"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">{isErpSignedIn ? 'ERP Admin' : 'Staff Login'}</span>
              <span className="sm:hidden">ERP</span>
            </button>
          </div>
        </div>

        {/* Mobile Search Bar */}
        <div className="md:hidden px-4 pb-3">
          <div className="relative">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search seat covers, LED lights, dashcams..."
              className="w-full pl-9 pr-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 focus:outline-none focus:ring-2 focus:ring-orange-500/30"
            />
          </div>
        </div>
      </header>

      {/* Hero Section */}
      <section className="relative bg-slate-950 text-white overflow-hidden">
        <div
          className="absolute inset-0 opacity-25"
          style={{
            backgroundImage:
              'radial-gradient(circle at 80% 30%, #EA580C 0%, transparent 45%), radial-gradient(circle at 15% 80%, #1E293B 0%, transparent 55%)',
          }}
        />
        <div
          className="absolute inset-0 opacity-[0.06]"
          style={{
            backgroundImage:
              'linear-gradient(to right, #ffffff 1px, transparent 1px), linear-gradient(to bottom, #ffffff 1px, transparent 1px)',
            backgroundSize: '40px 40px',
          }}
        />
        <div className="relative max-w-7xl mx-auto px-4 sm:px-6 py-10 sm:py-14 grid lg:grid-cols-12 gap-8 items-center">
          <div className="lg:col-span-8 space-y-4">
            <div className="inline-flex items-center gap-2 text-xs font-semibold tracking-wider text-orange-400">
              <span className="h-0.5 w-6 bg-orange-500" />
              ONLINE SHOP &amp; FITTING STUDIO · VASHI, NAVI MUMBAI
            </div>
            <h1 className="font-display text-3xl sm:text-5xl font-bold tracking-tight leading-tight text-balance">
              Upgrade Your Car. <span className="text-orange-400">Drive In Style.</span>
            </h1>
            <p className="text-sm sm:text-base text-slate-300 max-w-2xl leading-relaxed">
              {storeConfig.specialty || DEFAULT_BUSINESS_SETTINGS.specialty}
            </p>
            <div className="flex flex-wrap gap-3 pt-2">
              <a
                href="#catalog"
                className="inline-flex items-center gap-2 px-5 py-2.5 rounded-lg bg-orange-600 hover:bg-orange-500 text-white text-sm font-semibold transition-colors"
              >
                <ShoppingBag className="w-4 h-4" />
                Browse Catalog
              </a>
              <a
                href={buildWhatsAppLink(
                  shopPhone,
                  `Hello ${shopName}! I want a quotation / fitting inquiry for car accessories.`
                )}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-2 px-5 py-2.5 rounded-lg border border-slate-700 hover:border-slate-500 bg-slate-900/60 text-white text-sm font-medium transition-colors"
              >
                <Share2 className="w-4 h-4 text-emerald-400" />
                WhatsApp Inquiry
              </a>
            </div>
          </div>

          <div className="hidden lg:grid lg:col-span-4 grid-cols-2 gap-3 text-xs">
            {[
              { icon: ShieldCheck, title: 'Genuine Brands', sub: 'Manufacturer warranty' },
              { icon: Wrench, title: 'Expert Fitting', sub: 'Vashi Sector-19C shop' },
              { icon: Truck, title: 'Fast Delivery', sub: `Free over ${formatINR(storeConfig.freeDeliveryAbove ?? 2999, 0)}` },
              { icon: Clock, title: 'GST Billing', sub: 'Official tax invoices' },
            ].map((feat) => (
              <div key={feat.title} className="p-4 rounded-xl bg-slate-900/70 border border-slate-800 space-y-1.5">
                <feat.icon className="w-5 h-5 text-orange-400" />
                <div className="font-semibold text-white">{feat.title}</div>
                <div className="text-slate-400">{feat.sub}</div>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* Catalog Section */}
      <main id="catalog" className="flex-1 max-w-7xl w-full mx-auto px-4 sm:px-6 py-8 space-y-6">
        {/* Category Chips + Sort */}
        <div className="space-y-4">
          <div className="flex items-center gap-2 overflow-x-auto pb-1">
            {categories.map((cat) => (
              <button
                key={cat}
                onClick={() => setCategory(cat)}
                className={`px-3.5 py-1.5 rounded-lg text-xs font-medium whitespace-nowrap transition-colors cursor-pointer shrink-0 border ${
                  category === cat
                    ? 'bg-slate-900 dark:bg-orange-600 text-white border-slate-900 dark:border-orange-600'
                    : 'bg-white dark:bg-[#111827] text-slate-600 dark:text-slate-300 border-slate-200 dark:border-slate-800 hover:border-orange-400'
                }`}
              >
                {cat}
              </button>
            ))}
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3 text-xs">
            <div className="text-slate-500 dark:text-slate-400">
              Showing <span className="font-mono font-semibold text-slate-900 dark:text-slate-100">{filteredProducts.length}</span> products &amp; services
            </div>
            <div className="flex items-center gap-3">
              <label className="inline-flex items-center gap-1.5 cursor-pointer text-slate-600 dark:text-slate-300">
                <input
                  type="checkbox"
                  checked={inStockOnly}
                  onChange={(e) => setInStockOnly(e.target.checked)}
                />
                In Stock Only
              </label>
              <div className="flex items-center gap-1.5">
                <SlidersHorizontal className="w-3.5 h-3.5 text-slate-400" />
                <select
                  value={sortBy}
                  onChange={(e) => setSortBy(e.target.value as typeof sortBy)}
                  className="px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-medium"
                >
                  <option value="featured">Featured</option>
                  <option value="price_asc">Price: Low to High</option>
                  <option value="price_desc">Price: High to Low</option>
                </select>
              </div>
            </div>
          </div>
        </div>

        {/* Product Grid */}
        {loading ? (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-5">
            {Array.from({ length: 8 }).map((_, i) => (
              <div key={i} className="h-72 rounded-xl bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 animate-pulse p-4" />
            ))}
          </div>
        ) : filteredProducts.length === 0 ? (
          <div className="bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 rounded-xl p-12 text-center space-y-3">
            <ShoppingBag className="w-10 h-10 text-slate-300 dark:text-slate-600 mx-auto" />
            <h3 className="font-display font-semibold text-base">
              {catalog.length === 0 ? 'Catalog is being updated' : 'No matching accessories found'}
            </h3>
            <p className="text-sm text-slate-500 max-w-md mx-auto">
              {catalog.length === 0
                ? 'The shop owner can publish products directly from ERP → Online Shop (or load the 10-item Car Accessories starter catalog).'
                : 'Try clearing your search or selecting another category.'}
            </p>
            <div className="pt-2 flex flex-wrap justify-center gap-3">
              {catalog.length === 0 ? (
                <button
                  onClick={onSwitchToErp}
                  className="px-4 py-2 rounded-lg bg-orange-600 hover:bg-orange-700 text-white text-xs font-semibold cursor-pointer"
                >
                  Open ERP to Publish Products
                </button>
              ) : (
                <button
                  onClick={() => {
                    setCategory('All');
                    setSearch('');
                    setInStockOnly(false);
                  }}
                  className="px-4 py-2 rounded-lg border border-slate-300 dark:border-slate-700 text-xs font-medium cursor-pointer"
                >
                  Reset Filters
                </button>
              )}
              <a
                href={buildWhatsAppLink(shopPhone, `Hi ${shopName}, I am looking for car accessories.`)}
                target="_blank"
                rel="noopener noreferrer"
                className="px-4 py-2 rounded-lg border border-slate-300 dark:border-slate-700 text-xs font-medium inline-flex items-center gap-1.5"
              >
                <Share2 className="w-3.5 h-3.5 text-emerald-600" /> Ask on WhatsApp
              </a>
            </div>
          </div>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-5">
            {filteredProducts.map((prod) => {
              const Icon = categoryIcon(prod.category);
              const hasDiscount = (prod.mrp || 0) > prod.sellingPrice;
              const discountPct = hasDiscount ? Math.round((((prod.mrp || 0) - prod.sellingPrice) / (prod.mrp || 1)) * 100) : 0;

              return (
                <article
                  key={prod.id}
                  className="group bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden flex flex-col hover:border-orange-400/70 transition-colors"
                >
                  <button
                    type="button"
                    onClick={() => setSelectedProd(prod)}
                    className={`h-36 bg-gradient-to-br ${categoryAccent(prod.category)} p-4 flex flex-col justify-between text-left cursor-pointer`}
                  >
                    <div className="flex items-start justify-between w-full gap-2">
                      <span className="text-[10px] font-semibold uppercase tracking-wider opacity-80 truncate">
                        {prod.brand || prod.category || 'Accessory'}
                      </span>
                      {hasDiscount && (
                        <span className="text-[10px] font-mono font-bold bg-slate-900 text-white px-1.5 py-0.5 rounded shrink-0">
                          {discountPct}% OFF
                        </span>
                      )}
                    </div>
                    <div className="flex items-end justify-between w-full">
                      <Icon className="w-10 h-10 opacity-85 group-hover:scale-105 transition-transform" />
                      <span className={`text-[10px] font-medium ${prod.inStock ? 'text-emerald-700 dark:text-emerald-400' : 'text-red-600 dark:text-red-400'}`}>
                        {prod.itemType === 'service' ? 'Workshop Service' : prod.inStock ? 'In Stock' : 'Out of Stock'}
                      </span>
                    </div>
                  </button>

                  <div className="p-4 flex-1 flex flex-col justify-between gap-3">
                    <div>
                      <div className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                        {prod.category}
                      </div>
                      <button
                        type="button"
                        onClick={() => setSelectedProd(prod)}
                        className="mt-0.5 font-display font-semibold text-sm text-slate-900 dark:text-slate-100 line-clamp-2 text-left hover:text-orange-600 dark:hover:text-orange-400 cursor-pointer"
                      >
                        {prod.name}
                      </button>
                      {prod.warrantyMonths ? (
                        <div className="mt-1 text-[11px] text-slate-500">
                          {prod.warrantyMonths} months warranty
                        </div>
                      ) : null}
                    </div>

                    <div className="space-y-3 pt-2 border-t border-slate-100 dark:border-slate-800">
                      <div className="flex items-baseline gap-2">
                        <span className="font-mono font-bold text-lg text-slate-900 dark:text-slate-100 tabular-nums">
                          {formatINR(prod.sellingPrice, 0)}
                        </span>
                        {hasDiscount && (
                          <span className="font-mono text-xs text-slate-400 line-through tabular-nums">
                            {formatINR(prod.mrp || 0, 0)}
                          </span>
                        )}
                      </div>

                      <button
                        type="button"
                        disabled={!prod.inStock}
                        onClick={() => addToCart(prod, 1)}
                        className="w-full py-2 px-3 rounded-lg bg-slate-900 hover:bg-orange-600 dark:bg-orange-600 dark:hover:bg-orange-500 text-white text-xs font-semibold inline-flex items-center justify-center gap-1.5 transition-colors cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed"
                      >
                        <ShoppingCart className="w-3.5 h-3.5" />
                        {prod.itemType === 'service' ? 'Book Service' : prod.inStock ? 'Add to Cart' : 'Out of Stock'}
                      </button>
                    </div>
                  </div>
                </article>
              );
            })}
          </div>
        )}
      </main>

      {/* Footer */}
      <footer className="bg-slate-950 text-slate-300 border-t border-slate-800 mt-12">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 py-8 grid md:grid-cols-3 gap-6 text-xs">
          <div className="space-y-2">
            <div className="flex items-center gap-2.5">
              <BrandEmblem companyName={shopName} size="sm" />
              <div>
                <div className="font-display font-bold text-sm text-white">{shopName}</div>
                <div className="text-[10px] text-orange-400 tracking-widest">{storeConfig.tagline || 'DRIVE IN STYLE'}</div>
              </div>
            </div>
            <p className="text-slate-400 leading-relaxed">{storeConfig.specialty || DEFAULT_BUSINESS_SETTINGS.specialty}</p>
          </div>
          <div className="space-y-1.5">
            <div className="font-semibold text-white">Visit Our Shop</div>
            <div className="text-slate-400 leading-relaxed">
              {storeConfig.address || DEFAULT_BUSINESS_SETTINGS.address}, {storeConfig.city || 'Navi Mumbai'} - {storeConfig.pincode || '400703'}, {storeConfig.state || 'Maharashtra'}
            </div>
            <div className="font-mono text-orange-300 pt-1">
              {storeConfig.contactPerson || 'Vikas'}: {shopPhone}
            </div>
          </div>
          <div className="space-y-2 md:text-right">
            <div className="font-semibold text-white">Quick Links</div>
            <div className="flex md:justify-end gap-4">
              <button onClick={() => setTrackOpen(true)} className="hover:text-orange-400 cursor-pointer">Track Order</button>
              <button onClick={() => setCartOpen(true)} className="hover:text-orange-400 cursor-pointer">Shopping Cart</button>
              <button onClick={onSwitchToErp} className="hover:text-orange-400 cursor-pointer">Staff ERP</button>
            </div>
            <div className="text-slate-500 pt-2">
              © {new Date().getFullYear()} {shopName}. All rights reserved.
            </div>
          </div>
        </div>
      </footer>

      {/* Cart Drawer */}
      {cartOpen && (
        <div className="fixed inset-0 z-50 flex justify-end">
          <div className="flex-1 bg-slate-950/60" onClick={() => setCartOpen(false)} />
          <aside className="w-full max-w-md bg-white dark:bg-[#0F172A] h-full shadow-2xl flex flex-col border-l border-slate-200 dark:border-slate-800">
            <div className="px-5 h-14 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between shrink-0">
              <div className="font-display font-semibold text-sm flex items-center gap-2">
                <ShoppingCart className="w-4 h-4 text-orange-600" />
                Your Cart ({cartCount})
              </div>
              <button onClick={() => setCartOpen(false)} className="p-1.5 rounded hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer">
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto p-5 space-y-3">
              {cart.length === 0 ? (
                <div className="text-center py-16 text-sm text-slate-500">
                  <ShoppingBag className="w-8 h-8 mx-auto text-slate-300 dark:text-slate-600 mb-2" />
                  Your cart is empty. Browse car accessories and add items.
                </div>
              ) : (
                cart.map((item) => (
                  <div key={item.product.id} className="p-3.5 rounded-xl border border-slate-200 dark:border-slate-800 flex items-start justify-between gap-3">
                    <div className="min-w-0 flex-1">
                      <div className="text-sm font-medium line-clamp-2">{item.product.name}</div>
                      <div className="text-xs text-slate-500 font-mono mt-0.5">
                        {formatINR(item.product.sellingPrice, 0)} × {item.qty} = {formatINR(item.product.sellingPrice * item.qty, 0)}
                      </div>
                      <div className="flex items-center gap-2 mt-2.5">
                        <button
                          onClick={() => updateCartQty(item.product.id, -1)}
                          className="w-7 h-7 rounded border border-slate-300 dark:border-slate-700 flex items-center justify-center hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                        >
                          <Minus className="w-3.5 h-3.5" />
                        </button>
                        <span className="font-mono text-xs w-6 text-center">{item.qty}</span>
                        <button
                          onClick={() => updateCartQty(item.product.id, 1)}
                          className="w-7 h-7 rounded border border-slate-300 dark:border-slate-700 flex items-center justify-center hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                        >
                          <Plus className="w-3.5 h-3.5" />
                        </button>
                        <button
                          onClick={() => removeFromCart(item.product.id)}
                          className="ml-auto p-1 text-slate-400 hover:text-red-600 cursor-pointer"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </div>
                    </div>
                  </div>
                ))
              )}
            </div>

            {cart.length > 0 && (
              <div className="p-5 border-t border-slate-200 dark:border-slate-800 space-y-3 shrink-0 bg-slate-50 dark:bg-slate-900/60">
                <div className="space-y-1 text-sm">
                  <div className="flex justify-between text-slate-500">
                    <span>Subtotal</span>
                    <span className="font-mono tabular-nums">{formatINR(subtotal, 0)}</span>
                  </div>
                  <div className="flex justify-between text-xs text-slate-500">
                    <span>Estimated GST included</span>
                    <span className="font-mono tabular-nums">{formatINR(gstIncluded, 0)}</span>
                  </div>
                  <div className="flex justify-between font-semibold text-base pt-2 border-t border-slate-200 dark:border-slate-800">
                    <span>Total (Workshop Pickup)</span>
                    <span className="font-mono tabular-nums text-orange-600 dark:text-orange-400">{formatINR(subtotal, 0)}</span>
                  </div>
                </div>
                <button
                  onClick={() => {
                    setCheckoutErr('');
                    setCheckoutOpen(true);
                  }}
                  className="w-full py-2.5 rounded-lg bg-orange-600 hover:bg-orange-700 text-white text-sm font-semibold cursor-pointer"
                >
                  Proceed to Checkout
                </button>
              </div>
            )}
          </aside>
        </div>
      )}

      {/* Product Detail Modal */}
      <Modal
        open={Boolean(selectedProd)}
        title={selectedProd?.name || ''}
        subtitle={selectedProd ? `${selectedProd.brand || ''} · ${selectedProd.category || ''}`.replace(/^\s*·\s*/, '') : ''}
        onClose={() => setSelectedProd(null)}
        size="md"
      >
        {selectedProd && (
          <div className="space-y-4">
            <div className={`rounded-xl p-6 bg-gradient-to-br ${categoryAccent(selectedProd.category)} flex items-center justify-between`}>
              <div>
                <div className="text-xs font-mono opacity-80">SKU: {selectedProd.sku} · HSN: {selectedProd.hsnCode || '8512'}</div>
                <div className="text-3xl font-mono font-bold mt-1">{formatINR(selectedProd.sellingPrice, 0)}</div>
                {(selectedProd.mrp || 0) > selectedProd.sellingPrice && (
                  <div className="text-xs font-mono line-through opacity-70">MRP {formatINR(selectedProd.mrp || 0, 0)}</div>
                )}
              </div>
              <div className="text-right text-xs space-y-1">
                <div>GST Rate: <span className="font-mono font-semibold">{selectedProd.gstRate}%</span></div>
                <div>{selectedProd.warrantyMonths ? `${selectedProd.warrantyMonths} months warranty` : 'Standard check warranty'}</div>
                <div className="font-semibold">{selectedProd.inStock ? 'Available Now' : 'Out of Stock'}</div>
              </div>
            </div>

            <p className="text-sm text-slate-600 dark:text-slate-300 leading-relaxed">
              {selectedProd.description || 'Genuine automotive accessory supplied and professionally installed at Shree Car Accessories, Vashi Navi Mumbai.'}
            </p>

            <div className="flex flex-wrap gap-2 pt-2 border-t border-slate-200 dark:border-slate-800">
              <button
                disabled={!selectedProd.inStock}
                onClick={() => {
                  addToCart(selectedProd, 1);
                  setSelectedProd(null);
                }}
                className="flex-1 py-2.5 px-4 rounded-lg bg-orange-600 hover:bg-orange-700 text-white text-sm font-semibold inline-flex items-center justify-center gap-2 cursor-pointer disabled:opacity-40"
              >
                <ShoppingCart className="w-4 h-4" />
                Add to Cart
              </button>
              <a
                href={buildWhatsAppLink(
                  shopPhone,
                  `Hi ${shopName}! I want to inquire about "${selectedProd.name}" (${formatINR(selectedProd.sellingPrice, 0)}, SKU: ${selectedProd.sku}).`
                )}
                target="_blank"
                rel="noopener noreferrer"
                className="py-2.5 px-4 rounded-lg border border-slate-300 dark:border-slate-700 text-sm font-medium inline-flex items-center gap-2"
              >
                <Share2 className="w-4 h-4 text-emerald-600" />
                WhatsApp
              </a>
            </div>
          </div>
        )}
      </Modal>

      {/* Checkout Modal */}
      <Modal
        open={checkoutOpen}
        title="Complete Your Order"
        subtitle="Pay at Vashi workshop, cash/UPI on delivery, or confirm on WhatsApp"
        onClose={() => setCheckoutOpen(false)}
        size="lg"
      >
        <div className="space-y-4">
          {checkoutErr && (
            <div className="p-3 rounded-lg bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-900 text-xs text-red-700 dark:text-red-300">
              {checkoutErr}
            </div>
          )}

          <div className="grid sm:grid-cols-2 gap-3">
            <button
              type="button"
              onClick={() => setFulfillment('pickup_fitting')}
              className={`p-3 rounded-xl border text-left cursor-pointer transition-colors ${
                fulfillment === 'pickup_fitting'
                  ? 'border-orange-500 bg-orange-50 dark:bg-orange-950/30'
                  : 'border-slate-200 dark:border-slate-800'
              }`}
            >
              <div className="flex items-center gap-2 text-sm font-semibold">
                <Store className="w-4 h-4 text-orange-600" />
                Pickup &amp; Fitting at Shop
              </div>
              <div className="text-xs text-slate-500 mt-0.5">Free · Sector-19C, Vashi Navi Mumbai</div>
            </button>
            <button
              type="button"
              onClick={() => setFulfillment('home_delivery')}
              className={`p-3 rounded-xl border text-left cursor-pointer transition-colors ${
                fulfillment === 'home_delivery'
                  ? 'border-orange-500 bg-orange-50 dark:bg-orange-950/30'
                  : 'border-slate-200 dark:border-slate-800'
              }`}
            >
              <div className="flex items-center gap-2 text-sm font-semibold">
                <Truck className="w-4 h-4 text-orange-600" />
                Home Delivery
              </div>
              <div className="text-xs text-slate-500 mt-0.5">
                {subtotal >= (storeConfig.freeDeliveryAbove ?? 2999)
                  ? 'Free delivery unlocked!'
                  : `${formatINR(storeConfig.deliveryCharge ?? 199, 0)} shipping (Free over ${formatINR(storeConfig.freeDeliveryAbove ?? 2999, 0)})`}
              </div>
            </button>
          </div>

          <div className="grid sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">Full Name *</label>
              <input value={custName} onChange={(e) => setCustName(e.target.value)} placeholder="Your name" className={inputCls} />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">Mobile / WhatsApp *</label>
              <input value={custPhone} onChange={(e) => setCustPhone(e.target.value)} placeholder="10-digit number" className={`${inputCls} font-mono`} />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">Car / Vehicle No.</label>
              <input value={vehicleNo} onChange={(e) => setVehicleNo(e.target.value.toUpperCase())} placeholder="MH-43-XX-1234" className={`${inputCls} font-mono uppercase`} />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">Email (optional)</label>
              <input value={custEmail} onChange={(e) => setCustEmail(e.target.value)} placeholder="you@email.com" className={inputCls} />
            </div>
          </div>

          {fulfillment === 'pickup_fitting' ? (
            <div>
              <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">Preferred Shop Slot</label>
              <select value={preferredSlot} onChange={(e) => setPreferredSlot(e.target.value)} className={inputCls}>
                <option>Morning (10 AM - 1 PM)</option>
                <option>Afternoon (1 PM - 5 PM)</option>
                <option>Evening (5 PM - 8:30 PM)</option>
              </select>
            </div>
          ) : (
            <div className="grid sm:grid-cols-3 gap-3">
              <div className="sm:col-span-3">
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">Delivery Address *</label>
                <input value={address} onChange={(e) => setAddress(e.target.value)} placeholder="Flat/House, Building, Sector/Area" className={inputCls} />
              </div>
              <div className="sm:col-span-2">
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">City</label>
                <input value={city} onChange={(e) => setCity(e.target.value)} className={inputCls} />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">Pincode</label>
                <input value={pincode} onChange={(e) => setPincode(e.target.value)} placeholder="400703" className={`${inputCls} font-mono`} />
              </div>
            </div>
          )}

          <div>
            <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">Payment Option</label>
            <select value={payMethod} onChange={(e) => setPayMethod(e.target.value as typeof payMethod)} className={inputCls}>
              <option value="cod_or_shop">Cash / Pay at Shop</option>
              <option value="upi_on_delivery">UPI on Delivery / After Fitting</option>
              <option value="whatsapp_confirm">Confirm Payment via WhatsApp</option>
            </select>
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">Car Model / Special Notes</label>
            <textarea rows={2} value={notes} onChange={(e) => setNotes(e.target.value)} placeholder="e.g., Hyundai Creta 2024, need black seat cover..." className={inputCls} />
          </div>

          <div className="rounded-xl bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-4 text-sm space-y-1">
            <div className="flex justify-between text-slate-500"><span>Items Subtotal</span><span className="font-mono">{formatINR(subtotal, 0)}</span></div>
            <div className="flex justify-between text-slate-500"><span>Delivery Charge</span><span className="font-mono">{deliveryFee === 0 ? 'Free' : formatINR(deliveryFee, 0)}</span></div>
            <div className="flex justify-between font-bold text-base pt-2 border-t border-slate-200 dark:border-slate-800">
              <span>Payable Total</span>
              <span className="font-mono text-orange-600 dark:text-orange-400">{formatINR(grandTotal, 0)}</span>
            </div>
          </div>

          <div className="flex justify-end gap-2">
            <button onClick={() => setCheckoutOpen(false)} className="px-4 py-2 rounded-lg border border-slate-300 dark:border-slate-700 text-sm font-medium cursor-pointer">
              Cancel
            </button>
            <button
              onClick={() => void handlePlaceOrder()}
              disabled={placing}
              className="px-5 py-2 rounded-lg bg-orange-600 hover:bg-orange-700 text-white text-sm font-semibold cursor-pointer disabled:opacity-60"
            >
              {placing ? 'Placing Order...' : `Place Order · ${formatINR(grandTotal, 0)}`}
            </button>
          </div>
        </div>
      </Modal>

      {/* Order Success Modal */}
      <Modal
        open={Boolean(orderSuccess)}
        title="Order Confirmed!"
        onClose={() => setOrderSuccess(null)}
        size="sm"
      >
        {orderSuccess && (
          <div className="text-center space-y-4">
            <CheckCircle2 className="w-12 h-12 text-emerald-600 mx-auto" />
            <div>
              <div className="text-xs text-slate-500">Your Order Tracking Number</div>
              <div className="font-mono font-bold text-xl text-slate-900 dark:text-slate-100 mt-1">
                {orderSuccess.orderNo}
              </div>
              <div className="text-sm text-slate-600 dark:text-slate-300 mt-2">
                Thank you, <strong>{orderSuccess.name}</strong>! Total payable: <strong className="font-mono">{formatINR(orderSuccess.total, 0)}</strong>.
              </div>
            </div>
            <div className="space-y-2 pt-2">
              <a
                href={buildWhatsAppLink(
                  shopPhone,
                  `Hello ${shopName}! I placed an online order.\nOrder No: ${orderSuccess.orderNo}\nName: ${orderSuccess.name}\nPhone: ${orderSuccess.phone}${orderSuccess.vehicleNo ? `\nVehicle: ${orderSuccess.vehicleNo}` : ''}\nTotal: ${formatINR(orderSuccess.total, 0)}`
                )}
                target="_blank"
                rel="noopener noreferrer"
                className="w-full py-2.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-sm font-semibold inline-flex items-center justify-center gap-2"
              >
                <Share2 className="w-4 h-4" /> Send Order on WhatsApp
              </a>
              <button
                onClick={() => setOrderSuccess(null)}
                className="w-full py-2 rounded-lg border border-slate-300 dark:border-slate-700 text-sm font-medium cursor-pointer"
              >
                Continue Shopping
              </button>
            </div>
          </div>
        )}
      </Modal>

      {/* Track Order Modal */}
      <Modal
        open={trackOpen}
        title="Track Your Order"
        subtitle="Enter your Order Number (e.g. ORD-20261230-1234)"
        onClose={() => setTrackOpen(false)}
        size="sm"
      >
        <div className="space-y-4">
          <div className="flex gap-2">
            <input
              value={trackId}
              onChange={(e) => setTrackId(e.target.value.toUpperCase())}
              placeholder="ORD-XXXXXXXX-XXXX"
              className={`${inputCls} font-mono uppercase`}
            />
            <button
              onClick={() => void handleTrackOrder()}
              disabled={tracking}
              className="px-4 py-2 rounded-lg bg-slate-900 dark:bg-orange-600 text-white text-xs font-semibold shrink-0 cursor-pointer"
            >
              {tracking ? '...' : 'Track'}
            </button>
          </div>
          {trackError && <div className="text-xs text-red-600">{trackError}</div>}
          {trackResult && (
            <div className="rounded-xl border border-slate-200 dark:border-slate-800 p-4 space-y-2 text-xs">
              <div className="flex items-center justify-between">
                <span className="font-mono font-bold text-sm">{trackResult.orderNo}</span>
                <StatusText status={trackResult.status} />
              </div>
              <div>Customer: <strong>{trackResult.customerName}</strong></div>
              {trackResult.vehicleNo && <div className="font-mono">Vehicle: {trackResult.vehicleNo}</div>}
              <div>Fulfillment: {trackResult.fulfillmentType === 'pickup_fitting' ? 'Workshop Pickup & Fitting' : 'Home Delivery'}</div>
              <div>Total: <strong className="font-mono">{formatINR(trackResult.totalAmount, 0)}</strong> ({trackResult.paymentStatus})</div>
              {trackResult.linkedInvoiceNo && <div>Invoice No: <span className="font-mono">{trackResult.linkedInvoiceNo}</span></div>}
              <div className="pt-2 border-t border-slate-100 dark:border-slate-800 space-y-1">
                {trackResult.items.map((it, idx) => (
                  <div key={idx} className="flex justify-between">
                    <span className="truncate pr-2">{it.qty}× {it.name}</span>
                    <span className="font-mono shrink-0">{formatINR(it.lineTotal, 0)}</span>
                  </div>
                ))}
              </div>
              <div className="text-slate-400 pt-1">Date: {formatDateIN(trackResult.orderNo.slice(4, 12).replace(/(\d{4})(\d{2})(\d{2})/, '$1-$2-$3'))}</div>
            </div>
          )}
        </div>
      </Modal>
    </div>
  );
}

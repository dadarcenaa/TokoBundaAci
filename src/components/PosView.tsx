import { useMemo, useState, type FormEvent } from 'react';
import {
  Banknote,
  Clock,
  Copy,
  CreditCard,
  Minus,
  PauseCircle,
  Plus,
  Printer,
  QrCode,
  Search,
  ShoppingBag,
  Trash2,
  Wallet,
} from 'lucide-react';
import {
  PAYMENT_METHODS,
  PRODUCT_CATEGORIES,
  type CartItem,
  type HeldOrder,
  type PaymentMethod,
  type Product,
  type ProductCategory,
  type StoreSettings,
  type Transaction,
} from '../types';
import {
  formatDateTime,
  formatRupiah,
  getTotalProductStock,
  sortSizes,
} from '../utils/format';
import type { CompleteSaleInput } from '../store/usePosStore';
import { Modal } from './Modal';
import { buildWhatsAppReceiptText, ReceiptView } from './ReceiptView';

interface PosViewProps {
  products: Product[];
  heldOrders: HeldOrder[];
  settings: StoreSettings;
  onCompleteSale: (
    input: CompleteSaleInput
  ) => Promise<{ ok: true; transaction: Transaction } | { ok: false; error: string }>;
  onHoldOrder: (order: Omit<HeldOrder, 'id' | 'savedAt'>) => Promise<void>;
  onRemoveHeldOrder: (id: string) => Promise<void>;
  onPrintTransaction: (trx: Transaction) => void;
  onNotify: (message: string) => void;
}

export function PosView({
  products,
  heldOrders,
  settings,
  onCompleteSale,
  onHoldOrder,
  onRemoveHeldOrder,
  onPrintTransaction,
  onNotify,
}: PosViewProps) {
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedCategory, setSelectedCategory] = useState<'Semua' | ProductCategory>('Semua');
  const [cart, setCart] = useState<CartItem[]>([]);
  const [customerName, setCustomerName] = useState('');
  const [customerPhone, setCustomerPhone] = useState('');
  const [orderDiscount, setOrderDiscount] = useState(0);

  const [pickingProduct, setPickingProduct] = useState<Product | null>(null);
  const [manualModalOpen, setManualModalOpen] = useState(false);
  const [manualName, setManualName] = useState('');
  const [manualSku, setManualSku] = useState('');
  const [manualSize, setManualSize] = useState('');
  const [manualPrice, setManualPrice] = useState('');
  const [manualQty, setManualQty] = useState('1');
  const [manualError, setManualError] = useState('');
  const [heldModalOpen, setHeldModalOpen] = useState(false);

  // Checkout Modal State
  const [checkoutOpen, setCheckoutOpen] = useState(false);
  const [paymentMethod, setPaymentMethod] = useState<PaymentMethod>('Tunai');
  const [paidAmountInput, setPaidAmountInput] = useState('');
  const [checkoutNote, setCheckoutNote] = useState('');
  const [checkoutError, setCheckoutError] = useState('');

  // Receipt Modal State
  const [completedTrx, setCompletedTrx] = useState<Transaction | null>(null);

  const filteredProducts = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return products.filter((p) => {
      if (selectedCategory !== 'Semua' && p.category !== selectedCategory) {
        return false;
      }
      if (!q) return true;
      return (
        p.name.toLowerCase().includes(q) ||
        p.sku.toLowerCase().includes(q) ||
        p.brand.toLowerCase().includes(q) ||
        p.color.toLowerCase().includes(q)
      );
    });
  }, [products, searchQuery, selectedCategory]);

  const cartQtyForSize = (productId: string, size: string) =>
    cart.find((c) => c.productId === productId && c.size === size)?.qty ?? 0;

  const addToCart = (product: Product, size: string) => {
    const stock = product.sizes[size] ?? 0;
    const inCart = cartQtyForSize(product.id, size);
    if (inCart >= stock) {
      onNotify(`Stok ${product.name} ukuran ${size} sudah maksimal (${stock} pasang).`);
      return;
    }

    setCart((prev) => {
      const idx = prev.findIndex(
        (item) => item.productId === product.id && item.size === size
      );
      if (idx >= 0) {
        return prev.map((item, i) =>
          i === idx ? { ...item, qty: item.qty + 1 } : item
        );
      }
      return [
        ...prev,
        {
          productId: product.id,
          sku: product.sku,
          name: product.name,
          category: product.category,
          color: product.color,
          size,
          costPrice: product.costPrice,
          unitPrice: product.sellPrice,
          discountPerUnit: 0,
          qty: 1,
        },
      ];
    });
    setPickingProduct(null);
  };

  const handleSearchSubmit = (e: FormEvent) => {
    e.preventDefault();
    const raw = searchQuery.trim();
    if (!raw) return;

    // Support direct SKU-SIZE input like SPT-W01-38
    const upper = raw.toUpperCase();
    for (const p of products) {
      if (upper.startsWith(`${p.sku.toUpperCase()}-`)) {
        const sizeCandidate = raw.slice(p.sku.length + 1).trim();
        const exactSize = Object.keys(p.sizes).find(
          (s) => s.toLowerCase() === sizeCandidate.toLowerCase()
        );
        if (exactSize && (p.sizes[exactSize] ?? 0) > 0) {
          addToCart(p, exactSize);
          setSearchQuery('');
          return;
        }
      }
    }

    if (filteredProducts.length === 1) {
      const sole = filteredProducts[0];
      const availableSizes = sortSizes(
        Object.keys(sole.sizes).filter((s) => (sole.sizes[s] ?? 0) > 0)
      );
      if (availableSizes.length === 1) {
        addToCart(sole, availableSizes[0]);
        setSearchQuery('');
      } else if (availableSizes.length > 1) {
        setPickingProduct(sole);
      }
    }
  };

  const resetManualForm = () => {
    setManualName('');
    setManualSku('');
    setManualSize('');
    setManualPrice('');
    setManualQty('1');
    setManualError('');
  };

  const handleAddManualProduct = (e: FormEvent) => {
    e.preventDefault();
    const name = manualName.trim();
    const unitPrice = Number(manualPrice.replace(/\D/g, '')) || 0;
    const qty = Math.max(1, Math.round(Number(manualQty) || 1));

    if (!name) {
      setManualError('Nama produk wajib diisi.');
      return;
    }
    if (unitPrice <= 0) {
      setManualError('Harga jual harus lebih dari 0.');
      return;
    }

    const manualId = `manual-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
    setCart((prev) => [
      ...prev,
      {
        productId: manualId,
        sku: manualSku.trim().toUpperCase(),
        name,
        category: 'Sepatu Sekolah',
        color: '-',
        size: manualSize.trim() || '-',
        costPrice: 0,
        unitPrice,
        discountPerUnit: 0,
        qty,
        isManual: true,
      },
    ]);
    setManualModalOpen(false);
    resetManualForm();
    onNotify('Produk input manual ditambahkan ke keranjang.');
  };

  const updateCartQty = (productId: string, size: string, delta: number) => {
    const product = products.find((p) => p.id === productId);
    const currentItem = cart.find((item) => item.productId === productId && item.size === size);
    const maxStock = currentItem?.isManual ? Number.POSITIVE_INFINITY : product?.sizes[size] ?? 0;
    setCart((prev) =>
      prev
        .map((item) => {
          if (item.productId !== productId || item.size !== size) return item;
          const nextQty = item.qty + delta;
          if (nextQty <= 0) return null;
          if (nextQty > maxStock) {
            onNotify(`Maksimal stok ukuran ${size}: ${maxStock} pasang.`);
            return item;
          }
          return { ...item, qty: nextQty };
        })
        .filter((x): x is CartItem => x !== null)
    );
  };

  const updateItemDiscount = (productId: string, size: string, discount: number) => {
    setCart((prev) =>
      prev.map((item) => {
        if (item.productId !== productId || item.size !== size) return item;
        const safe = Math.max(0, Math.min(item.unitPrice, discount));
        return { ...item, discountPerUnit: safe };
      })
    );
  };

  const removeFromCart = (productId: string, size: string) => {
    setCart((prev) =>
      prev.filter((item) => !(item.productId === productId && item.size === size))
    );
  };

  const subtotal = useMemo(
    () =>
      cart.reduce(
        (sum, item) =>
          sum + Math.max(0, item.unitPrice - item.discountPerUnit) * item.qty,
        0
      ),
    [cart]
  );

  const safeOrderDiscount = Math.min(subtotal, Math.max(0, orderDiscount));
  const grandTotal = Math.max(0, subtotal - safeOrderDiscount);
  const totalPairs = cart.reduce((sum, i) => sum + i.qty, 0);

  const openCheckout = () => {
    if (cart.length === 0) return;
    setPaymentMethod('Tunai');
    setPaidAmountInput(String(grandTotal));
    setCheckoutNote('');
    setCheckoutError('');
    setCheckoutOpen(true);
  };

  const parsedPaid = Number(paidAmountInput.replace(/\D/g, '')) || 0;
  const computedChange =
    paymentMethod === 'Tunai' ? Math.max(0, parsedPaid - grandTotal) : 0;

  const handleConfirmPayment = async (e: FormEvent) => {
    e.preventDefault();
    setCheckoutError('');
    const result = await onCompleteSale({
      items: cart,
      customerName,
      customerPhone,
      orderDiscount: safeOrderDiscount,
      paymentMethod,
      paidAmount: paymentMethod === 'Tunai' ? parsedPaid : grandTotal,
      note: checkoutNote,
    });

    if (!result.ok) {
      setCheckoutError(result.error);
      return;
    }

    setCheckoutOpen(false);
    setCart([]);
    setCustomerName('');
    setCustomerPhone('');
    setOrderDiscount(0);
    setCompletedTrx(result.transaction);
    onNotify(`Transaksi ${result.transaction.invoiceNo} tersimpan ke database!`);
  };

  const handleHoldCurrentOrder = async () => {
    if (cart.length === 0) return;
    const label = customerName.trim() || `Pembeli #${heldOrders.length + 1}`;
    await onHoldOrder({
      label,
      customerName: customerName.trim(),
      customerPhone: customerPhone.trim(),
      orderDiscount: safeOrderDiscount,
      items: cart,
    });
    setCart([]);
    setCustomerName('');
    setCustomerPhone('');
    setOrderDiscount(0);
    onNotify(`Pesanan "${label}" ditahan sementara.`);
  };

  const handleResumeHeldOrder = async (order: HeldOrder) => {
    if (cart.length > 0) {
      await handleHoldCurrentOrder();
    }
    setCart(order.items);
    setCustomerName(order.customerName);
    setCustomerPhone(order.customerPhone);
    setOrderDiscount(order.orderDiscount);
    await onRemoveHeldOrder(order.id);
    setHeldModalOpen(false);
    onNotify(`Melanjutkan pesanan "${order.label}".`);
  };

  const quickCashValues = useMemo(() => {
    const candidates = [grandTotal, 50000, 100000, 150000, 200000, 300000, 500000];
    return Array.from(new Set(candidates.filter((v) => v >= grandTotal))).slice(0, 4);
  }, [grandTotal]);

  const handleCopyWa = async (trx: Transaction) => {
    const text = buildWhatsAppReceiptText(trx, settings);
    try {
      await navigator.clipboard.writeText(text);
      onNotify('Teks struk WhatsApp berhasil disalin!');
    } catch {
      onNotify('Gagal menyalin otomatis. Silakan salin dari jendela cetak.');
    }
  };

  const paymentIcon = (method: PaymentMethod) => {
    switch (method) {
      case 'Tunai':
        return <Banknote size={18} aria-hidden="true" />;
      case 'QRIS':
        return <QrCode size={18} aria-hidden="true" />;
      case 'Transfer Bank':
        return <Wallet size={18} aria-hidden="true" />;
      case 'Kartu Debit':
        return <CreditCard size={18} aria-hidden="true" />;
    }
  };

  return (
    <div className="pos-layout">
      {/* Katalog Produk */}
      <section className="pos-catalog" aria-label="Katalog Sepatu dan Sendal">
        <div className="card pos-toolbar">
          <search>
            <form className="search-row" onSubmit={handleSearchSubmit}>
              <div className="search-input-wrap">
                <Search size={18} className="search-input-icon" aria-hidden="true" />
                <label htmlFor="pos-search" className="visually-hidden">
                  Cari produk, merek, warna, atau scan SKU
                </label>
                <input
                  id="pos-search"
                  type="search"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Cari nama sepatu/sendal, merek, warna, atau ketik SKU-Ukuran (mis. SPT-W01-38)..."
                  autoCorrect="off"
                  autoCapitalize="none"
                  spellCheck={false}
                />
              </div>
              <button
                type="button"
                className="btn btn-primary"
                onClick={() => {
                  resetManualForm();
                  setManualModalOpen(true);
                }}
              >
                <Plus size={18} aria-hidden="true" />
                Input Produk
              </button>
              {heldOrders.length > 0 ? (
                <button
                  type="button"
                  className="btn"
                  onClick={() => setHeldModalOpen(true)}
                >
                  <Clock size={18} aria-hidden="true" />
                  Tertahan ({heldOrders.length})
                </button>
              ) : null}
            </form>
          </search>

          <div className="category-pills" role="group" aria-label="Filter kategori produk">
            <button
              type="button"
              className="pill-btn"
              aria-pressed={selectedCategory === 'Semua'}
              onClick={() => setSelectedCategory('Semua')}
            >
              Semua ({products.length})
            </button>
            {PRODUCT_CATEGORIES.map((cat) => {
              const count = products.filter((p) => p.category === cat).length;
              return (
                <button
                  key={cat}
                  type="button"
                  className="pill-btn"
                  aria-pressed={selectedCategory === cat}
                  onClick={() => setSelectedCategory(cat)}
                >
                  {cat} ({count})
                </button>
              );
            })}
          </div>
        </div>

        {filteredProducts.length === 0 ? (
          <div className="card" style={{ padding: '2.5rem', textAlign: 'center' }}>
            <p style={{ margin: 0, fontWeight: 700 }}>Produk tidak ditemukan</p>
            <p style={{ margin: '0.35rem 0 0', color: 'var(--text-secondary)' }}>
              Coba ubah kata kunci pencarian atau pilih kategori lain.
            </p>
          </div>
        ) : (
          <div className="product-grid">
            {filteredProducts.map((product) => {
              const totalStock = getTotalProductStock(product.sizes);
              const sortedSizes = sortSizes(Object.keys(product.sizes));
              return (
                <button
                  key={product.id}
                  type="button"
                  className="product-card"
                  disabled={totalStock <= 0}
                  onClick={() => setPickingProduct(product)}
                >
                  <div>
                    <div className="product-card-top">
                      <span className="product-sku">{product.sku}</span>
                      <span
                        className={`badge ${
                          totalStock === 0
                            ? 'badge-danger'
                            : totalStock <= settings.lowStockThreshold * 2
                              ? 'badge-warning'
                              : 'badge-neutral'
                        }`}
                      >
                        {totalStock === 0 ? 'Habis' : `${totalStock} psg`}
                      </span>
                    </div>
                    <h3 className="product-name">{product.name}</h3>
                    <div className="product-meta">
                      {product.category} &bull; {product.color}
                    </div>
                  </div>

                  <div className="product-sizes-preview" aria-label="Stok ukuran">
                    {sortedSizes.map((size) => {
                      const qty = product.sizes[size] ?? 0;
                      const cls =
                        qty === 0
                          ? 'size-chip empty'
                          : qty <= settings.lowStockThreshold
                            ? 'size-chip low'
                            : 'size-chip';
                      return (
                        <span key={size} className={cls}>
                          {size}:{qty}
                        </span>
                      );
                    })}
                  </div>

                  <div className="product-card-bottom">
                    <span className="product-price tabular-nums">
                      {formatRupiah(product.sellPrice)}
                    </span>
                    <span style={{ fontSize: '0.78rem', color: 'var(--text-secondary)' }}>
                      Pilih Ukuran &rarr;
                    </span>
                  </div>
                </button>
              );
            })}
          </div>
        )}
      </section>

      {/* Panel Keranjang Kasir */}
      <aside className="card cart-panel" aria-label="Keranjang Belanja Kasir">
        <div className="cart-header">
          <h2>
            <ShoppingBag size={20} aria-hidden="true" />
            Keranjang ({totalPairs} psg)
          </h2>
          {cart.length > 0 ? (
            <button
              type="button"
              className="btn btn-ghost btn-sm"
              onClick={() => setCart([])}
            >
              Kosongkan
            </button>
          ) : null}
        </div>

        <div className="cart-items">
          {cart.length === 0 ? (
            <div className="cart-empty">
              <ShoppingBag
                size={36}
                style={{ opacity: 0.35, marginBottom: '0.5rem' }}
                aria-hidden="true"
              />
              <p style={{ margin: 0, fontWeight: 700 }}>Keranjang masih kosong</p>
              <p style={{ margin: '0.25rem 0 0', fontSize: '0.85rem' }}>
                Klik sepatu atau sendal di katalog untuk memilih ukuran.
              </p>
            </div>
          ) : (
            cart.map((item) => {
              const netUnit = Math.max(0, item.unitPrice - item.discountPerUnit);
              const lineTotal = netUnit * item.qty;
              return (
                <div
                  key={`${item.productId}-${item.size}`}
                  className="cart-item-row"
                >
                  <div className="cart-item-head">
                    <div>
                      <div className="cart-item-title">{item.name}</div>
                      <div className="cart-item-sub">
                        Ukuran <strong>{item.size}</strong> &bull; {item.color} &bull;{' '}
                        {formatRupiah(item.unitPrice)}
                      </div>
                    </div>
                    <button
                      type="button"
                      className="btn btn-ghost btn-sm"
                      onClick={() => removeFromCart(item.productId, item.size)}
                      aria-label={`Hapus ${item.name} ukuran ${item.size}`}
                    >
                      <Trash2 size={16} aria-hidden="true" />
                    </button>
                  </div>

                  <div className="cart-item-controls">
                    <div className="qty-stepper">
                      <button
                        type="button"
                        onClick={() => updateCartQty(item.productId, item.size, -1)}
                        aria-label={`Kurangi jumlah ${item.name} ukuran ${item.size}`}
                      >
                        <Minus size={14} aria-hidden="true" />
                      </button>
                      <span className="tabular-nums">{item.qty}</span>
                      <button
                        type="button"
                        onClick={() => updateCartQty(item.productId, item.size, 1)}
                        aria-label={`Tambah jumlah ${item.name} ukuran ${item.size}`}
                      >
                        <Plus size={14} aria-hidden="true" />
                      </button>
                    </div>

                    <div style={{ display: 'flex', alignItems: 'center', gap: '0.4rem' }}>
                      <label
                        htmlFor={`disc-${item.productId}-${item.size}`}
                        style={{ fontSize: '0.75rem', color: 'var(--text-secondary)' }}
                      >
                        Diskon/psg
                      </label>
                      <input
                        id={`disc-${item.productId}-${item.size}`}
                        type="text"
                        inputMode="numeric"
                        value={item.discountPerUnit || ''}
                        placeholder="0"
                        onChange={(e) => {
                          const val = Number(e.target.value.replace(/\D/g, '')) || 0;
                          updateItemDiscount(item.productId, item.size, val);
                        }}
                        style={{
                          width: '92px',
                          minHeight: '34px',
                          padding: '0.25rem 0.5rem',
                          fontSize: '0.85rem',
                          textAlign: 'right',
                        }}
                      />
                    </div>

                    <strong className="tabular-nums" style={{ marginInlineStart: 'auto' }}>
                      {formatRupiah(lineTotal)}
                    </strong>
                  </div>
                </div>
              );
            })
          )}
        </div>

        <div className="cart-footer">
          <div className="form-grid" style={{ gap: '0.5rem' }}>
            <div className="field">
              <label htmlFor="cart-customer">Nama Pembeli (opsional)</label>
              <input
                id="cart-customer"
                type="text"
                value={customerName}
                onChange={(e) => setCustomerName(e.target.value)}
                placeholder="Umum / nama pelanggan"
                style={{ minHeight: '38px', padding: '0.35rem 0.6rem' }}
              />
            </div>
            <div className="field">
              <label htmlFor="cart-discount">Diskon Nota (Rp)</label>
              <input
                id="cart-discount"
                type="text"
                inputMode="numeric"
                value={orderDiscount || ''}
                onChange={(e) =>
                  setOrderDiscount(Number(e.target.value.replace(/\D/g, '')) || 0)
                }
                placeholder="0"
                style={{ minHeight: '38px', padding: '0.35rem 0.6rem', textAlign: 'right' }}
              />
            </div>
          </div>

          <div className="summary-line">
            <span>Subtotal ({totalPairs} pasang)</span>
            <span className="tabular-nums">{formatRupiah(subtotal)}</span>
          </div>
          {safeOrderDiscount > 0 ? (
            <div className="summary-line">
              <span>Diskon Nota</span>
              <span className="tabular-nums">-{formatRupiah(safeOrderDiscount)}</span>
            </div>
          ) : null}
          <div className="summary-total">
            <span>Total Bayar</span>
            <span className="tabular-nums">{formatRupiah(grandTotal)}</span>
          </div>

          <div className="cart-actions">
            <button
              type="button"
              className="btn"
              disabled={cart.length === 0}
              onClick={handleHoldCurrentOrder}
              title="Tahan transaksi saat pembeli memilih ukuran lain"
            >
              <PauseCircle size={18} aria-hidden="true" />
              Tahan
            </button>
            <button
              type="button"
              className="btn btn-primary"
              disabled={cart.length === 0}
              onClick={openCheckout}
            >
              Bayar {cart.length > 0 ? formatRupiah(grandTotal) : ''}
            </button>
          </div>
        </div>
      </aside>

      {/* Modal Input Produk Manual */}
      <Modal
        open={manualModalOpen}
        onClose={() => setManualModalOpen(false)}
        title="Input Produk yang Dijual"
      >
        <form onSubmit={handleAddManualProduct} className="dialog-body" style={{ padding: 0 }}>
          <div className="form-grid">
            <div className="field" style={{ gridColumn: '1 / -1' }}>
              <label htmlFor="manual-name">Nama Produk *</label>
              <input
                id="manual-name"
                value={manualName}
                onChange={(e) => setManualName(e.target.value)}
                placeholder="Contoh: Sepatu olahraga custom"
                autoFocus
              />
            </div>
            <div className="field">
              <label htmlFor="manual-sku">SKU / Kode (opsional)</label>
              <input
                id="manual-sku"
                value={manualSku}
                onChange={(e) => setManualSku(e.target.value)}
                placeholder="Mis. SND-001"
              />
            </div>
            <div className="field">
              <label htmlFor="manual-size">Ukuran (opsional)</label>
              <input
                id="manual-size"
                value={manualSize}
                onChange={(e) => setManualSize(e.target.value)}
                placeholder="Mis. 38 atau All Size"
              />
            </div>
            <div className="field">
              <label htmlFor="manual-price">Harga Jual *</label>
              <input
                id="manual-price"
                type="text"
                inputMode="numeric"
                value={manualPrice}
                onChange={(e) =>
                  setManualPrice(e.target.value.replace(/\D/g, ''))
                }
                placeholder="0"
              />
            </div>
            <div className="field">
              <label htmlFor="manual-qty">Jumlah</label>
              <input
                id="manual-qty"
                type="number"
                min="1"
                value={manualQty}
                onChange={(e) => setManualQty(e.target.value)}
              />
            </div>
          </div>
          {manualError ? <div className="field-error">{manualError}</div> : null}
          <div className="dialog-footer" style={{ paddingInline: 0 }}>
            <button type="button" className="btn" onClick={() => setManualModalOpen(false)}>
              Batal
            </button>
            <button type="submit" className="btn btn-primary">
              Tambah ke Keranjang
            </button>
          </div>
        </form>
      </Modal>

      {/* Modal Pilih Ukuran */}
      <Modal
        open={Boolean(pickingProduct)}
        onClose={() => setPickingProduct(null)}
        title={pickingProduct ? `Pilih Ukuran — ${pickingProduct.name}` : 'Pilih Ukuran'}
      >
        {pickingProduct ? (
          <>
            <div style={{ display: 'flex', justifyContent: 'space-between', flexWrap: 'wrap', gap: '0.5rem' }}>
              <div>
                <div style={{ fontWeight: 700 }}>{pickingProduct.brand}</div>
                <div style={{ fontSize: '0.88rem', color: 'var(--text-secondary)' }}>
                  SKU: {pickingProduct.sku} &bull; Warna: {pickingProduct.color}
                </div>
              </div>
              <div style={{ fontSize: '1.15rem', fontWeight: 800, color: 'var(--accent)' }}>
                {formatRupiah(pickingProduct.sellPrice)}
              </div>
            </div>

            <div className="size-picker-grid">
              {sortSizes(Object.keys(pickingProduct.sizes)).map((size) => {
                const stock = pickingProduct.sizes[size] ?? 0;
                const inCart = cartQtyForSize(pickingProduct.id, size);
                const remaining = Math.max(0, stock - inCart);
                return (
                  <button
                    key={size}
                    type="button"
                    className="size-option-btn"
                    disabled={remaining <= 0}
                    onClick={() => addToCart(pickingProduct, size)}
                  >
                    <span className="size-option-label">{size}</span>
                    <span className="size-option-stock">
                      {remaining <= 0 ? 'Habis' : `Sisa ${remaining}`}
                    </span>
                  </button>
                );
              })}
            </div>
          </>
        ) : null}
      </Modal>

      {/* Modal Pembayaran */}
      <Modal
        open={checkoutOpen}
        onClose={() => setCheckoutOpen(false)}
        title="Pembayaran Kasir"
      >
        <form id="checkout-form" onSubmit={handleConfirmPayment} className="dialog-body" style={{ padding: 0 }}>
          <div
            className="card"
            style={{
              padding: '0.85rem 1rem',
              backgroundColor: 'var(--bg-subtle)',
              display: 'flex',
              justifyContent: 'space-between',
              alignItems: 'center',
            }}
          >
            <span style={{ fontWeight: 700 }}>Total Tagihan</span>
            <strong className="tabular-nums" style={{ fontSize: '1.35rem', color: 'var(--accent)' }}>
              {formatRupiah(grandTotal)}
            </strong>
          </div>

          <fieldset style={{ border: 'none', padding: 0, margin: 0 }}>
            <legend style={{ fontWeight: 700, fontSize: '0.88rem', marginBottom: '0.45rem' }}>
              Metode Pembayaran
            </legend>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(2, minmax(0, 1fr))', gap: '0.5rem' }}>
              {PAYMENT_METHODS.map((method) => {
                const active = paymentMethod === method;
                return (
                  <button
                    key={method}
                    type="button"
                    className="btn"
                    aria-pressed={active}
                    onClick={() => {
                      setPaymentMethod(method);
                      if (method !== 'Tunai') setPaidAmountInput(String(grandTotal));
                    }}
                    style={
                      active
                        ? {
                            borderColor: 'var(--accent)',
                            backgroundColor: 'var(--accent-soft)',
                            color: 'var(--accent)',
                          }
                        : undefined
                    }
                  >
                    {paymentIcon(method)}
                    {method}
                  </button>
                );
              })}
            </div>
          </fieldset>

          {paymentMethod === 'Tunai' ? (
            <div className="field">
              <label htmlFor="paid-amount">Uang Diterima (Rp)</label>
              <input
                id="paid-amount"
                type="text"
                inputMode="numeric"
                required
                value={paidAmountInput}
                onChange={(e) => {
                  setPaidAmountInput(e.target.value.replace(/\D/g, ''));
                  setCheckoutError('');
                }}
              />
              <div style={{ display: 'flex', gap: '0.4rem', flexWrap: 'wrap', marginTop: '0.35rem' }}>
                {quickCashValues.map((val) => (
                  <button
                    key={val}
                    type="button"
                    className="btn btn-sm"
                    onClick={() => setPaidAmountInput(String(val))}
                  >
                    {val === grandTotal ? 'Uang Pas' : formatRupiah(val)}
                  </button>
                ))}
              </div>
              <div
                style={{
                  marginTop: '0.4rem',
                  display: 'flex',
                  justifyContent: 'space-between',
                  fontWeight: 700,
                }}
              >
                <span>Kembalian</span>
                <span
                  className="tabular-nums"
                  style={{ color: parsedPaid >= grandTotal ? 'var(--success)' : 'var(--danger)' }}
                >
                  {parsedPaid >= grandTotal
                    ? formatRupiah(computedChange)
                    : `Kurang ${formatRupiah(grandTotal - parsedPaid)}`}
                </span>
              </div>
            </div>
          ) : null}

          <div className="form-grid">
            <div className="field">
              <label htmlFor="checkout-phone">No. HP / WhatsApp Pembeli (opsional)</label>
              <input
                id="checkout-phone"
                type="tel"
                value={customerPhone}
                onChange={(e) => setCustomerPhone(e.target.value)}
                placeholder="08xx-xxxx-xxxx"
              />
            </div>
            <div className="field">
              <label htmlFor="checkout-note">Catatan Transaksi (opsional)</label>
              <input
                id="checkout-note"
                type="text"
                value={checkoutNote}
                onChange={(e) => setCheckoutNote(e.target.value)}
                placeholder="Mis. promo member, bungkus kado"
              />
            </div>
          </div>

          {checkoutError ? (
            <div role="alert" className="field-error">
              {checkoutError}
            </div>
          ) : null}

          <div className="dialog-footer" style={{ paddingInline: 0, paddingBottom: 0 }}>
            <button type="button" className="btn" onClick={() => setCheckoutOpen(false)}>
              Batal
            </button>
            <button type="submit" className="btn btn-primary">
              Selesaikan & Buat Struk
            </button>
          </div>
        </form>
      </Modal>

      {/* Modal Pesanan Tertahan */}
      <Modal
        open={heldModalOpen}
        onClose={() => setHeldModalOpen(false)}
        title="Daftar Pesanan Tertahan"
      >
        {heldOrders.length === 0 ? (
          <p style={{ margin: 0, color: 'var(--text-secondary)' }}>
            Tidak ada pesanan yang ditahan.
          </p>
        ) : (
          <div style={{ display: 'flex', flexDirection: 'column', gap: '0.65rem' }}>
            {heldOrders.map((order) => (
              <div
                key={order.id}
                className="card"
                style={{
                  padding: '0.8rem',
                  display: 'flex',
                  justifyContent: 'space-between',
                  alignItems: 'center',
                  gap: '0.75rem',
                  flexWrap: 'wrap',
                }}
              >
                <div>
                  <div style={{ fontWeight: 700 }}>{order.label}</div>
                  <div style={{ fontSize: '0.8rem', color: 'var(--text-secondary)' }}>
                    {order.items.reduce((s, i) => s + i.qty, 0)} pasang &bull;{' '}
                    {formatDateTime(order.savedAt)}
                  </div>
                </div>
                <div style={{ display: 'flex', gap: '0.45rem' }}>
                  <button
                    type="button"
                    className="btn btn-sm btn-danger"
                    onClick={() => onRemoveHeldOrder(order.id)}
                  >
                    Hapus
                  </button>
                  <button
                    type="button"
                    className="btn btn-sm btn-primary"
                    onClick={() => handleResumeHeldOrder(order)}
                  >
                    Lanjutkan
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </Modal>

      {/* Modal Struk Setelah Pembayaran */}
      <Modal
        open={Boolean(completedTrx)}
        onClose={() => setCompletedTrx(null)}
        title={completedTrx ? `Struk Pembayaran — ${completedTrx.invoiceNo}` : 'Struk'}
        footer={
          completedTrx ? (
            <>
              <button
                type="button"
                className="btn"
                onClick={() => handleCopyWa(completedTrx)}
              >
                <Copy size={16} aria-hidden="true" />
                Salin Teks WA
              </button>
              <button
                type="button"
                className="btn btn-primary"
                onClick={() => onPrintTransaction(completedTrx)}
              >
                <Printer size={16} aria-hidden="true" />
                Cetak Struk
              </button>
              <button
                type="button"
                className="btn"
                onClick={() => setCompletedTrx(null)}
              >
                Transaksi Baru
              </button>
            </>
          ) : null
        }
      >
        {completedTrx ? (
          <ReceiptView transaction={completedTrx} settings={settings} />
        ) : null}
      </Modal>
    </div>
  );
}

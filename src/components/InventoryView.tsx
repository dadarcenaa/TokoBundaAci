import { useMemo, useState, type FormEvent } from 'react';
import {
  AlertTriangle,
  ArrowUpDown,
  Edit3,
  Plus,
  Search,
  Trash2,
} from 'lucide-react';
import {
  PRODUCT_CATEGORIES,
  type Product,
  type ProductCategory,
  type SizeStockMap,
  type StockAdjustment,
  type StoreSettings,
} from '../types';
import {
  formatDateTime,
  formatNumber,
  formatRupiah,
  getTotalProductStock,
  sortSizes,
} from '../utils/format';
import { Modal } from './Modal';

interface InventoryViewProps {
  products: Product[];
  adjustments: StockAdjustment[];
  settings: StoreSettings;
  onUpsertProduct: (
    draft: Omit<Product, 'id' | 'createdAt' | 'updatedAt'> & { id?: string }
  ) => Promise<{ ok: true } | { ok: false; error: string }>;
  onDeleteProduct: (productId: string) => Promise<void>;
  onClearSampleProducts: () => Promise<void>;
  onAdjustStock: (
    productId: string,
    size: string,
    delta: number,
    reason: string
  ) => Promise<void>;
  onNotify: (msg: string) => void;
}

const SIZE_PRESETS: Record<string, string[]> = {
  'Sekolah (29–35)': ['29', '30', '31', '32', '33', '34', '35'],
  'Wanita (36–40)': ['36', '37', '38', '39', '40'],
  'Pria (39–43)': ['39', '40', '41', '42', '43'],
  'All Size': ['All Size'],
};

interface ProductFormState {
  id?: string;
  sku: string;
  name: string;
  brand: string;
  category: ProductCategory;
  color: string;
  costPrice: string;
  sellPrice: string;
  sizes: SizeStockMap;
}

const emptyForm = (): ProductFormState => ({
  sku: '',
  name: '',
  brand: '',
  category: 'Sepatu Sekolah',
  color: '',
  costPrice: '',
  sellPrice: '',
  sizes: { '36': 2, '37': 3, '38': 3, '39': 2, '40': 2 },
});

export function InventoryView({
  products,
  adjustments,
  settings,
  onUpsertProduct,
  onDeleteProduct,
  onClearSampleProducts,
  onAdjustStock,
  onNotify,
}: InventoryViewProps) {
  const [searchQuery, setSearchQuery] = useState('');
  const [categoryFilter, setCategoryFilter] = useState<'Semua' | ProductCategory>('Semua');
  const [stockFilter, setStockFilter] = useState<'Semua' | 'Menipis' | 'Habis'>('Semua');

  const [formModalOpen, setFormModalOpen] = useState(false);
  const [formState, setFormState] = useState<ProductFormState>(emptyForm);
  const [newSizeLabel, setNewSizeLabel] = useState('');
  const [formError, setFormError] = useState('');

  const [adjustTarget, setAdjustTarget] = useState<Product | null>(null);
  const [adjustSize, setAdjustSize] = useState('');
  const [adjustDelta, setAdjustDelta] = useState('1');
  const [adjustReason, setAdjustReason] = useState('Restok Supplier');

  const [deleteTarget, setDeleteTarget] = useState<Product | null>(null);
  const [clearAllOpen, setClearAllOpen] = useState(false);

  const summary = useMemo(() => {
    let totalPairs = 0;
    let totalCostValue = 0;
    let lowStockProducts = 0;

    for (const p of products) {
      const qty = getTotalProductStock(p.sizes);
      totalPairs += qty;
      totalCostValue += qty * p.costPrice;
      const hasLow = Object.values(p.sizes).some(
        (s) => s <= settings.lowStockThreshold
      );
      if (hasLow || qty === 0) lowStockProducts += 1;
    }

    return {
      modelCount: products.length,
      totalPairs,
      totalCostValue,
      lowStockProducts,
    };
  }, [products, settings.lowStockThreshold]);

  const filteredProducts = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return products.filter((p) => {
      if (categoryFilter !== 'Semua' && p.category !== categoryFilter) return false;
      const total = getTotalProductStock(p.sizes);
      if (stockFilter === 'Habis' && total > 0) return false;
      if (
        stockFilter === 'Menipis' &&
        !Object.values(p.sizes).some((s) => s > 0 && s <= settings.lowStockThreshold)
      ) {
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
  }, [products, searchQuery, categoryFilter, stockFilter, settings.lowStockThreshold]);

  const openCreateModal = () => {
    setFormState(emptyForm());
    setNewSizeLabel('');
    setFormError('');
    setFormModalOpen(true);
  };

  const openEditModal = (product: Product) => {
    setFormState({
      id: product.id,
      sku: product.sku,
      name: product.name,
      brand: product.brand,
      category: product.category,
      color: product.color,
      costPrice: String(product.costPrice),
      sellPrice: String(product.sellPrice),
      sizes: { ...product.sizes },
    });
    setNewSizeLabel('');
    setFormError('');
    setFormModalOpen(true);
  };

  const applySizePreset = (presetKeys: string[]) => {
    const next: SizeStockMap = {};
    for (const k of presetKeys) {
      next[k] = formState.sizes[k] ?? 0;
    }
    setFormState((prev) => ({ ...prev, sizes: next }));
  };

  const addCustomSize = () => {
    const clean = newSizeLabel.trim();
    if (!clean) return;
    if (Object.prototype.hasOwnProperty.call(formState.sizes, clean)) {
      setNewSizeLabel('');
      return;
    }
    setFormState((prev) => ({
      ...prev,
      sizes: { ...prev.sizes, [clean]: 0 },
    }));
    setNewSizeLabel('');
  };

  const removeSizeKey = (sizeKey: string) => {
    setFormState((prev) => {
      const next = { ...prev.sizes };
      delete next[sizeKey];
      return { ...prev, sizes: next };
    });
  };

  const handleSaveProduct = async (e: FormEvent) => {
    e.preventDefault();
    setFormError('');
    const sku = formState.sku.trim().toUpperCase();
    const name = formState.name.trim();
    const cost = Number(formState.costPrice.replace(/\D/g, '')) || 0;
    const sell = Number(formState.sellPrice.replace(/\D/g, '')) || 0;

    if (!sku || !name) {
      setFormError('SKU dan Nama Produk wajib diisi.');
      return;
    }
    if (sell <= 0) {
      setFormError('Harga jual harus lebih dari Rp 0.');
      return;
    }
    if (Object.keys(formState.sizes).length === 0) {
      setFormError('Minimal harus ada 1 ukuran produk.');
      return;
    }

    const res = await onUpsertProduct({
      id: formState.id,
      sku,
      name,
      brand: formState.brand.trim() || 'Bunda Aci Collection',
      category: formState.category,
      color: formState.color.trim() || '-',
      costPrice: cost,
      sellPrice: sell,
      sizes: formState.sizes,
    });

    if (!res.ok) {
      setFormError(res.error);
      return;
    }

    setFormModalOpen(false);
    onNotify(
      formState.id
        ? `Produk "${name}" berhasil diperbarui.`
        : `Produk "${name}" berhasil ditambahkan.`
    );
  };

  const openAdjustModal = (product: Product) => {
    const keys = sortSizes(Object.keys(product.sizes));
    setAdjustTarget(product);
    setAdjustSize(keys[0] ?? 'All Size');
    setAdjustDelta('2');
    setAdjustReason('Restok Supplier');
  };

  const handleConfirmAdjust = async (e: FormEvent) => {
    e.preventDefault();
    if (!adjustTarget || !adjustSize) return;
    const delta = parseInt(adjustDelta, 10);
    if (Number.isNaN(delta) || delta === 0) return;

    await onAdjustStock(adjustTarget.id, adjustSize, delta, adjustReason);
    onNotify(
      `Stok ${adjustTarget.name} ukuran ${adjustSize} disesuaikan (${delta > 0 ? `+${delta}` : delta}).`
    );
    setAdjustTarget(null);
  };

  return (
    <div>
      <div className="section-header">
        <div>
          <h1 className="section-title">Stok &amp; Katalog Produk</h1>
          <p style={{ margin: '0.2rem 0 0', color: 'var(--text-secondary)', fontSize: '0.9rem' }}>
            Kelola model sepatu/sendal, harga modal, harga jual, dan stok tiap ukuran.
          </p>
        </div>
        <div style={{ display: 'flex', gap: '0.5rem', flexWrap: 'wrap' }}>
          {products.length > 0 ? (
            <button
              type="button"
              className="btn"
              onClick={() => setClearAllOpen(true)}
            >
              Kosongkan Katalog Contoh
            </button>
          ) : null}
          <button type="button" className="btn btn-primary" onClick={openCreateModal}>
            <Plus size={18} aria-hidden="true" />
            Tambah Produk Baru
          </button>
        </div>
      </div>

      {/* KPI Ringkasan Stok */}
      <div className="kpi-grid">
        <div className="card kpi-card">
          <span className="kpi-label">Total Model Produk</span>
          <span className="kpi-value tabular-nums">{formatNumber(summary.modelCount)}</span>
          <span className="kpi-sub">Sepatu, sendal &amp; aksesoris</span>
        </div>
        <div className="card kpi-card">
          <span className="kpi-label">Total Stok Fisik</span>
          <span className="kpi-value tabular-nums">{formatNumber(summary.totalPairs)} psg</span>
          <span className="kpi-sub">Siap dijual di rak toko</span>
        </div>
        <div className="card kpi-card">
          <span className="kpi-label">Nilai Modal Persediaan</span>
          <span className="kpi-value tabular-nums">{formatRupiah(summary.totalCostValue)}</span>
          <span className="kpi-sub">Berdasarkan harga modal</span>
        </div>
        <div className="card kpi-card">
          <span className="kpi-label">Perlu Restok / Ukuran Menipis</span>
          <span
            className="kpi-value tabular-nums"
            style={{ color: summary.lowStockProducts > 0 ? 'var(--warning)' : 'var(--success)' }}
          >
            {summary.lowStockProducts} model
          </span>
          <span className="kpi-sub">Ukuran tersisa &le; {settings.lowStockThreshold} psg</span>
        </div>
      </div>

      {/* Filter Bar */}
      <div className="card" style={{ padding: '0.9rem', marginBottom: '1rem' }}>
        <div className="search-row">
          <div className="search-input-wrap">
            <Search size={18} className="search-input-icon" aria-hidden="true" />
            <label htmlFor="inv-search" className="visually-hidden">
              Cari produk di inventori
            </label>
            <input
              id="inv-search"
              type="search"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Cari SKU, nama sepatu/sendal, merek, atau warna..."
            />
          </div>

          <label htmlFor="inv-cat" className="visually-hidden">
            Filter kategori
          </label>
          <select
            id="inv-cat"
            value={categoryFilter}
            onChange={(e) =>
              setCategoryFilter(e.target.value as 'Semua' | ProductCategory)
            }
          >
            <option value="Semua">Semua Kategori</option>
            {PRODUCT_CATEGORIES.map((c) => (
              <option key={c} value={c}>
                {c}
              </option>
            ))}
          </select>

          <label htmlFor="inv-stock-filter" className="visually-hidden">
            Filter status stok
          </label>
          <select
            id="inv-stock-filter"
            value={stockFilter}
            onChange={(e) =>
              setStockFilter(e.target.value as 'Semua' | 'Menipis' | 'Habis')
            }
          >
            <option value="Semua">Semua Status Stok</option>
            <option value="Menipis">Ada Ukuran Menipis</option>
            <option value="Habis">Total Stok Habis</option>
          </select>
        </div>
      </div>

      {/* Tabel Produk Responsif */}
      <div
        tabIndex={0}
        role="region"
        aria-labelledby="inv-table-caption"
        className="table-wrapper"
      >
        <table className="data-table">
          <caption id="inv-table-caption">
            Daftar Stok Sepatu &amp; Sendal ({filteredProducts.length} produk)
          </caption>
          <thead>
            <tr>
              <th scope="col">SKU &amp; Nama Produk</th>
              <th scope="col">Kategori</th>
              <th scope="col">Harga Modal</th>
              <th scope="col">Harga Jual</th>
              <th scope="col">Rincian Stok per Ukuran</th>
              <th scope="col">Total</th>
              <th scope="col">Aksi</th>
            </tr>
          </thead>
          <tbody>
            {filteredProducts.length === 0 ? (
              <tr>
                <td colSpan={7} style={{ textAlign: 'center', padding: '2rem' }}>
                  Tidak ada produk yang cocok dengan filter.
                </td>
              </tr>
            ) : (
              filteredProducts.map((p) => {
                const total = getTotalProductStock(p.sizes);
                const sorted = sortSizes(Object.keys(p.sizes));
                const margin = p.sellPrice - p.costPrice;
                return (
                  <tr key={p.id}>
                    <th scope="row">
                      <div style={{ fontWeight: 800 }}>{p.name}</div>
                      <div style={{ fontSize: '0.8rem', color: 'var(--text-secondary)', fontWeight: 500 }}>
                        {p.sku} &bull; {p.brand} &bull; {p.color}
                      </div>
                    </th>
                    <td data-label="Kategori">
                      <span className="badge badge-neutral">{p.category}</span>
                    </td>
                    <td data-label="Harga Modal" className="tabular-nums">
                      {formatRupiah(p.costPrice)}
                    </td>
                    <td data-label="Harga Jual" className="tabular-nums">
                      <strong>{formatRupiah(p.sellPrice)}</strong>
                      <div style={{ fontSize: '0.75rem', color: 'var(--success)' }}>
                        Laba {formatRupiah(margin)}
                      </div>
                    </td>
                    <td data-label="Stok Ukuran">
                      <div className="product-sizes-preview">
                        {sorted.map((size) => {
                          const qty = p.sizes[size] ?? 0;
                          const cls =
                            qty === 0
                              ? 'size-chip empty'
                              : qty <= settings.lowStockThreshold
                                ? 'size-chip low'
                                : 'size-chip';
                          return (
                            <span key={size} className={cls}>
                              {size}: {qty}
                            </span>
                          );
                        })}
                      </div>
                    </td>
                    <td data-label="Total Stok" className="tabular-nums">
                      <span
                        className={`badge ${
                          total === 0
                            ? 'badge-danger'
                            : total <= settings.lowStockThreshold * 2
                              ? 'badge-warning'
                              : 'badge-success'
                        }`}
                      >
                        {total} psg
                      </span>
                    </td>
                    <td data-label="Aksi">
                      <div style={{ display: 'flex', gap: '0.35rem', flexWrap: 'wrap' }}>
                        <button
                          type="button"
                          className="btn btn-sm"
                          onClick={() => openAdjustModal(p)}
                          aria-label={`Sesuaikan stok ${p.name}`}
                        >
                          <ArrowUpDown size={14} aria-hidden="true" />
                          Stok
                        </button>
                        <button
                          type="button"
                          className="btn btn-sm"
                          onClick={() => openEditModal(p)}
                          aria-label={`Edit ${p.name}`}
                        >
                          <Edit3 size={14} aria-hidden="true" />
                          Edit
                        </button>
                        <button
                          type="button"
                          className="btn btn-sm btn-ghost"
                          onClick={() => setDeleteTarget(p)}
                          aria-label={`Hapus ${p.name}`}
                          style={{ color: 'var(--danger)' }}
                        >
                          <Trash2 size={14} aria-hidden="true" />
                        </button>
                      </div>
                    </td>
                  </tr>
                );
              })
            )}
          </tbody>
        </table>
      </div>

      {/* Riwayat Penyesuaian Stok Terbaru */}
      {adjustments.length > 0 ? (
        <section style={{ marginTop: '1.25rem' }} aria-label="Log penyesuaian stok">
          <h2 style={{ fontSize: '1.05rem', marginBottom: '0.6rem' }}>
            Riwayat Penyesuaian Stok Terakhir
          </h2>
          <div className="card" style={{ padding: '0.75rem 1rem' }}>
            <ul style={{ margin: 0, paddingLeft: '1.1rem', display: 'flex', flexDirection: 'column', gap: '0.35rem', fontSize: '0.88rem' }}>
              {adjustments.slice(0, 8).map((log) => (
                <li key={log.id}>
                  <strong>{log.productName}</strong> (Uk. {log.size}):{' '}
                  <span
                    style={{
                      fontWeight: 700,
                      color: log.delta > 0 ? 'var(--success)' : 'var(--danger)',
                    }}
                  >
                    {log.delta > 0 ? `+${log.delta}` : log.delta} psg
                  </span>{' '}
                  ({log.previousStock} &rarr; {log.newStock}) &mdash; {log.reason}{' '}
                  <span style={{ color: 'var(--text-muted)' }}>
                    ({formatDateTime(log.createdAt)})
                  </span>
                </li>
              ))}
            </ul>
          </div>
        </section>
      ) : null}

      {/* Modal Tambah / Edit Produk */}
      <Modal
        open={formModalOpen}
        onClose={() => setFormModalOpen(false)}
        title={formState.id ? 'Edit Produk Sepatu / Sendal' : 'Tambah Produk Baru'}
        wide
      >
        <form onSubmit={handleSaveProduct} style={{ display: 'flex', flexDirection: 'column', gap: '0.9rem' }}>
          <div className="form-grid">
            <div className="field">
              <label htmlFor="prod-sku">Kode SKU *</label>
              <input
                id="prod-sku"
                type="text"
                required
                value={formState.sku}
                onChange={(e) => setFormState((p) => ({ ...p, sku: e.target.value }))}
                placeholder="Mis. SPT-W03"
                autoCorrect="off"
                autoCapitalize="characters"
                spellCheck={false}
              />
            </div>
            <div className="field">
              <label htmlFor="prod-cat">Kategori *</label>
              <select
                id="prod-cat"
                value={formState.category}
                onChange={(e) =>
                  setFormState((p) => ({
                    ...p,
                    category: e.target.value as ProductCategory,
                  }))
                }
              >
                {PRODUCT_CATEGORIES.map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="field">
            <label htmlFor="prod-name">Nama Model Sepatu / Sendal *</label>
            <input
              id="prod-name"
              type="text"
              required
              value={formState.name}
              onChange={(e) => setFormState((p) => ({ ...p, name: e.target.value }))}
              placeholder="Mis. Sendal Wedges Mutiara Elegan"
            />
          </div>

          <div className="form-grid">
            <div className="field">
              <label htmlFor="prod-brand">Merek / Koleksi</label>
              <input
                id="prod-brand"
                type="text"
                value={formState.brand}
                onChange={(e) => setFormState((p) => ({ ...p, brand: e.target.value }))}
                placeholder="Mis. Carvil / Bunda Aci Collection"
              />
            </div>
            <div className="field">
              <label htmlFor="prod-color">Warna / Varian</label>
              <input
                id="prod-color"
                type="text"
                value={formState.color}
                onChange={(e) => setFormState((p) => ({ ...p, color: e.target.value }))}
                placeholder="Mis. Coklat Tan / Hitam"
              />
            </div>
          </div>

          <div className="form-grid">
            <div className="field">
              <label htmlFor="prod-cost">Harga Modal (Rp)</label>
              <input
                id="prod-cost"
                type="text"
                inputMode="numeric"
                value={formState.costPrice}
                onChange={(e) =>
                  setFormState((p) => ({
                    ...p,
                    costPrice: e.target.value.replace(/\D/g, ''),
                  }))
                }
                placeholder="0"
              />
            </div>
            <div className="field">
              <label htmlFor="prod-sell">Harga Jual (Rp) *</label>
              <input
                id="prod-sell"
                type="text"
                inputMode="numeric"
                required
                value={formState.sellPrice}
                onChange={(e) =>
                  setFormState((p) => ({
                    ...p,
                    sellPrice: e.target.value.replace(/\D/g, ''),
                  }))
                }
                placeholder="0"
              />
            </div>
          </div>

          <fieldset
            style={{
              border: '1px solid var(--border-color)',
              borderRadius: 'var(--radius-md)',
              padding: '0.85rem',
            }}
          >
            <legend style={{ fontWeight: 700, paddingInline: '0.4rem', fontSize: '0.9rem' }}>
              Ukuran &amp; Jumlah Stok (Pasang)
            </legend>

            <div style={{ display: 'flex', gap: '0.4rem', flexWrap: 'wrap', marginBottom: '0.75rem' }}>
              <span style={{ fontSize: '0.8rem', color: 'var(--text-secondary)', alignSelf: 'center' }}>
                Template ukuran:
              </span>
              {Object.entries(SIZE_PRESETS).map(([label, keys]) => (
                <button
                  key={label}
                  type="button"
                  className="btn btn-sm"
                  onClick={() => applySizePreset(keys)}
                >
                  {label}
                </button>
              ))}
            </div>

            <div
              style={{
                display: 'grid',
                gridTemplateColumns: 'repeat(auto-fill, minmax(110px, 1fr))',
                gap: '0.5rem',
                marginBottom: '0.75rem',
              }}
            >
              {sortSizes(Object.keys(formState.sizes)).map((sizeKey) => (
                <div
                  key={sizeKey}
                  style={{
                    border: '1px solid var(--border-color)',
                    borderRadius: 'var(--radius-sm)',
                    padding: '0.45rem',
                    backgroundColor: 'var(--bg-subtle)',
                  }}
                >
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '0.25rem' }}>
                    <label htmlFor={`sz-${sizeKey}`} style={{ fontWeight: 800, fontSize: '0.85rem' }}>
                      Uk. {sizeKey}
                    </label>
                    <button
                      type="button"
                      onClick={() => removeSizeKey(sizeKey)}
                      aria-label={`Hapus ukuran ${sizeKey}`}
                      style={{
                        border: 'none',
                        background: 'transparent',
                        color: 'var(--danger)',
                        fontWeight: 700,
                        padding: '0 0.25rem',
                      }}
                    >
                      &times;
                    </button>
                  </div>
                  <input
                    id={`sz-${sizeKey}`}
                    type="text"
                    inputMode="numeric"
                    value={formState.sizes[sizeKey]}
                    onChange={(e) => {
                      const val = Number(e.target.value.replace(/\D/g, '')) || 0;
                      setFormState((p) => ({
                        ...p,
                        sizes: { ...p.sizes, [sizeKey]: val },
                      }));
                    }}
                    style={{ width: '100%', minHeight: '36px', padding: '0.25rem 0.45rem' }}
                  />
                </div>
              ))}
            </div>

            <div style={{ display: 'flex', gap: '0.45rem', alignItems: 'center' }}>
              <label htmlFor="new-size-input" className="visually-hidden">
                Tambah ukuran custom
              </label>
              <input
                id="new-size-input"
                type="text"
                value={newSizeLabel}
                onChange={(e) => setNewSizeLabel(e.target.value)}
                placeholder="Ukuran lain (mis. 44 atau XL)"
                style={{ minHeight: '38px', flex: 1 }}
              />
              <button type="button" className="btn btn-sm" onClick={addCustomSize}>
                + Ukuran
              </button>
            </div>
          </fieldset>

          {formError ? (
            <div role="alert" className="field-error">
              {formError}
            </div>
          ) : null}

          <div className="dialog-footer" style={{ paddingInline: 0, paddingBottom: 0 }}>
            <button type="button" className="btn" onClick={() => setFormModalOpen(false)}>
              Batal
            </button>
            <button type="submit" className="btn btn-primary">
              Simpan Produk
            </button>
          </div>
        </form>
      </Modal>

      {/* Modal Penyesuaian Stok Cepat */}
      <Modal
        open={Boolean(adjustTarget)}
        onClose={() => setAdjustTarget(null)}
        title={adjustTarget ? `Sesuaikan Stok — ${adjustTarget.name}` : 'Sesuaikan Stok'}
      >
        {adjustTarget ? (
          <form onSubmit={handleConfirmAdjust} style={{ display: 'flex', flexDirection: 'column', gap: '0.85rem' }}>
            <div className="field">
              <label htmlFor="adj-size">Pilih Ukuran</label>
              <select
                id="adj-size"
                value={adjustSize}
                onChange={(e) => setAdjustSize(e.target.value)}
              >
                {sortSizes(Object.keys(adjustTarget.sizes)).map((s) => (
                  <option key={s} value={s}>
                    Ukuran {s} (Stok saat ini: {adjustTarget.sizes[s] ?? 0} psg)
                  </option>
                ))}
              </select>
            </div>

            <div className="field">
              <label htmlFor="adj-delta">
                Perubahan Jumlah (gunakan angka negatif untuk mengurangi, mis. -1)
              </label>
              <input
                id="adj-delta"
                type="number"
                required
                value={adjustDelta}
                onChange={(e) => setAdjustDelta(e.target.value)}
              />
            </div>

            <div className="field">
              <label htmlFor="adj-reason">Alasan Penyesuaian</label>
              <select
                id="adj-reason"
                value={adjustReason}
                onChange={(e) => setAdjustReason(e.target.value)}
              >
                <option value="Restok Supplier">Restok dari Supplier</option>
                <option value="Stok Opname">Hasil Hitung Ulang (Opname)</option>
                <option value="Barang Rusak/Cacat">Barang Rusak / Cacat</option>
                <option value="Lainnya">Lainnya</option>
              </select>
            </div>

            <div className="dialog-footer" style={{ paddingInline: 0, paddingBottom: 0 }}>
              <button type="button" className="btn" onClick={() => setAdjustTarget(null)}>
                Batal
              </button>
              <button type="submit" className="btn btn-primary">
                Simpan Stok
              </button>
            </div>
          </form>
        ) : null}
      </Modal>

      {/* Modal Konfirmasi Hapus Produk */}
      <Modal
        open={Boolean(deleteTarget)}
        onClose={() => setDeleteTarget(null)}
        title="Hapus Produk?"
      >
        {deleteTarget ? (
          <>
            <div style={{ display: 'flex', gap: '0.75rem', alignItems: 'flex-start' }}>
              <AlertTriangle size={24} style={{ color: 'var(--danger)', flexShrink: 0 }} aria-hidden="true" />
              <p style={{ margin: 0 }}>
                Apakah Anda yakin ingin menghapus <strong>{deleteTarget.name}</strong> ({deleteTarget.sku}) dari katalog?
                Riwayat transaksi lama tetap tersimpan aman.
              </p>
            </div>
            <div className="dialog-footer" style={{ paddingInline: 0, paddingBottom: 0 }}>
              <button type="button" className="btn" autoFocus onClick={() => setDeleteTarget(null)}>
                Batal
              </button>
              <button
                type="button"
                className="btn btn-danger"
                onClick={async () => {
                  await onDeleteProduct(deleteTarget.id);
                  onNotify(`Produk "${deleteTarget.name}" dihapus.`);
                  setDeleteTarget(null);
                }}
              >
                Hapus Produk
              </button>
            </div>
          </>
        ) : null}
      </Modal>

      {/* Modal Kosongkan Katalog Contoh */}
      <Modal
        open={clearAllOpen}
        onClose={() => setClearAllOpen(false)}
        title="Kosongkan Daftar Produk?"
      >
        <p style={{ margin: 0 }}>
          Gunakan ini jika Anda sudah siap memasukkan daftar sepatu &amp; sendal asli milik Toko Bunda Aci dan ingin menghapus semua produk contoh.
          Riwayat transaksi sebelumnya tetap aman di database.
        </p>
        <div className="dialog-footer" style={{ paddingInline: 0, paddingBottom: 0 }}>
          <button type="button" className="btn" autoFocus onClick={() => setClearAllOpen(false)}>
            Batal
          </button>
          <button
            type="button"
            className="btn btn-danger"
            onClick={async () => {
              await onClearSampleProducts();
              setClearAllOpen(false);
              onNotify('Semua produk di katalog telah dikosongkan.');
            }}
          >
            Kosongkan Produk
          </button>
        </div>
      </Modal>
    </div>
  );
}

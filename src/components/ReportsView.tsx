import { useMemo, useState } from 'react';
import { Download } from 'lucide-react';
import {
  PAYMENT_METHODS,
  type CashExpense,
  type PaymentMethod,
  type Product,
  type StoreSettings,
  type Transaction,
} from '../types';
import {
  formatNumber,
  formatRupiah,
  getLocalDateKey,
  sortSizes,
} from '../utils/format';

interface ReportsViewProps {
  transactions: Transaction[];
  cashExpenses: CashExpense[];
  products: Product[];
  settings: StoreSettings;
  onNotify: (msg: string) => void;
}

type PeriodFilter = 'today' | '7days' | '30days' | 'all';

export function ReportsView({
  transactions,
  cashExpenses,
  products,
  settings,
  onNotify,
}: ReportsViewProps) {
  const [period, setPeriod] = useState<PeriodFilter>('7days');

  const activeTransactions = useMemo(() => {
    const valid = transactions.filter((t) => t.status !== 'Retur');
    if (period === 'all') return valid;

    const now = new Date();
    const todayKey = getLocalDateKey(now.toISOString());
    if (period === 'today') {
      return valid.filter((t) => getLocalDateKey(t.createdAt) === todayKey);
    }

    const days = period === '7days' ? 7 : 30;
    const cutoff = new Date(now.getTime() - days * 24 * 3600 * 1000);
    return valid.filter((t) => new Date(t.createdAt) >= cutoff);
  }, [transactions, period]);

  const activeExpenses = useMemo(() => {
    if (period === 'all') return cashExpenses;
    const now = new Date();
    const todayKey = getLocalDateKey(now.toISOString());
    if (period === 'today') {
      return cashExpenses.filter((e) => getLocalDateKey(e.createdAt) === todayKey);
    }
    const days = period === '7days' ? 7 : 30;
    const cutoff = new Date(now.getTime() - days * 24 * 3600 * 1000);
    return cashExpenses.filter((e) => new Date(e.createdAt) >= cutoff);
  }, [cashExpenses, period]);

  const metrics = useMemo(() => {
    let omzet = 0;
    let totalCost = 0;
    let pairsSold = 0;
    const byPayment: Record<PaymentMethod, { count: number; total: number }> = {
      Tunai: { count: 0, total: 0 },
      QRIS: { count: 0, total: 0 },
      'Transfer Bank': { count: 0, total: 0 },
      'Kartu Debit': { count: 0, total: 0 },
    };

    const productSales = new Map<
      string,
      { name: string; sku: string; qty: number; revenue: number; profit: number }
    >();

    for (const trx of activeTransactions) {
      omzet += trx.total;
      byPayment[trx.paymentMethod].count += 1;
      byPayment[trx.paymentMethod].total += trx.total;

      for (const item of trx.items) {
        pairsSold += item.qty;
        const itemCost = item.costPrice * item.qty;
        totalCost += itemCost;

        const existing = productSales.get(item.productId);
        if (existing) {
          existing.qty += item.qty;
          existing.revenue += item.subtotal;
          existing.profit += item.subtotal - itemCost;
        } else {
          productSales.set(item.productId, {
            name: item.name,
            sku: item.sku,
            qty: item.qty,
            revenue: item.subtotal,
            profit: item.subtotal - itemCost,
          });
        }
      }
    }

    const estimatedProfit = omzet - totalCost;
    const totalExpenses = activeExpenses.reduce((sum, e) => sum + e.amount, 0);
    const remainingSalesBalance = omzet - totalExpenses;
    const topProducts = Array.from(productSales.values()).sort(
      (a, b) => b.qty - a.qty
    );

    return {
      trxCount: activeTransactions.length,
      omzet,
      estimatedProfit,
      totalExpenses,
      remainingSalesBalance,
      pairsSold,
      byPayment,
      topProducts,
    };
  }, [activeTransactions, activeExpenses]);

  const lowStockAlerts = useMemo(() => {
    const list: { product: Product; lowSizes: { size: string; qty: number }[] }[] = [];
    for (const p of products) {
      const lowSizes = sortSizes(Object.keys(p.sizes))
        .map((size) => ({ size, qty: p.sizes[size] ?? 0 }))
        .filter((s) => s.qty <= settings.lowStockThreshold);
      if (lowSizes.length > 0) {
        list.push({ product: p, lowSizes });
      }
    }
    return list;
  }, [products, settings.lowStockThreshold]);

  const exportCsv = () => {
    const headers = [
      'No Nota',
      'Tanggal',
      'Pembeli',
      'Kasir',
      'Metode Pembayaran',
      'Status',
      'Subtotal',
      'Diskon Nota',
      'Total',
      'Item',
    ];
    const rows = activeTransactions.map((t) => {
      const itemSummary = t.items
        .map((i) => `${i.qty}x ${i.name} (Uk.${i.size})`)
        .join('; ');
      return [
        t.invoiceNo,
        t.createdAt,
        t.customerName,
        t.cashierName,
        t.paymentMethod,
        t.status,
        t.subtotal,
        t.orderDiscount,
        t.total,
        itemSummary,
      ]
        .map((v) => `"${String(v).replace(/"/g, '""')}"`)
        .join(',');
    });
    const csv = [headers.join(','), ...rows].join('\n');
    const blob = new Blob(['\ufeff' + csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `laporan-pos-bunda-aci-${period}.csv`;
    a.click();
    URL.revokeObjectURL(url);
    onNotify('File CSV laporan penjualan berhasil diunduh.');
  };

  return (
    <div>
      <div className="section-header">
        <div>
          <h1 className="section-title">Laporan Penjualan &amp; Laba</h1>
          <p style={{ margin: '0.2rem 0 0', color: 'var(--text-secondary)', fontSize: '0.9rem' }}>
            Rekap omzet, estimasi keuntungan bersih, metode bayar, dan produk paling laris.
          </p>
        </div>

        <div style={{ display: 'flex', gap: '0.5rem', flexWrap: 'wrap', alignItems: 'center' }}>
          <div className="category-pills" role="group" aria-label="Pilih rentang waktu laporan">
            {(
              [
                ['today', 'Hari Ini'],
                ['7days', '7 Hari'],
                ['30days', '30 Hari'],
                ['all', 'Semua'],
              ] as [PeriodFilter, string][]
            ).map(([key, label]) => (
              <button
                key={key}
                type="button"
                className="pill-btn"
                aria-pressed={period === key}
                onClick={() => setPeriod(key)}
              >
                {label}
              </button>
            ))}
          </div>

          <button type="button" className="btn" onClick={exportCsv}>
            <Download size={16} aria-hidden="true" />
            Unduh CSV
          </button>
        </div>
      </div>

      {/* KPI Cards */}
      <div className="kpi-grid">
        <div className="card kpi-card">
          <span className="kpi-label">Omzet Penjualan</span>
          <span className="kpi-value tabular-nums" style={{ color: 'var(--accent)' }}>
            {formatRupiah(metrics.omzet)}
          </span>
          <span className="kpi-sub">Dari {metrics.trxCount} transaksi aktif</span>
        </div>
        <div className="card kpi-card">
          <span className="kpi-label">Estimasi Laba Kotor</span>
          <span className="kpi-value tabular-nums" style={{ color: 'var(--success)' }}>
            {formatRupiah(metrics.estimatedProfit)}
          </span>
          <span className="kpi-sub">Omzet dikurangi harga modal</span>
        </div>
        <div className="card kpi-card">
          <span className="kpi-label">Uang Diambil / Pengeluaran</span>
          <span className="kpi-value tabular-nums" style={{ color: 'var(--danger)' }}>
            -{formatRupiah(metrics.totalExpenses)}
          </span>
          <span className="kpi-sub">Dari {activeExpenses.length} catatan pengambilan</span>
        </div>
        <div className="card kpi-card">
          <span className="kpi-label">Estimasi Sisa Saldo Penjualan</span>
          <span
            className="kpi-value tabular-nums"
            style={{
              color:
                metrics.remainingSalesBalance >= 0 ? 'var(--accent)' : 'var(--danger)',
            }}
          >
            {formatRupiah(metrics.remainingSalesBalance)}
          </span>
          <span className="kpi-sub">
            {formatNumber(metrics.pairsSold)} psg terjual &bull; Omzet - Pengeluaran
          </span>
        </div>
      </div>

      <div
        style={{
          display: 'grid',
          gridTemplateColumns: 'repeat(auto-fit, minmax(320px, 1fr))',
          gap: '1rem',
          marginBottom: '1rem',
        }}
      >
        {/* Rekap Metode Pembayaran */}
        <section className="card" style={{ padding: '1rem' }} aria-label="Rekap metode pembayaran">
          <h2 style={{ margin: '0 0 0.75rem', fontSize: '1.05rem' }}>
            Rekap per Metode Pembayaran
          </h2>
          <div style={{ display: 'flex', flexDirection: 'column', gap: '0.6rem' }}>
            {PAYMENT_METHODS.map((method) => {
              const data = metrics.byPayment[method];
              const pct = metrics.omzet > 0 ? Math.round((data.total / metrics.omzet) * 100) : 0;
              return (
                <div key={method}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '0.9rem', marginBottom: '0.2rem' }}>
                    <span>
                      <strong>{method}</strong> ({data.count} nota)
                    </span>
                    <span className="tabular-nums">
                      <strong>{formatRupiah(data.total)}</strong> ({pct}%)
                    </span>
                  </div>
                  <div
                    style={{
                      height: '8px',
                      borderRadius: '999px',
                      backgroundColor: 'var(--bg-subtle)',
                      overflow: 'hidden',
                    }}
                  >
                    <div
                      style={{
                        width: `${pct}%`,
                        height: '100%',
                        backgroundColor: 'var(--accent)',
                      }}
                    />
                  </div>
                </div>
              );
            })}
          </div>
        </section>

        {/* Produk Terlaris */}
        <section className="card" style={{ padding: '1rem' }} aria-label="Produk terlaris">
          <h2 style={{ margin: '0 0 0.75rem', fontSize: '1.05rem' }}>
            Model Terlaris
          </h2>
          {metrics.topProducts.length === 0 ? (
            <p style={{ margin: 0, color: 'var(--text-secondary)' }}>
              Belum ada penjualan pada rentang waktu ini.
            </p>
          ) : (
            <div style={{ display: 'flex', flexDirection: 'column', gap: '0.55rem' }}>
              {metrics.topProducts.slice(0, 6).map((item, idx) => (
                <div
                  key={item.sku}
                  style={{
                    display: 'flex',
                    justifyContent: 'space-between',
                    alignItems: 'center',
                    gap: '0.5rem',
                    paddingBottom: '0.45rem',
                    borderBottom: '1px dashed var(--border-color)',
                  }}
                >
                  <div>
                    <div style={{ fontWeight: 700, fontSize: '0.9rem' }}>
                      {idx + 1}. {item.name}
                    </div>
                    <div style={{ fontSize: '0.78rem', color: 'var(--text-secondary)' }}>
                      {item.sku} &bull; Terjual {item.qty} psg
                    </div>
                  </div>
                  <div style={{ textAlign: 'right' }}>
                    <div className="tabular-nums" style={{ fontWeight: 700 }}>
                      {formatRupiah(item.revenue)}
                    </div>
                    <div className="tabular-nums" style={{ fontSize: '0.75rem', color: 'var(--success)' }}>
                      Laba {formatRupiah(item.profit)}
                    </div>
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>
      </div>

      {/* Peringatan Ukuran Menipis */}
      <section aria-label="Daftar ukuran stok menipis">
        <div
          tabIndex={0}
          role="region"
          aria-labelledby="low-stock-caption"
          className="table-wrapper"
        >
          <table className="data-table">
            <caption id="low-stock-caption">
              Daftar Ukuran Menipis / Habis (&le; {settings.lowStockThreshold} psg)
            </caption>
            <thead>
              <tr>
                <th scope="col">SKU</th>
                <th scope="col">Nama Produk</th>
                <th scope="col">Kategori</th>
                <th scope="col">Ukuran yang Perlu Restok</th>
              </tr>
            </thead>
            <tbody>
              {lowStockAlerts.length === 0 ? (
                <tr>
                  <td colSpan={4} style={{ textAlign: 'center', padding: '1.5rem' }}>
                    Semua stok ukuran dalam kondisi aman.
                  </td>
                </tr>
              ) : (
                lowStockAlerts.map(({ product, lowSizes }) => (
                  <tr key={product.id}>
                    <td data-label="SKU">{product.sku}</td>
                    <th scope="row">{product.name}</th>
                    <td data-label="Kategori">{product.category}</td>
                    <td data-label="Ukuran Menipis">
                      <div className="product-sizes-preview">
                        {lowSizes.map((s) => (
                          <span
                            key={s.size}
                            className={`badge ${s.qty === 0 ? 'badge-danger' : 'badge-warning'}`}
                          >
                            Uk. {s.size}: {s.qty === 0 ? 'Habis' : `${s.qty} psg`}
                          </span>
                        ))}
                      </div>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}

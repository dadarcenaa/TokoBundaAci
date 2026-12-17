import { useMemo, useState, type FormEvent } from 'react';
import {
  ArrowLeftRight,
  Copy,
  Eye,
  Printer,
  RotateCcw,
  Search,
} from 'lucide-react';
import type {
  Product,
  StoreSettings,
  Transaction,
  TransactionStatus,
} from '../types';
import {
  formatDateTime,
  formatRupiah,
  getLocalDateKey,
  sortSizes,
} from '../utils/format';
import { Modal } from './Modal';
import { buildWhatsAppReceiptText, ReceiptView } from './ReceiptView';

interface HistoryViewProps {
  transactions: Transaction[];
  products: Product[];
  settings: StoreSettings;
  onExchangeSize: (
    transactionId: string,
    itemIndex: number,
    newSize: string
  ) => Promise<{ ok: true } | { ok: false; error: string }>;
  onRefundTransaction: (transactionId: string, reason: string) => Promise<void>;
  onPrintTransaction: (trx: Transaction) => void;
  onNotify: (msg: string) => void;
}

export function HistoryView({
  transactions,
  products,
  settings,
  onExchangeSize,
  onRefundTransaction,
  onPrintTransaction,
  onNotify,
}: HistoryViewProps) {
  const [searchQuery, setSearchQuery] = useState('');
  const [dateFilter, setDateFilter] = useState('');
  const [statusFilter, setStatusFilter] = useState<'Semua' | TransactionStatus>('Semua');

  const [detailTrx, setDetailTrx] = useState<Transaction | null>(null);
  const [exchangeTarget, setExchangeTarget] = useState<Transaction | null>(null);
  const [exchangeItemIndex, setExchangeItemIndex] = useState(0);
  const [exchangeNewSize, setExchangeNewSize] = useState('');
  const [exchangeError, setExchangeError] = useState('');

  const [refundTarget, setRefundTarget] = useState<Transaction | null>(null);
  const [refundReason, setRefundReason] = useState('Pembeli batal / retur');

  const filteredTransactions = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return transactions.filter((trx) => {
      if (statusFilter !== 'Semua' && trx.status !== statusFilter) return false;
      if (dateFilter && getLocalDateKey(trx.createdAt) !== dateFilter) return false;
      if (!q) return true;
      return (
        trx.invoiceNo.toLowerCase().includes(q) ||
        trx.customerName.toLowerCase().includes(q) ||
        trx.items.some((i) => i.name.toLowerCase().includes(q))
      );
    });
  }, [transactions, searchQuery, dateFilter, statusFilter]);

  const openExchangeModal = (trx: Transaction) => {
    setExchangeTarget(trx);
    setExchangeItemIndex(0);
    setExchangeError('');
    const firstItem = trx.items[0];
    if (firstItem) {
      const prod = products.find((p) => p.id === firstItem.productId);
      const otherSizes = prod
        ? sortSizes(Object.keys(prod.sizes)).filter(
            (s) => s !== firstItem.size && (prod.sizes[s] ?? 0) >= firstItem.qty
          )
        : [];
      setExchangeNewSize(otherSizes[0] ?? '');
    } else {
      setExchangeNewSize('');
    }
  };

  const selectedExchangeItem = exchangeTarget?.items[exchangeItemIndex];
  const selectedExchangeProduct = selectedExchangeItem
    ? products.find((p) => p.id === selectedExchangeItem.productId)
    : undefined;
  const availableSwapSizes = useMemo(() => {
    if (!selectedExchangeProduct || !selectedExchangeItem) return [];
    return sortSizes(Object.keys(selectedExchangeProduct.sizes)).filter(
      (s) =>
        s !== selectedExchangeItem.size &&
        (selectedExchangeProduct.sizes[s] ?? 0) >= selectedExchangeItem.qty
    );
  }, [selectedExchangeItem, selectedExchangeProduct]);

  const handleConfirmExchange = async (e: FormEvent) => {
    e.preventDefault();
    if (!exchangeTarget || !exchangeNewSize) {
      setExchangeError('Pilih ukuran pengganti yang tersedia.');
      return;
    }
    const res = await onExchangeSize(exchangeTarget.id, exchangeItemIndex, exchangeNewSize);
    if (!res.ok) {
      setExchangeError(res.error);
      return;
    }
    onNotify(`Tukar ukuran untuk nota ${exchangeTarget.invoiceNo} berhasil!`);
    setExchangeTarget(null);
  };

  const handleCopyWa = async (trx: Transaction) => {
    const text = buildWhatsAppReceiptText(trx, settings);
    try {
      await navigator.clipboard.writeText(text);
      onNotify('Struk WhatsApp disalin ke clipboard.');
    } catch {
      onNotify('Tidak dapat menyalin otomatis.');
    }
  };

  const statusBadgeClass = (status: TransactionStatus) => {
    if (status === 'Selesai') return 'badge-success';
    if (status === 'Tukar Ukuran') return 'badge-info';
    return 'badge-danger';
  };

  return (
    <div>
      <div className="section-header">
        <div>
          <h1 className="section-title">Riwayat Transaksi &amp; Tukar Ukuran</h1>
          <p style={{ margin: '0.2rem 0 0', color: 'var(--text-secondary)', fontSize: '0.9rem' }}>
            Cetak ulang struk, proses tukar ukuran sepatu/sendal, atau retur transaksi.
          </p>
        </div>
      </div>

      {/* Filter Bar */}
      <div className="card" style={{ padding: '0.9rem', marginBottom: '1rem' }}>
        <div className="search-row">
          <div className="search-input-wrap">
            <Search size={18} className="search-input-icon" aria-hidden="true" />
            <label htmlFor="hist-search" className="visually-hidden">
              Cari nomor nota, pembeli, atau produk
            </label>
            <input
              id="hist-search"
              type="search"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Cari no. nota, nama pembeli, atau nama sepatu/sendal..."
            />
          </div>

          <label htmlFor="hist-date" className="visually-hidden">
            Filter tanggal
          </label>
          <input
            id="hist-date"
            type="date"
            value={dateFilter}
            onChange={(e) => setDateFilter(e.target.value)}
          />

          <label htmlFor="hist-status" className="visually-hidden">
            Filter status
          </label>
          <select
            id="hist-status"
            value={statusFilter}
            onChange={(e) =>
              setStatusFilter(e.target.value as 'Semua' | TransactionStatus)
            }
          >
            <option value="Semua">Semua Status</option>
            <option value="Selesai">Selesai</option>
            <option value="Tukar Ukuran">Tukar Ukuran</option>
            <option value="Retur">Retur</option>
          </select>

          {dateFilter || searchQuery || statusFilter !== 'Semua' ? (
            <button
              type="button"
              className="btn btn-sm"
              onClick={() => {
                setSearchQuery('');
                setDateFilter('');
                setStatusFilter('Semua');
              }}
            >
              Reset Filter
            </button>
          ) : null}
        </div>
      </div>

      {/* Tabel Transaksi */}
      <div
        tabIndex={0}
        role="region"
        aria-labelledby="hist-table-caption"
        className="table-wrapper"
      >
        <table className="data-table">
          <caption id="hist-table-caption">
            Daftar Transaksi ({filteredTransactions.length} nota)
          </caption>
          <thead>
            <tr>
              <th scope="col">No. Nota &amp; Waktu</th>
              <th scope="col">Pembeli</th>
              <th scope="col">Item Dibeli</th>
              <th scope="col">Pembayaran</th>
              <th scope="col">Total</th>
              <th scope="col">Status</th>
              <th scope="col">Aksi</th>
            </tr>
          </thead>
          <tbody>
            {filteredTransactions.length === 0 ? (
              <tr>
                <td colSpan={7} style={{ textAlign: 'center', padding: '2rem' }}>
                  Belum ada transaksi yang sesuai filter.
                </td>
              </tr>
            ) : (
              filteredTransactions.map((trx) => (
                <tr key={trx.id}>
                  <th scope="row">
                    <div style={{ fontWeight: 800 }}>{trx.invoiceNo}</div>
                    <div style={{ fontSize: '0.8rem', color: 'var(--text-secondary)', fontWeight: 500 }}>
                      {formatDateTime(trx.createdAt)}
                    </div>
                  </th>
                  <td data-label="Pembeli">
                    <div>{trx.customerName}</div>
                    {trx.customerPhone ? (
                      <div style={{ fontSize: '0.78rem', color: 'var(--text-muted)' }}>
                        {trx.customerPhone}
                      </div>
                    ) : null}
                  </td>
                  <td data-label="Item">
                    <div style={{ display: 'flex', flexDirection: 'column', gap: '0.15rem', fontSize: '0.85rem' }}>
                      {trx.items.map((it, idx) => (
                        <span key={`${it.productId}-${it.size}-${idx}`}>
                          {it.qty}x {it.name} <strong>(Uk. {it.size})</strong>
                        </span>
                      ))}
                    </div>
                  </td>
                  <td data-label="Pembayaran">
                    <span className="badge badge-neutral">{trx.paymentMethod}</span>
                  </td>
                  <td data-label="Total" className="tabular-nums">
                    <strong>{formatRupiah(trx.total)}</strong>
                  </td>
                  <td data-label="Status">
                    <span className={`badge ${statusBadgeClass(trx.status)}`}>
                      {trx.status}
                    </span>
                  </td>
                  <td data-label="Aksi">
                    <div style={{ display: 'flex', gap: '0.35rem', flexWrap: 'wrap' }}>
                      <button
                        type="button"
                        className="btn btn-sm"
                        onClick={() => setDetailTrx(trx)}
                      >
                        <Eye size={14} aria-hidden="true" />
                        Struk
                      </button>
                      {trx.status !== 'Retur' ? (
                        <>
                          <button
                            type="button"
                            className="btn btn-sm"
                            onClick={() => openExchangeModal(trx)}
                          >
                            <ArrowLeftRight size={14} aria-hidden="true" />
                            Tukar Uk
                          </button>
                          <button
                            type="button"
                            className="btn btn-sm btn-ghost"
                            onClick={() => {
                              setRefundTarget(trx);
                              setRefundReason('Pembeli retur barang');
                            }}
                            style={{ color: 'var(--danger)' }}
                          >
                            <RotateCcw size={14} aria-hidden="true" />
                            Retur
                          </button>
                        </>
                      ) : null}
                    </div>
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>

      {/* Modal Detail & Struk */}
      <Modal
        open={Boolean(detailTrx)}
        onClose={() => setDetailTrx(null)}
        title={detailTrx ? `Detail Nota — ${detailTrx.invoiceNo}` : 'Detail Nota'}
        footer={
          detailTrx ? (
            <>
              <button type="button" className="btn" onClick={() => handleCopyWa(detailTrx)}>
                <Copy size={16} aria-hidden="true" />
                Salin WA
              </button>
              <button
                type="button"
                className="btn btn-primary"
                onClick={() => onPrintTransaction(detailTrx)}
              >
                <Printer size={16} aria-hidden="true" />
                Cetak Struk
              </button>
            </>
          ) : null
        }
      >
        {detailTrx ? <ReceiptView transaction={detailTrx} settings={settings} /> : null}
      </Modal>

      {/* Modal Tukar Ukuran */}
      <Modal
        open={Boolean(exchangeTarget)}
        onClose={() => setExchangeTarget(null)}
        title={exchangeTarget ? `Tukar Ukuran — ${exchangeTarget.invoiceNo}` : 'Tukar Ukuran'}
      >
        {exchangeTarget ? (
          <form onSubmit={handleConfirmExchange} style={{ display: 'flex', flexDirection: 'column', gap: '0.85rem' }}>
            <p style={{ margin: 0, fontSize: '0.88rem', color: 'var(--text-secondary)' }}>
              Stok ukuran lama akan dikembalikan ke rak dan stok ukuran pengganti akan otomatis terpotong.
            </p>

            <div className="field">
              <label htmlFor="ex-item">Pilih Barang yang Ditukar</label>
              <select
                id="ex-item"
                value={exchangeItemIndex}
                onChange={(e) => {
                  const idx = Number(e.target.value);
                  setExchangeItemIndex(idx);
                  setExchangeError('');
                  const item = exchangeTarget.items[idx];
                  const prod = products.find((p) => p.id === item?.productId);
                  const opts =
                    prod && item
                      ? sortSizes(Object.keys(prod.sizes)).filter(
                          (s) => s !== item.size && (prod.sizes[s] ?? 0) >= item.qty
                        )
                      : [];
                  setExchangeNewSize(opts[0] ?? '');
                }}
              >
                {exchangeTarget.items.map((it, idx) => (
                  <option key={`${it.productId}-${it.size}-${idx}`} value={idx}>
                    {it.name} — Ukuran saat ini: {it.size} ({it.qty} psg)
                  </option>
                ))}
              </select>
            </div>

            <div className="field">
              <label htmlFor="ex-new-size">Pilih Ukuran Pengganti</label>
              {availableSwapSizes.length === 0 ? (
                <div className="field-error">
                  Tidak ada ukuran lain yang stoknya mencukupi untuk produk ini.
                </div>
              ) : (
                <select
                  id="ex-new-size"
                  value={exchangeNewSize}
                  onChange={(e) => {
                    setExchangeNewSize(e.target.value);
                    setExchangeError('');
                  }}
                >
                  {availableSwapSizes.map((sz) => (
                    <option key={sz} value={sz}>
                      Ukuran {sz} (Tersedia {selectedExchangeProduct?.sizes[sz] ?? 0} psg)
                    </option>
                  ))}
                </select>
              )}
            </div>

            {exchangeError ? (
              <div role="alert" className="field-error">
                {exchangeError}
              </div>
            ) : null}

            <div className="dialog-footer" style={{ paddingInline: 0, paddingBottom: 0 }}>
              <button type="button" className="btn" onClick={() => setExchangeTarget(null)}>
                Batal
              </button>
              <button
                type="submit"
                className="btn btn-primary"
                disabled={availableSwapSizes.length === 0}
              >
                Proses Tukar Ukuran
              </button>
            </div>
          </form>
        ) : null}
      </Modal>

      {/* Modal Retur Transaksi */}
      <Modal
        open={Boolean(refundTarget)}
        onClose={() => setRefundTarget(null)}
        title={refundTarget ? `Konfirmasi Retur — ${refundTarget.invoiceNo}` : 'Retur'}
      >
        {refundTarget ? (
          <form
            onSubmit={async (e) => {
              e.preventDefault();
              await onRefundTransaction(refundTarget.id, refundReason);
              onNotify(`Transaksi ${refundTarget.invoiceNo} diretur & stok dikembalikan.`);
              setRefundTarget(null);
            }}
            style={{ display: 'flex', flexDirection: 'column', gap: '0.85rem' }}
          >
            <p style={{ margin: 0 }}>
              Semua barang pada nota <strong>{refundTarget.invoiceNo}</strong> senilai{' '}
              <strong>{formatRupiah(refundTarget.total)}</strong> akan dikembalikan ke stok toko.
            </p>
            <div className="field">
              <label htmlFor="refund-reason">Alasan Retur</label>
              <input
                id="refund-reason"
                type="text"
                required
                value={refundReason}
                onChange={(e) => setRefundReason(e.target.value)}
              />
            </div>
            <div className="dialog-footer" style={{ paddingInline: 0, paddingBottom: 0 }}>
              <button type="button" className="btn" autoFocus onClick={() => setRefundTarget(null)}>
                Batal
              </button>
              <button type="submit" className="btn btn-danger">
                Konfirmasi Retur
              </button>
            </div>
          </form>
        ) : null}
      </Modal>
    </div>
  );
}

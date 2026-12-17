import { useMemo, useState, type FormEvent } from 'react';
import {
  ArrowDownCircle,
  Download,
  Eye,
  EyeOff,
  Lock,
  Plus,
  Trash2,
  Wallet,
} from 'lucide-react';
import {
  EXPENSE_CATEGORIES,
  type CashExpense,
  type CashSource,
  type ExpenseCategory,
  type Transaction,
} from '../types';
import {
  formatDateTime,
  formatRupiah,
  getLocalDateKey,
} from '../utils/format';
import type { AddExpenseInput } from '../store/usePosStore';
import { Modal } from './Modal';

interface CashFlowViewProps {
  transactions: Transaction[];
  cashExpenses: CashExpense[];
  onAddExpense: (
    input: AddExpenseInput
  ) => Promise<{ ok: true } | { ok: false; error: string }>;
  onDeleteExpense: (
    id: string,
    password: string
  ) => Promise<{ ok: true } | { ok: false; error: string }>;
  onNotify: (msg: string) => void;
}

export function CashFlowView({
  transactions,
  cashExpenses,
  onAddExpense,
  onDeleteExpense,
  onNotify,
}: CashFlowViewProps) {
  const [periodFilter, setPeriodFilter] = useState<'today' | 'all'>('all');
  const [sourceFilter, setSourceFilter] = useState<'Semua' | CashSource>('Semua');

  const [source, setSource] = useState<CashSource>('Kas Tunai');
  const [category, setCategory] = useState<ExpenseCategory>('Operasional Toko');
  const [amountInput, setAmountInput] = useState('');
  const [description, setDescription] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [formError, setFormError] = useState('');

  const [deleteTarget, setDeleteTarget] = useState<CashExpense | null>(null);
  const [deletePassword, setDeletePassword] = useState('');
  const [showDeletePassword, setShowDeletePassword] = useState(false);
  const [deleteError, setDeleteError] = useState('');
  const [deleting, setDeleting] = useState(false);

  const openDeleteModal = (exp: CashExpense) => {
    setDeleteTarget(exp);
    setDeletePassword('');
    setShowDeletePassword(false);
    setDeleteError('');
  };

  const closeDeleteModal = () => {
    setDeleteTarget(null);
    setDeletePassword('');
    setShowDeletePassword(false);
    setDeleteError('');
  };

  const handleConfirmDelete = async (e: FormEvent) => {
    e.preventDefault();
    if (!deleteTarget) return;
    if (!deletePassword) {
      setDeleteError('Masukkan password pemilik terlebih dahulu.');
      return;
    }

    setDeleteError('');
    setDeleting(true);
    const res = await onDeleteExpense(deleteTarget.id, deletePassword);
    setDeleting(false);

    if (!res.ok) {
      setDeleteError(res.error);
      return;
    }

    closeDeleteModal();
    onNotify('Catatan pengambilan uang dihapus setelah verifikasi password.');
  };

  const todayKey = getLocalDateKey(new Date().toISOString());

  const balances = useMemo(() => {
    const activeTrx = transactions.filter((t) => t.status !== 'Retur');

    const computeBucket = (trxList: Transaction[], expList: CashExpense[]) => {
      let cashIn = 0;
      let nonCashIn = 0;
      for (const t of trxList) {
        if (t.paymentMethod === 'Tunai') cashIn += t.total;
        else nonCashIn += t.total;
      }

      let cashOut = 0;
      let nonCashOut = 0;
      for (const e of expList) {
        if (e.source === 'Kas Tunai') cashOut += e.amount;
        else nonCashOut += e.amount;
      }

      const totalIn = cashIn + nonCashIn;
      const totalOut = cashOut + nonCashOut;
      return {
        cashIn,
        nonCashIn,
        totalIn,
        cashOut,
        nonCashOut,
        totalOut,
        cashRemaining: cashIn - cashOut,
        nonCashRemaining: nonCashIn - nonCashOut,
        totalRemaining: totalIn - totalOut,
      };
    };

    const allTime = computeBucket(activeTrx, cashExpenses);
    const todayTrx = activeTrx.filter((t) => getLocalDateKey(t.createdAt) === todayKey);
    const todayExp = cashExpenses.filter((e) => getLocalDateKey(e.createdAt) === todayKey);
    const today = computeBucket(todayTrx, todayExp);

    return { allTime, today };
  }, [transactions, cashExpenses, todayKey]);

  const filteredExpenses = useMemo(() => {
    return cashExpenses.filter((exp) => {
      if (periodFilter === 'today' && getLocalDateKey(exp.createdAt) !== todayKey) {
        return false;
      }
      if (sourceFilter !== 'Semua' && exp.source !== sourceFilter) return false;
      return true;
    });
  }, [cashExpenses, periodFilter, sourceFilter, todayKey]);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setFormError('');
    const numAmount = Number(amountInput.replace(/\D/g, '')) || 0;
    if (numAmount <= 0) {
      setFormError('Masukkan nominal uang yang diambil (> Rp 0).');
      return;
    }
    if (!description.trim()) {
      setFormError('Isi keterangan keperluan pengambilan uang.');
      return;
    }

    setSubmitting(true);
    const res = await onAddExpense({
      source,
      category,
      amount: numAmount,
      description: description.trim(),
    });
    setSubmitting(false);

    if (!res.ok) {
      setFormError(res.error);
      return;
    }

    setAmountInput('');
    setDescription('');
    onNotify('Catatan pengambilan uang penjualan tersimpan & saldo diperbarui.');
  };

  const exportCsv = () => {
    const headers = [
      'Tanggal',
      'Sumber Dana',
      'Kebutuhan',
      'Nominal',
      'Keterangan',
      'Dicatat Oleh',
    ];
    const rows = filteredExpenses.map((e) =>
      [e.createdAt, e.source, e.category, e.amount, e.description, e.recordedBy]
        .map((v) => `"${String(v).replace(/"/g, '""')}"`)
        .join(',')
    );
    const csv = [headers.join(','), ...rows].join('\n');
    const blob = new Blob(['\ufeff' + csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `kas-pengambilan-bunda-aci-${periodFilter}.csv`;
    a.click();
    URL.revokeObjectURL(url);
    onNotify('File CSV kas & pengambilan uang berhasil diunduh.');
  };

  const activeBucket = periodFilter === 'today' ? balances.today : balances.allTime;

  return (
    <div>
      <div className="section-header">
        <div>
          <h1 className="section-title">Kas Penjualan &amp; Pengambilan Uang</h1>
          <p style={{ margin: '0.2rem 0 0', color: 'var(--text-secondary)', fontSize: '0.9rem' }}>
            Catat setiap uang penjualan yang diambil/dipakai agar estimasi sisa saldo selalu terpantau.
          </p>
        </div>

        <div style={{ display: 'flex', gap: '0.5rem', flexWrap: 'wrap', alignItems: 'center' }}>
          <div className="category-pills" role="group" aria-label="Rentang waktu kas">
            <button
              type="button"
              className="pill-btn"
              aria-pressed={periodFilter === 'today'}
              onClick={() => setPeriodFilter('today')}
            >
              Hari Ini
            </button>
            <button
              type="button"
              className="pill-btn"
              aria-pressed={periodFilter === 'all'}
              onClick={() => setPeriodFilter('all')}
            >
              Semua Waktu
            </button>
          </div>
          <button type="button" className="btn" onClick={exportCsv}>
            <Download size={16} aria-hidden="true" />
            Unduh CSV
          </button>
        </div>
      </div>

      {/* KPI Estimasi Saldo */}
      <div className="kpi-grid">
        <div className="card kpi-card">
          <span className="kpi-label">Total Uang Masuk (Penjualan)</span>
          <span className="kpi-value tabular-nums">{formatRupiah(activeBucket.totalIn)}</span>
          <span className="kpi-sub">
            Tunai {formatRupiah(activeBucket.cashIn)} &bull; Non-Tunai{' '}
            {formatRupiah(activeBucket.nonCashIn)}
          </span>
        </div>

        <div className="card kpi-card">
          <span className="kpi-label">Total Uang Diambil / Dipakai</span>
          <span className="kpi-value tabular-nums" style={{ color: 'var(--danger)' }}>
            -{formatRupiah(activeBucket.totalOut)}
          </span>
          <span className="kpi-sub">
            Tunai {formatRupiah(activeBucket.cashOut)} &bull; Non-Tunai{' '}
            {formatRupiah(activeBucket.nonCashOut)}
          </span>
        </div>

        <div className="card kpi-card">
          <span className="kpi-label">Estimasi Sisa Kas Laci (Tunai)</span>
          <span
            className="kpi-value tabular-nums"
            style={{
              color:
                activeBucket.cashRemaining >= 0 ? 'var(--success)' : 'var(--danger)',
            }}
          >
            {formatRupiah(activeBucket.cashRemaining)}
          </span>
          <span className="kpi-sub">Penjualan tunai dikurangi pengambilan tunai</span>
        </div>

        <div
          className="card kpi-card"
          style={{
            borderColor: 'var(--accent)',
            backgroundColor: 'var(--accent-soft)',
          }}
        >
          <span className="kpi-label" style={{ color: 'var(--text-primary)' }}>
            Estimasi Sisa Total Saldo Penjualan
          </span>
          <span
            className="kpi-value tabular-nums"
            style={{
              color:
                activeBucket.totalRemaining >= 0 ? 'var(--accent)' : 'var(--danger)',
            }}
          >
            {formatRupiah(activeBucket.totalRemaining)}
          </span>
          <span className="kpi-sub">
            Tunai + Non-Tunai ({formatRupiah(activeBucket.nonCashRemaining)})
          </span>
        </div>
      </div>

      {/* Form Catat Pengambilan Uang */}
      <form
        onSubmit={handleSubmit}
        className="card"
        style={{ padding: '1.1rem', marginBottom: '1rem' }}
      >
        <h2
          style={{
            margin: '0 0 0.85rem',
            fontSize: '1.05rem',
            display: 'flex',
            alignItems: 'center',
            gap: '0.45rem',
          }}
        >
          <ArrowDownCircle size={19} aria-hidden="true" />
          Catat Pengambilan / Pemakaian Uang Penjualan
        </h2>

        <div className="form-grid">
          <div className="field">
            <label htmlFor="exp-source">Ambil Dari Sumber Dana</label>
            <select
              id="exp-source"
              value={source}
              onChange={(e) => setSource(e.target.value as CashSource)}
            >
              <option value="Kas Tunai">Kas Tunai (Uang Laci)</option>
              <option value="Non-Tunai">Rekening / Non-Tunai (QRIS / Transfer)</option>
            </select>
          </div>

          <div className="field">
            <label htmlFor="exp-category">Kebutuhan Pengambilan</label>
            <select
              id="exp-category"
              value={category}
              onChange={(e) => setCategory(e.target.value as ExpenseCategory)}
            >
              {EXPENSE_CATEGORIES.map((c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
            </select>
          </div>

          <div className="field">
            <label htmlFor="exp-amount">Nominal Diambil (Rp) *</label>
            <input
              id="exp-amount"
              type="text"
              inputMode="numeric"
              required
              value={amountInput}
              onChange={(e) => {
                setAmountInput(e.target.value.replace(/\D/g, ''));
                setFormError('');
              }}
              placeholder="Mis. 50000"
            />
          </div>
        </div>

        <div className="field" style={{ marginTop: '0.85rem' }}>
          <label htmlFor="exp-desc">Keterangan / Keperluan Detail *</label>
          <input
            id="exp-desc"
            type="text"
            required
            value={description}
            onChange={(e) => {
              setDescription(e.target.value);
              setFormError('');
            }}
            placeholder="Mis. Beli plastik kresek, bayar token listrik toko, kulakan sendal obral, atau keperluan Bunda Aci"
          />
        </div>

        {formError ? (
          <div role="alert" className="field-error" style={{ marginTop: '0.6rem' }}>
            {formError}
          </div>
        ) : null}

        <div style={{ display: 'flex', justifyContent: 'flex-end', marginTop: '0.9rem' }}>
          <button type="submit" className="btn btn-primary" disabled={submitting}>
            <Plus size={17} aria-hidden="true" />
            {submitting ? 'Menyimpan...' : 'Catat Pengambilan Uang'}
          </button>
        </div>
      </form>

      {/* Filter & Riwayat Pengambilan */}
      <div
        style={{
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'center',
          gap: '0.75rem',
          flexWrap: 'wrap',
          marginBottom: '0.65rem',
        }}
      >
        <h2 style={{ margin: 0, fontSize: '1.05rem', display: 'flex', alignItems: 'center', gap: '0.45rem' }}>
          <Wallet size={18} aria-hidden="true" />
          Riwayat Pengambilan Uang ({filteredExpenses.length})
        </h2>

        <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
          <label htmlFor="filter-exp-src" style={{ fontSize: '0.85rem', fontWeight: 600 }}>
            Sumber:
          </label>
          <select
            id="filter-exp-src"
            value={sourceFilter}
            onChange={(e) => setSourceFilter(e.target.value as 'Semua' | CashSource)}
            style={{ minHeight: '38px', padding: '0.25rem 0.6rem' }}
          >
            <option value="Semua">Semua Sumber</option>
            <option value="Kas Tunai">Kas Tunai</option>
            <option value="Non-Tunai">Non-Tunai</option>
          </select>
        </div>
      </div>

      <div
        tabIndex={0}
        role="region"
        aria-labelledby="exp-table-caption"
        className="table-wrapper"
      >
        <table className="data-table">
          <caption id="exp-table-caption">
            Daftar Pemakaian / Pengambilan Uang Penjualan
          </caption>
          <thead>
            <tr>
              <th scope="col">Tanggal &amp; Waktu</th>
              <th scope="col">Sumber</th>
              <th scope="col">Kebutuhan</th>
              <th scope="col">Keterangan</th>
              <th scope="col">Nominal</th>
              <th scope="col">Aksi</th>
            </tr>
          </thead>
          <tbody>
            {filteredExpenses.length === 0 ? (
              <tr>
                <td colSpan={6} style={{ textAlign: 'center', padding: '2rem' }}>
                  Belum ada catatan pengambilan uang pada filter ini.
                </td>
              </tr>
            ) : (
              filteredExpenses.map((exp) => (
                <tr key={exp.id}>
                  <th scope="row" style={{ fontWeight: 600 }}>
                    {formatDateTime(exp.createdAt)}
                  </th>
                  <td data-label="Sumber">
                    <span
                      className={`badge ${
                        exp.source === 'Kas Tunai' ? 'badge-warning' : 'badge-info'
                      }`}
                    >
                      {exp.source}
                    </span>
                  </td>
                  <td data-label="Kebutuhan">{exp.category}</td>
                  <td data-label="Keterangan">
                    <div>{exp.description}</div>
                    <div style={{ fontSize: '0.76rem', color: 'var(--text-muted)' }}>
                      Dicatat: {exp.recordedBy}
                    </div>
                  </td>
                  <td data-label="Nominal" className="tabular-nums">
                    <strong style={{ color: 'var(--danger)' }}>
                      -{formatRupiah(exp.amount)}
                    </strong>
                  </td>
                  <td data-label="Aksi">
                    <button
                      type="button"
                      className="btn btn-sm btn-ghost"
                      style={{ color: 'var(--danger)' }}
                      onClick={() => openDeleteModal(exp)}
                      aria-label={`Hapus catatan ${exp.description}`}
                    >
                      <Trash2 size={15} aria-hidden="true" />
                      Hapus
                    </button>
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>

      <Modal
        open={Boolean(deleteTarget)}
        onClose={closeDeleteModal}
        title="Verifikasi Password untuk Hapus Riwayat Kas"
      >
        {deleteTarget ? (
          <form
            onSubmit={handleConfirmDelete}
            style={{ display: 'flex', flexDirection: 'column', gap: '0.85rem' }}
          >
            <p style={{ margin: 0 }}>
              Anda akan menghapus catatan pengeluaran{' '}
              <strong>{deleteTarget.description}</strong> senilai{' '}
              <strong>{formatRupiah(deleteTarget.amount)}</strong>. Estimasi sisa saldo
              penjualan akan otomatis bertambah kembali.
            </p>

            <div className="field">
              <label htmlFor="delete-exp-password">
                Masukkan Password Pemilik Toko *
              </label>
              <div style={{ position: 'relative', display: 'flex', alignItems: 'center' }}>
                <input
                  id="delete-exp-password"
                  type={showDeletePassword ? 'text' : 'password'}
                  required
                  autoFocus
                  autoComplete="current-password"
                  value={deletePassword}
                  onChange={(e) => {
                    setDeletePassword(e.target.value);
                    setDeleteError('');
                  }}
                  placeholder="Password pemilik toko"
                  style={{ width: '100%', paddingInlineEnd: '3rem' }}
                />
                <button
                  type="button"
                  className="btn btn-ghost btn-sm"
                  aria-pressed={showDeletePassword}
                  aria-label={
                    showDeletePassword ? 'Sembunyikan password' : 'Tampilkan password'
                  }
                  onClick={() => setShowDeletePassword((v) => !v)}
                  style={{
                    position: 'absolute',
                    insetInlineEnd: '0.3rem',
                    minHeight: '36px',
                    paddingInline: '0.5rem',
                  }}
                >
                  {showDeletePassword ? (
                    <EyeOff size={18} aria-hidden="true" />
                  ) : (
                    <Eye size={18} aria-hidden="true" />
                  )}
                </button>
              </div>
            </div>

            {deleteError ? (
              <div role="alert" className="field-error">
                {deleteError}
              </div>
            ) : null}

            <div className="dialog-footer" style={{ paddingInline: 0, paddingBottom: 0 }}>
              <button
                type="button"
                className="btn"
                onClick={closeDeleteModal}
                disabled={deleting}
              >
                Batal
              </button>
              <button type="submit" className="btn btn-danger" disabled={deleting}>
                <Lock size={15} aria-hidden="true" />
                {deleting ? 'Memverifikasi...' : 'Verifikasi & Hapus'}
              </button>
            </div>
          </form>
        ) : null}
      </Modal>
    </div>
  );
}

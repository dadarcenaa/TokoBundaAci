import { useEffect, useState, type ChangeEvent, type FormEvent } from 'react';
import { Download, KeyRound, Monitor, Moon, Sun, Upload } from 'lucide-react';
import type { ColorSchemePreference, OwnerUser, StoreSettings } from '../types';

interface SettingsViewProps {
  owner: OwnerUser;
  settings: StoreSettings;
  colorScheme: ColorSchemePreference;
  onUpdateSettings: (next: Partial<StoreSettings>) => Promise<void>;
  onUpdateOwnerAccount: (payload: {
    currentPassword: string;
    newUsername: string;
    newDisplayName: string;
    newPassword?: string;
  }) => Promise<{ ok: true } | { ok: false; error: string }>;
  onChangeColorScheme: (pref: ColorSchemePreference) => void;
  onExportBackup: () => Promise<string>;
  onImportBackup: (raw: string) => Promise<{ ok: true } | { ok: false; error: string }>;
  onNotify: (msg: string) => void;
}

export function SettingsView({
  owner,
  settings,
  colorScheme,
  onUpdateSettings,
  onUpdateOwnerAccount,
  onChangeColorScheme,
  onExportBackup,
  onImportBackup,
  onNotify,
}: SettingsViewProps) {
  const [form, setForm] = useState<StoreSettings>(settings);

  const [username, setUsername] = useState(owner.username);
  const [displayName, setDisplayName] = useState(owner.displayName);
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [accountError, setAccountError] = useState('');
  const [savingAccount, setSavingAccount] = useState(false);

  useEffect(() => {
    setForm(settings);
  }, [settings]);

  useEffect(() => {
    setUsername(owner.username);
    setDisplayName(owner.displayName);
  }, [owner]);

  const handleSubmitSettings = async (e: FormEvent) => {
    e.preventDefault();
    await onUpdateSettings({
      ...form,
      lowStockThreshold: Math.max(0, Number(form.lowStockThreshold) || 0),
    });
    onNotify('Pengaturan toko & struk berhasil disimpan ke database.');
  };

  const handleSubmitAccount = async (e: FormEvent) => {
    e.preventDefault();
    setAccountError('');
    setSavingAccount(true);
    const res = await onUpdateOwnerAccount({
      currentPassword,
      newUsername: username,
      newDisplayName: displayName,
      newPassword: newPassword.trim() || undefined,
    });
    setSavingAccount(false);

    if (!res.ok) {
      setAccountError(res.error);
      return;
    }

    setCurrentPassword('');
    setNewPassword('');
    onNotify('Akun & password pemilik toko berhasil diperbarui!');
  };

  const handleDownloadBackup = async () => {
    const raw = await onExportBackup();
    const blob = new Blob([raw], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `backup-pos-bunda-aci-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(url);
    onNotify('File backup JSON berhasil diunduh.');
  };

  const handleUploadBackup = (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = async () => {
      const content = typeof reader.result === 'string' ? reader.result : '';
      const res = await onImportBackup(content);
      if (!res.ok) {
        onNotify(res.error);
      } else {
        onNotify('Data backup berhasil dipulihkan ke database SQLite!');
      }
    };
    reader.readAsText(file);
    e.target.value = '';
  };

  return (
    <div style={{ maxWidth: '820px', display: 'flex', flexDirection: 'column', gap: '1rem' }}>
      <div>
        <h1 className="section-title">Pengaturan Toko, Akun Pemilik &amp; Database</h1>
        <p style={{ margin: '0.2rem 0 0', color: 'var(--text-secondary)', fontSize: '0.9rem' }}>
          Sesuaikan profil toko pada struk, keamanan login pemilik, tema tampilan, dan cadangan database.
        </p>
      </div>

      {/* Akun Pemilik (Login & Password) */}
      <form
        className="card"
        style={{ padding: '1.15rem', display: 'flex', flexDirection: 'column', gap: '0.9rem' }}
        onSubmit={handleSubmitAccount}
      >
        <h2 style={{ margin: 0, fontSize: '1.05rem', display: 'flex', alignItems: 'center', gap: '0.45rem' }}>
          <KeyRound size={18} aria-hidden="true" />
          Akun Pemilik Toko (Login Sistem)
        </h2>

        <div className="form-grid">
          <div className="field">
            <label htmlFor="acc-username">Username Login *</label>
            <input
              id="acc-username"
              type="text"
              required
              autoComplete="username"
              autoCorrect="off"
              autoCapitalize="none"
              spellCheck={false}
              value={username}
              onChange={(e) => setUsername(e.target.value)}
            />
          </div>
          <div className="field">
            <label htmlFor="acc-display">Nama Tampilan Pemilik *</label>
            <input
              id="acc-display"
              type="text"
              required
              value={displayName}
              onChange={(e) => setDisplayName(e.target.value)}
            />
          </div>
        </div>

        <div className="form-grid">
          <div className="field">
            <label htmlFor="acc-cur-pass">Password Saat Ini *</label>
            <input
              id="acc-cur-pass"
              type="password"
              required
              autoComplete="current-password"
              value={currentPassword}
              onChange={(e) => {
                setCurrentPassword(e.target.value);
                setAccountError('');
              }}
              placeholder="Wajib diisi untuk verifikasi"
            />
          </div>
          <div className="field">
            <label htmlFor="acc-new-pass">Password Baru (opsional)</label>
            <input
              id="acc-new-pass"
              type="password"
              minLength={6}
              autoComplete="new-password"
              value={newPassword}
              onChange={(e) => {
                setNewPassword(e.target.value);
                setAccountError('');
              }}
              placeholder="Kosongkan jika tidak mengganti password"
            />
          </div>
        </div>

        {accountError ? (
          <div role="alert" className="field-error">
            {accountError}
          </div>
        ) : null}

        <div style={{ display: 'flex', justifyContent: 'flex-end' }}>
          <button type="submit" className="btn btn-primary" disabled={savingAccount}>
            {savingAccount ? 'Menyimpan...' : 'Perbarui Akun Pemilik'}
          </button>
        </div>
      </form>

      {/* Identitas Toko & Struk */}
      <form
        className="card"
        style={{ padding: '1.15rem', display: 'flex', flexDirection: 'column', gap: '0.9rem' }}
        onSubmit={handleSubmitSettings}
      >
        <h2 style={{ margin: 0, fontSize: '1.05rem' }}>Profil Toko &amp; Format Struk</h2>

        <div className="form-grid">
          <div className="field">
            <label htmlFor="set-name">Nama Toko</label>
            <input
              id="set-name"
              type="text"
              required
              value={form.storeName}
              onChange={(e) => setForm((p) => ({ ...p, storeName: e.target.value }))}
            />
          </div>
          <div className="field">
            <label htmlFor="set-tagline">Slogan / Subjudul Struk</label>
            <input
              id="set-tagline"
              type="text"
              value={form.tagline}
              onChange={(e) => setForm((p) => ({ ...p, tagline: e.target.value }))}
            />
          </div>
        </div>

        <div className="field">
          <label htmlFor="set-address">Alamat Toko</label>
          <input
            id="set-address"
            type="text"
            value={form.address}
            onChange={(e) => setForm((p) => ({ ...p, address: e.target.value }))}
          />
        </div>

        <div className="form-grid">
          <div className="field">
            <label htmlFor="set-phone">No. Telepon / WhatsApp Toko</label>
            <input
              id="set-phone"
              type="tel"
              value={form.phone}
              onChange={(e) => setForm((p) => ({ ...p, phone: e.target.value }))}
            />
          </div>
          <div className="field">
            <label htmlFor="set-cashier">Nama Kasir di Struk</label>
            <input
              id="set-cashier"
              type="text"
              required
              value={form.cashierName}
              onChange={(e) => setForm((p) => ({ ...p, cashierName: e.target.value }))}
            />
          </div>
          <div className="field">
            <label htmlFor="set-low-stock">Batas Peringatan Stok Menipis (psg)</label>
            <input
              id="set-low-stock"
              type="number"
              min={0}
              value={form.lowStockThreshold}
              onChange={(e) =>
                setForm((p) => ({
                  ...p,
                  lowStockThreshold: Number(e.target.value) || 0,
                }))
              }
            />
          </div>
        </div>

        <div className="field">
          <label htmlFor="set-footer">Catatan Kaki Struk (Footer)</label>
          <textarea
            id="set-footer"
            rows={2}
            value={form.receiptFooter}
            onChange={(e) => setForm((p) => ({ ...p, receiptFooter: e.target.value }))}
          />
        </div>

        <div style={{ display: 'flex', justifyContent: 'flex-end' }}>
          <button type="submit" className="btn btn-primary">
            Simpan Pengaturan
          </button>
        </div>
      </form>

      {/* Tema Tampilan */}
      <section className="card" style={{ padding: '1.15rem' }} aria-label="Tema Tampilan">
        <h2 style={{ margin: '0 0 0.4rem', fontSize: '1.05rem' }}>Tema Tampilan</h2>
        <p style={{ margin: '0 0 0.85rem', fontSize: '0.88rem', color: 'var(--text-secondary)' }}>
          Pilih tampilan terang, gelap, atau ikuti pengaturan perangkat Anda.
        </p>
        <div style={{ display: 'flex', gap: '0.5rem', flexWrap: 'wrap' }}>
          {(
            [
              ['system', 'Ikuti Sistem', Monitor],
              ['light', 'Mode Terang', Sun],
              ['dark', 'Mode Gelap', Moon],
            ] as const
          ).map(([val, label, Icon]) => (
            <button
              key={val}
              type="button"
              className="btn"
              aria-pressed={colorScheme === val}
              onClick={() => onChangeColorScheme(val)}
              style={
                colorScheme === val
                  ? {
                      borderColor: 'var(--accent)',
                      backgroundColor: 'var(--accent-soft)',
                      color: 'var(--accent)',
                    }
                  : undefined
              }
            >
              <Icon size={16} aria-hidden="true" />
              {label}
            </button>
          ))}
        </div>
      </section>

      {/* Backup & Restore Database Turso */}
      <section className="card" style={{ padding: '1.15rem' }} aria-label="Cadangan Database">
        <h2 style={{ margin: '0 0 0.4rem', fontSize: '1.05rem' }}>
          Cadangan Database Turso Cloud (Backup &amp; Restore)
        </h2>
        <p style={{ margin: '0 0 0.85rem', fontSize: '0.88rem', color: 'var(--text-secondary)' }}>
          Seluruh data tersimpan permanen di database <strong>Turso Cloud</strong> sehingga aman diakses dari laptop maupun perangkat toko lainnya.
          Anda juga dapat mengunduh atau memulihkan salinan JSON kapan saja.
        </p>
        <div style={{ display: 'flex', gap: '0.6rem', flexWrap: 'wrap', alignItems: 'center' }}>
          <button type="button" className="btn" onClick={handleDownloadBackup}>
            <Download size={16} aria-hidden="true" />
            Unduh Backup (.json)
          </button>

          <label className="btn" style={{ cursor: 'pointer' }}>
            <Upload size={16} aria-hidden="true" />
            Pulihkan dari File
            <input
              type="file"
              accept="application/json"
              onChange={handleUploadBackup}
              className="visually-hidden"
            />
          </label>
        </div>
      </section>
    </div>
  );
}

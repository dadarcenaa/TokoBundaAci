import { useEffect, useState, type ChangeEvent, type FormEvent } from 'react';
import {
  Download,
  KeyRound,
  Monitor,
  Moon,
  Plus,
  Sun,
  Trash2,
  Upload,
  Users,
} from 'lucide-react';
import type {
  ColorSchemePreference,
  ManagedUser,
  OwnerUser,
  StoreSettings,
  UserRole,
} from '../types';

interface SettingsViewProps {
  owner: OwnerUser;
  managedUsers: ManagedUser[];
  settings: StoreSettings;
  colorScheme: ColorSchemePreference;
  onUpdateSettings: (next: Partial<StoreSettings>) => Promise<void>;
  onUpdateOwnerAccount: (payload: {
    currentPassword: string;
    newUsername: string;
    newDisplayName: string;
    newPassword?: string;
  }) => Promise<{ ok: true } | { ok: false; error: string }>;
  onCreateUser: (payload: {
    username: string;
    displayName: string;
    password: string;
    role: UserRole;
  }) => Promise<{ ok: true } | { ok: false; error: string }>;
  onDeleteUser: (
    userId: string
  ) => Promise<{ ok: true } | { ok: false; error: string }>;
  onChangeColorScheme: (pref: ColorSchemePreference) => void;
  onExportBackup: () => Promise<string>;
  onImportBackup: (raw: string) => Promise<{ ok: true } | { ok: false; error: string }>;
  onNotify: (msg: string) => void;
}

export function SettingsView({
  owner,
  managedUsers,
  settings,
  colorScheme,
  onUpdateSettings,
  onUpdateOwnerAccount,
  onCreateUser,
  onDeleteUser,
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

  // Form tambah akun admin/pemilik (khusus Owner)
  const [newUserUsername, setNewUserUsername] = useState('');
  const [newUserDisplayName, setNewUserDisplayName] = useState('');
  const [newUserPassword, setNewUserPassword] = useState('');
  const [newUserRole, setNewUserRole] = useState<UserRole>('admin');
  const [newUserError, setNewUserError] = useState('');
  const [creatingUser, setCreatingUser] = useState(false);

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
    onNotify('Akun & password berhasil diperbarui!');
  };

  const handleCreateUser = async (e: FormEvent) => {
    e.preventDefault();
    setNewUserError('');
    setCreatingUser(true);
    const res = await onCreateUser({
      username: newUserUsername,
      displayName: newUserDisplayName,
      password: newUserPassword,
      role: newUserRole,
    });
    setCreatingUser(false);

    if (!res.ok) {
      setNewUserError(res.error);
      return;
    }

    setNewUserUsername('');
    setNewUserDisplayName('');
    setNewUserPassword('');
    setNewUserRole('admin');
    onNotify('Akun baru berhasil ditambahkan ke database!');
  };

  const handleDeleteUser = async (target: ManagedUser) => {
    const res = await onDeleteUser(target.id);
    if (!res.ok) {
      onNotify(res.error);
      return;
    }
    onNotify(`Akun "${target.username}" dihapus dari database.`);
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
        onNotify('Data backup berhasil dipulihkan ke database Turso!');
      }
    };
    reader.readAsText(file);
    e.target.value = '';
  };

  return (
    <div style={{ maxWidth: '820px', display: 'flex', flexDirection: 'column', gap: '1rem' }}>
      <div>
        <h1 className="section-title">Pengaturan Toko, Akun &amp; Database</h1>
        <p style={{ margin: '0.2rem 0 0', color: 'var(--text-secondary)', fontSize: '0.9rem' }}>
          Sesuaikan profil toko pada struk, akun login (Pemilik &amp; Admin), tema tampilan, dan cadangan database.
        </p>
      </div>

      {/* Akun yang Sedang Login */}
      <form
        className="card"
        style={{ padding: '1.15rem', display: 'flex', flexDirection: 'column', gap: '0.9rem' }}
        onSubmit={handleSubmitAccount}
      >
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '0.5rem', flexWrap: 'wrap' }}>
          <h2 style={{ margin: 0, fontSize: '1.05rem', display: 'flex', alignItems: 'center', gap: '0.45rem' }}>
            <KeyRound size={18} aria-hidden="true" />
            Akun Saya (Login Sistem)
          </h2>
          <span className={`badge ${owner.role === 'owner' ? 'badge-warning' : 'badge-info'}`}>
            Role: {owner.role === 'owner' ? 'Pemilik (Owner)' : 'Admin'}
          </span>
        </div>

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
            <label htmlFor="acc-display">Nama Tampilan *</label>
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
            {savingAccount ? 'Menyimpan...' : 'Perbarui Akun Saya'}
          </button>
        </div>
      </form>

      {/* Manajemen Akun Admin & Pemilik (Khusus Owner) */}
      {owner.role === 'owner' ? (
        <section
          className="card"
          style={{ padding: '1.15rem', display: 'flex', flexDirection: 'column', gap: '0.9rem' }}
          aria-label="Kelola Akun Admin dan Pemilik"
        >
          <h2 style={{ margin: 0, fontSize: '1.05rem', display: 'flex', alignItems: 'center', gap: '0.45rem' }}>
            <Users size={18} aria-hidden="true" />
            Kelola Akun Admin &amp; Pemilik di Database
          </h2>

          <form onSubmit={handleCreateUser} style={{ display: 'flex', flexDirection: 'column', gap: '0.8rem' }}>
            <div className="form-grid">
              <div className="field">
                <label htmlFor="new-u-username">Username Baru *</label>
                <input
                  id="new-u-username"
                  type="text"
                  required
                  autoCorrect="off"
                  autoCapitalize="none"
                  spellCheck={false}
                  value={newUserUsername}
                  onChange={(e) => {
                    setNewUserUsername(e.target.value);
                    setNewUserError('');
                  }}
                  placeholder="Mis. admin2"
                />
              </div>
              <div className="field">
                <label htmlFor="new-u-display">Nama Tampilan *</label>
                <input
                  id="new-u-display"
                  type="text"
                  required
                  value={newUserDisplayName}
                  onChange={(e) => {
                    setNewUserDisplayName(e.target.value);
                    setNewUserError('');
                  }}
                  placeholder="Mis. Admin Kasir"
                />
              </div>
              <div className="field">
                <label htmlFor="new-u-role">Role *</label>
                <select
                  id="new-u-role"
                  value={newUserRole}
                  onChange={(e) => setNewUserRole(e.target.value as UserRole)}
                >
                  <option value="admin">Admin</option>
                  <option value="owner">Pemilik (Owner)</option>
                </select>
              </div>
              <div className="field">
                <label htmlFor="new-u-pass">Password (min. 6 karakter) *</label>
                <input
                  id="new-u-pass"
                  type="password"
                  required
                  minLength={6}
                  autoComplete="new-password"
                  value={newUserPassword}
                  onChange={(e) => {
                    setNewUserPassword(e.target.value);
                    setNewUserError('');
                  }}
                  placeholder="Minimal 6 karakter"
                />
              </div>
            </div>

            {newUserError ? (
              <div role="alert" className="field-error">
                {newUserError}
              </div>
            ) : null}

            <div style={{ display: 'flex', justifyContent: 'flex-end' }}>
              <button type="submit" className="btn btn-primary" disabled={creatingUser}>
                <Plus size={16} aria-hidden="true" />
                {creatingUser ? 'Menambahkan...' : 'Tambah Akun'}
              </button>
            </div>
          </form>

          <div
            tabIndex={0}
            role="region"
            aria-labelledby="users-table-caption"
            className="table-wrapper"
          >
            <table className="data-table">
              <caption id="users-table-caption">
                Daftar Akun Terdaftar ({managedUsers.length})
              </caption>
              <thead>
                <tr>
                  <th scope="col">Username</th>
                  <th scope="col">Nama Tampilan</th>
                  <th scope="col">Role</th>
                  <th scope="col">Aksi</th>
                </tr>
              </thead>
              <tbody>
                {managedUsers.map((u) => (
                  <tr key={u.id}>
                    <th scope="row">
                      <code>{u.username}</code>
                    </th>
                    <td data-label="Nama">{u.displayName}</td>
                    <td data-label="Role">
                      <span
                        className={`badge ${
                          u.role === 'owner' ? 'badge-warning' : 'badge-info'
                        }`}
                      >
                        {u.role === 'owner' ? 'Pemilik (owner)' : 'Admin (admin)'}
                      </span>
                    </td>
                    <td data-label="Aksi">
                      {u.id === owner.id ? (
                        <span style={{ fontSize: '0.82rem', color: 'var(--text-muted)' }}>
                          Sedang login
                        </span>
                      ) : (
                        <button
                          type="button"
                          className="btn btn-sm btn-ghost"
                          style={{ color: 'var(--danger)' }}
                          onClick={() => handleDeleteUser(u)}
                          aria-label={`Hapus akun ${u.username}`}
                        >
                          <Trash2 size={15} aria-hidden="true" />
                          Hapus
                        </button>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      ) : null}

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

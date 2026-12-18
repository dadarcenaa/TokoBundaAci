import { useEffect, useMemo, useState } from 'react';
import {
  BarChart3,
  Footprints,
  History,
  LogOut,
  Package,
  Settings,
  ShoppingCart,
  UserCheck,
  Wallet,
} from 'lucide-react';
import type { ActiveTab, Transaction } from './types';
import { usePosStore } from './store/usePosStore';
import { LoginView } from './components/LoginView';
import { PosView } from './components/PosView';
import { InventoryView } from './components/InventoryView';
import { CashFlowView } from './components/CashFlowView';
import { HistoryView } from './components/HistoryView';
import { ReportsView } from './components/ReportsView';
import { SettingsView } from './components/SettingsView';
import { ReceiptView } from './components/ReceiptView';

export function App() {
  const {
    owner,
    managedUsers,
    authLoading,
    dataLoading,
    products,
    transactions,
    heldOrders,
    adjustments,
    cashExpenses,
    settings,
    colorScheme,
    setColorScheme,
    login,
    logout,
    updateOwnerAccount,
    createManagedUser,
    deleteManagedUser,
    upsertProduct,
    deleteProduct,
    clearSampleProducts,
    adjustStock,
    completeSale,
    exchangeItemSize,
    refundTransaction,
    holdOrder,
    removeHeldOrder,
    addCashExpense,
    deleteCashExpense,
    updateSettings,
    exportBackupJson,
    importBackupJson,
  } = usePosStore();

  const [activeTab, setActiveTab] = useState<ActiveTab>('pos');
  const [toastMessage, setToastMessage] = useState('');
  const [printingTrx, setPrintingTrx] = useState<Transaction | null>(null);

  const lowStockCount = useMemo(
    () =>
      products.filter((p) =>
        Object.values(p.sizes).some((qty) => qty <= settings.lowStockThreshold)
      ).length,
    [products, settings.lowStockThreshold]
  );

  const notify = (msg: string) => {
    setToastMessage(msg);
  };

  useEffect(() => {
    if (!toastMessage) return;
    const t = setTimeout(() => setToastMessage(''), 3500);
    return () => clearTimeout(t);
  }, [toastMessage]);

  const handlePrintTransaction = (trx: Transaction) => {
    setPrintingTrx(trx);
    setTimeout(() => {
      window.print();
    }, 80);
  };

  if (authLoading || (owner && dataLoading && products.length === 0 && transactions.length === 0)) {
    return (
      <main className="login-page">
        <div className="card" style={{ padding: '2rem', textAlign: 'center' }}>
          <p style={{ margin: 0, fontWeight: 700 }}>Menghubungkan ke database POS Bunda Aci...</p>
        </div>
      </main>
    );
  }

  if (!owner) {
    return <LoginView onLogin={login} />;
  }

  const navItems: {
    id: ActiveTab;
    label: string;
    icon: typeof ShoppingCart;
    badge?: number;
  }[] = [
    { id: 'pos', label: 'Kasir', icon: ShoppingCart },
    {
      id: 'inventory',
      label: 'Stok & Produk',
      icon: Package,
      badge: lowStockCount > 0 ? lowStockCount : undefined,
    },
    { id: 'cashflow', label: 'Kas & Saldo', icon: Wallet },
    { id: 'history', label: 'Riwayat Nota', icon: History },
    { id: 'reports', label: 'Laporan', icon: BarChart3 },
    { id: 'settings', label: 'Pengaturan', icon: Settings },
  ];

  return (
    <>
      <div className="app-shell">
        <a href="#main-workspace" className="skip-link visually-hidden">
          Langsung ke area kerja utama
        </a>

        <header className="topbar">
          <div className="topbar-inner">
            <div className="brand">
              <div className="brand-mark" aria-hidden="true">
                <Footprints size={24} />
              </div>
              <div>
                <p className="brand-title">{settings.storeName}</p>
                <p className="brand-subtitle">{settings.tagline}</p>
              </div>
            </div>

            <nav className="main-nav" aria-label="Menu Utama POS">
              {navItems.map((item) => {
                const Icon = item.icon;
                const isActive = activeTab === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    className="nav-tab"
                    aria-current={isActive ? 'page' : undefined}
                    onClick={() => setActiveTab(item.id)}
                  >
                    <Icon size={18} aria-hidden="true" />
                    <span>{item.label}</span>
                    {item.badge ? (
                      <span className="nav-badge" title="Model dengan ukuran menipis">
                        {item.badge}
                      </span>
                    ) : null}
                  </button>
                );
              })}
            </nav>

            <div className="topbar-meta">
              <span className="cashier-pill">
                <UserCheck size={16} aria-hidden="true" />
                {owner.displayName} ({owner.role === 'admin' ? 'Admin' : 'Pemilik'})
              </span>
              <button
                type="button"
                className="btn btn-sm"
                onClick={logout}
                title="Keluar dari sistem POS"
              >
                <LogOut size={15} aria-hidden="true" />
                Keluar
              </button>
            </div>
          </div>
        </header>

        <main id="main-workspace" className="main-content" tabIndex={-1}>
          {activeTab === 'pos' ? (
            <PosView
              products={products}
              heldOrders={heldOrders}
              settings={settings}
              onCompleteSale={completeSale}
              onHoldOrder={holdOrder}
              onRemoveHeldOrder={removeHeldOrder}
              onPrintTransaction={handlePrintTransaction}
              onNotify={notify}
            />
          ) : null}

          {activeTab === 'inventory' ? (
            <InventoryView
              userRole={owner.role}
              products={products}
              adjustments={adjustments}
              settings={settings}
              onUpsertProduct={upsertProduct}
              onDeleteProduct={deleteProduct}
              onClearSampleProducts={clearSampleProducts}
              onAdjustStock={adjustStock}
              onNotify={notify}
            />
          ) : null}

          {activeTab === 'cashflow' ? (
            <CashFlowView
              transactions={transactions}
              cashExpenses={cashExpenses}
              onAddExpense={addCashExpense}
              onDeleteExpense={deleteCashExpense}
              onNotify={notify}
            />
          ) : null}

          {activeTab === 'history' ? (
            <HistoryView
              transactions={transactions}
              products={products}
              settings={settings}
              onExchangeSize={exchangeItemSize}
              onRefundTransaction={refundTransaction}
              onPrintTransaction={handlePrintTransaction}
              onNotify={notify}
            />
          ) : null}

          {activeTab === 'reports' ? (
            <ReportsView
              transactions={transactions}
              cashExpenses={cashExpenses}
              products={products}
              settings={settings}
              onNotify={notify}
            />
          ) : null}

          {activeTab === 'settings' ? (
            <SettingsView
              owner={owner}
              managedUsers={managedUsers}
              settings={settings}
              colorScheme={colorScheme}
              onUpdateSettings={updateSettings}
              onUpdateOwnerAccount={updateOwnerAccount}
              onCreateUser={createManagedUser}
              onDeleteUser={deleteManagedUser}
              onChangeColorScheme={setColorScheme}
              onExportBackup={exportBackupJson}
              onImportBackup={importBackupJson}
              onNotify={notify}
            />
          ) : null}
        </main>
      </div>

      {/* Live Status Toast */}
      <div role="status" aria-live="polite">
        {toastMessage ? <div className="toast-banner">{toastMessage}</div> : null}
      </div>

      {/* Area khusus cetak thermal / struk */}
      {printingTrx ? (
        <div className="print-only-root" aria-hidden="true">
          <ReceiptView transaction={printingTrx} settings={settings} />
        </div>
      ) : null}
    </>
  );
}

export default App;

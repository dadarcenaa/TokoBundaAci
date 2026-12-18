import { useCallback, useEffect, useState } from 'react';
import {
  DEFAULT_SETTINGS,
} from '../data/seed';
import type {
  CartItem,
  CashExpense,
  CashSource,
  ColorSchemePreference,
  ExpenseCategory,
  HeldOrder,
  ManagedUser,
  OwnerUser,
  PaymentMethod,
  Product,
  StockAdjustment,
  StoreSettings,
  Transaction,
  UserRole,
} from '../types';

const COLOR_SCHEME_KEY = 'bunda_aci_color_scheme';

function readColorScheme(): ColorSchemePreference {
  try {
    const val = localStorage.getItem(COLOR_SCHEME_KEY);
    if (val === 'light' || val === 'dark') return val;
  } catch {
    // Ignore
  }
  return 'system';
}

function applyColorSchemeToMeta(pref: ColorSchemePreference): void {
  const meta = document.querySelector('meta[name="color-scheme"]');
  if (meta) {
    meta.setAttribute('content', pref === 'system' ? 'light dark' : pref);
  }
}

async function apiJson<T>(url: string, options?: RequestInit): Promise<T> {
  const res = await fetch(url, {
    credentials: 'include',
    headers: {
      'Content-Type': 'application/json',
      ...(options?.headers ?? {}),
    },
    ...options,
  });
  const data = (await res.json().catch(() => ({}))) as T & { error?: string };
  if (!res.ok) {
    throw new Error(data.error || `Permintaan gagal (${res.status})`);
  }
  return data;
}

export interface CompleteSaleInput {
  items: CartItem[];
  customerName: string;
  customerPhone: string;
  orderDiscount: number;
  paymentMethod: PaymentMethod;
  paidAmount: number;
  note: string;
}

export interface AddExpenseInput {
  source: CashSource;
  category: ExpenseCategory;
  amount: number;
  description: string;
}

interface BootstrapResponse {
  products: Product[];
  transactions: Transaction[];
  heldOrders: HeldOrder[];
  adjustments: StockAdjustment[];
  cashExpenses: CashExpense[];
  settings: StoreSettings;
  users?: ManagedUser[];
}

export function usePosStore() {
  const [owner, setOwner] = useState<OwnerUser | null>(null);
  const [managedUsers, setManagedUsers] = useState<ManagedUser[]>([]);
  const [authLoading, setAuthLoading] = useState(true);
  const [dataLoading, setDataLoading] = useState(false);

  const [products, setProducts] = useState<Product[]>([]);
  const [transactions, setTransactions] = useState<Transaction[]>([]);
  const [heldOrders, setHeldOrders] = useState<HeldOrder[]>([]);
  const [adjustments, setAdjustments] = useState<StockAdjustment[]>([]);
  const [cashExpenses, setCashExpenses] = useState<CashExpense[]>([]);
  const [settings, setSettings] = useState<StoreSettings>(DEFAULT_SETTINGS);

  const [colorScheme, setColorSchemeState] = useState<ColorSchemePreference>(() =>
    readColorScheme()
  );

  const loadBootstrap = useCallback(async () => {
    setDataLoading(true);
    try {
      const data = await apiJson<BootstrapResponse>('/api/bootstrap');
      setProducts(data.products);
      setTransactions(data.transactions);
      setHeldOrders(data.heldOrders);
      setAdjustments(data.adjustments);
      setCashExpenses(data.cashExpenses);
      setSettings(data.settings);
      setManagedUsers(data.users ?? []);
    } finally {
      setDataLoading(false);
    }
  }, []);

  useEffect(() => {
    let active = true;
    (async () => {
      try {
        const res = await apiJson<{ authenticated: boolean; user: OwnerUser | null }>(
          '/api/auth/me'
        );
        if (!active) return;
        if (res.authenticated && res.user) {
          setOwner(res.user);
          await loadBootstrap();
        } else {
          setOwner(null);
        }
      } catch {
        if (active) setOwner(null);
      } finally {
        if (active) setAuthLoading(false);
      }
    })();
    return () => {
      active = false;
    };
  }, [loadBootstrap]);

  useEffect(() => {
    applyColorSchemeToMeta(colorScheme);
    const onStorage = (e: StorageEvent) => {
      if (e.key === COLOR_SCHEME_KEY) {
        const next = e.newValue === 'light' || e.newValue === 'dark' ? e.newValue : 'system';
        setColorSchemeState(next);
        applyColorSchemeToMeta(next);
      }
    };
    window.addEventListener('storage', onStorage);
    return () => window.removeEventListener('storage', onStorage);
  }, [colorScheme]);

  const setColorScheme = useCallback((pref: ColorSchemePreference) => {
    setColorSchemeState(pref);
    applyColorSchemeToMeta(pref);
    try {
      if (pref === 'system') {
        localStorage.removeItem(COLOR_SCHEME_KEY);
      } else {
        localStorage.setItem(COLOR_SCHEME_KEY, pref);
      }
    } catch {
      // Ignore
    }
  }, []);

  const login = useCallback(
    async (
      username: string,
      password: string
    ): Promise<{ ok: true } | { ok: false; error: string }> => {
      try {
        const res = await apiJson<{ user: OwnerUser }>('/api/auth/login', {
          method: 'POST',
          body: JSON.stringify({ username, password }),
        });
        setOwner(res.user);
        await loadBootstrap();
        return { ok: true };
      } catch (err) {
        return { ok: false, error: (err as Error).message };
      }
    },
    [loadBootstrap]
  );

  const logout = useCallback(async () => {
    try {
      await apiJson('/api/auth/logout', { method: 'POST' });
    } catch {
      // Ignore
    }
    setOwner(null);
    setManagedUsers([]);
    setProducts([]);
    setTransactions([]);
    setHeldOrders([]);
    setAdjustments([]);
    setCashExpenses([]);
  }, []);

  const updateOwnerAccount = useCallback(
    async (payload: {
      currentPassword: string;
      newUsername: string;
      newDisplayName: string;
      newPassword?: string;
    }): Promise<{ ok: true } | { ok: false; error: string }> => {
      try {
        const res = await apiJson<{ user: OwnerUser }>('/api/auth/update-account', {
          method: 'POST',
          body: JSON.stringify(payload),
        });
        setOwner(res.user);
        setManagedUsers((prev) =>
          prev.map((u) => (u.id === res.user.id ? { ...u, ...res.user } : u))
        );
        return { ok: true };
      } catch (err) {
        return { ok: false, error: (err as Error).message };
      }
    },
    []
  );

  const createManagedUser = useCallback(
    async (payload: {
      username: string;
      displayName: string;
      password: string;
      role: UserRole;
    }): Promise<{ ok: true } | { ok: false; error: string }> => {
      try {
        const res = await apiJson<{ users: ManagedUser[] }>('/api/users', {
          method: 'POST',
          body: JSON.stringify(payload),
        });
        setManagedUsers(res.users);
        return { ok: true };
      } catch (err) {
        return { ok: false, error: (err as Error).message };
      }
    },
    []
  );

  const deleteManagedUser = useCallback(
    async (userId: string): Promise<{ ok: true } | { ok: false; error: string }> => {
      try {
        const res = await apiJson<{ users: ManagedUser[] }>(`/api/users/${userId}`, {
          method: 'DELETE',
        });
        setManagedUsers(res.users);
        return { ok: true };
      } catch (err) {
        return { ok: false, error: (err as Error).message };
      }
    },
    []
  );

  const upsertProduct = useCallback(
    async (
      draft: Omit<Product, 'id' | 'createdAt' | 'updatedAt'> & { id?: string },
      password: string
    ): Promise<{ ok: true } | { ok: false; error: string }> => {
      try {
        const res = await apiJson<{ products: Product[] }>('/api/products', {
          method: 'POST',
          body: JSON.stringify({ ...draft, password }),
        });
        setProducts(res.products);
        return { ok: true };
      } catch (err) {
        return { ok: false, error: (err as Error).message };
      }
    },
    []
  );

  const deleteProduct = useCallback(
    async (
      productId: string,
      password: string
    ): Promise<{ ok: true } | { ok: false; error: string }> => {
      try {
        const res = await apiJson<{ products: Product[] }>(
          `/api/products/${productId}`,
          {
            method: 'DELETE',
            body: JSON.stringify({ password }),
          }
        );
        setProducts(res.products);
        return { ok: true };
      } catch (err) {
        return { ok: false, error: (err as Error).message };
      }
    },
    []
  );

  const clearSampleProducts = useCallback(
    async (
      password: string
    ): Promise<{ ok: true } | { ok: false; error: string }> => {
      try {
        const res = await apiJson<{ products: Product[] }>(
          '/api/products/clear-samples',
          {
            method: 'POST',
            body: JSON.stringify({ password }),
          }
        );
        setProducts(res.products);
        return { ok: true };
      } catch (err) {
        return { ok: false, error: (err as Error).message };
      }
    },
    []
  );

  const adjustStock = useCallback(
    async (
      productId: string,
      size: string,
      delta: number,
      reason: string,
      password: string
    ): Promise<{ ok: true } | { ok: false; error: string }> => {
      try {
        const res = await apiJson<{
          products: Product[];
          adjustments: StockAdjustment[];
        }>(`/api/products/${productId}/adjust-stock`, {
          method: 'POST',
          body: JSON.stringify({ size, delta, reason, password }),
        });
        setProducts(res.products);
        setAdjustments(res.adjustments);
        return { ok: true };
      } catch (err) {
        return { ok: false, error: (err as Error).message };
      }
    },
    []
  );

  const completeSale = useCallback(
    async (
      input: CompleteSaleInput
    ): Promise<
      { ok: true; transaction: Transaction } | { ok: false; error: string }
    > => {
      try {
        const res = await apiJson<{
          transaction: Transaction;
          products: Product[];
          transactions: Transaction[];
        }>('/api/transactions', {
          method: 'POST',
          body: JSON.stringify(input),
        });
        setProducts(res.products);
        setTransactions(res.transactions);
        return { ok: true, transaction: res.transaction };
      } catch (err) {
        return { ok: false, error: (err as Error).message };
      }
    },
    []
  );

  const exchangeItemSize = useCallback(
    async (
      transactionId: string,
      itemIndex: number,
      newSize: string
    ): Promise<{ ok: true } | { ok: false; error: string }> => {
      try {
        const res = await apiJson<{
          products: Product[];
          transactions: Transaction[];
        }>(`/api/transactions/${transactionId}/exchange`, {
          method: 'POST',
          body: JSON.stringify({ itemIndex, newSize }),
        });
        setProducts(res.products);
        setTransactions(res.transactions);
        return { ok: true };
      } catch (err) {
        return { ok: false, error: (err as Error).message };
      }
    },
    []
  );

  const refundTransaction = useCallback(
    async (transactionId: string, reason: string) => {
      const res = await apiJson<{
        products: Product[];
        transactions: Transaction[];
      }>(`/api/transactions/${transactionId}/refund`, {
        method: 'POST',
        body: JSON.stringify({ reason }),
      });
      setProducts(res.products);
      setTransactions(res.transactions);
    },
    []
  );

  const holdOrder = useCallback(
    async (order: Omit<HeldOrder, 'id' | 'savedAt'>) => {
      const res = await apiJson<{ heldOrders: HeldOrder[] }>('/api/held-orders', {
        method: 'POST',
        body: JSON.stringify(order),
      });
      setHeldOrders(res.heldOrders);
    },
    []
  );

  const removeHeldOrder = useCallback(async (id: string) => {
    const res = await apiJson<{ heldOrders: HeldOrder[] }>(`/api/held-orders/${id}`, {
      method: 'DELETE',
    });
    setHeldOrders(res.heldOrders);
  }, []);

  const addCashExpense = useCallback(
    async (
      input: AddExpenseInput
    ): Promise<{ ok: true } | { ok: false; error: string }> => {
      try {
        const res = await apiJson<{ cashExpenses: CashExpense[] }>(
          '/api/cash-expenses',
          {
            method: 'POST',
            body: JSON.stringify(input),
          }
        );
        setCashExpenses(res.cashExpenses);
        return { ok: true };
      } catch (err) {
        return { ok: false, error: (err as Error).message };
      }
    },
    []
  );

  const deleteCashExpense = useCallback(
    async (
      id: string,
      password: string
    ): Promise<{ ok: true } | { ok: false; error: string }> => {
      try {
        const res = await apiJson<{ cashExpenses: CashExpense[] }>(
          `/api/cash-expenses/${id}`,
          {
            method: 'DELETE',
            body: JSON.stringify({ password }),
          }
        );
        setCashExpenses(res.cashExpenses);
        return { ok: true };
      } catch (err) {
        return { ok: false, error: (err as Error).message };
      }
    },
    []
  );

  const updateSettings = useCallback(async (next: Partial<StoreSettings>) => {
    const res = await apiJson<{ settings: StoreSettings }>('/api/settings', {
      method: 'PUT',
      body: JSON.stringify(next),
    });
    setSettings(res.settings);
  }, []);

  const exportBackupJson = useCallback(async (): Promise<string> => {
    const data = await apiJson<Record<string, unknown>>('/api/backup');
    return JSON.stringify(data, null, 2);
  }, []);

  const importBackupJson = useCallback(
    async (rawJson: string): Promise<{ ok: true } | { ok: false; error: string }> => {
      try {
        const parsed = JSON.parse(rawJson) as Record<string, unknown>;
        const data = await apiJson<BootstrapResponse>('/api/backup/restore', {
          method: 'POST',
          body: JSON.stringify(parsed),
        });
        setProducts(data.products);
        setTransactions(data.transactions);
        setHeldOrders(data.heldOrders);
        setAdjustments(data.adjustments);
        setCashExpenses(data.cashExpenses);
        setSettings(data.settings);
        return { ok: true };
      } catch (err) {
        return { ok: false, error: (err as Error).message };
      }
    },
    []
  );

  return {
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
  };
}

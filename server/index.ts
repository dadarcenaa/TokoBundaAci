import { randomUUID } from 'node:crypto';
import { existsSync } from 'node:fs';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import express, { type NextFunction, type Request, type Response } from 'express';
import {
  clearSessionCookie,
  createSession,
  getSessionUser,
  hashPassword,
  requireOwnerAuth,
  requireOwnerRoleOnly,
  setSessionCookie,
  verifyPassword,
  type AuthenticatedRequest,
} from './auth.js';
import { INITIAL_SETTINGS, openDatabase, type DbClient } from './db.js';
import type {
  CartItem,
  CashExpense,
  CashSource,
  ExpenseCategory,
  HeldOrder,
  ManagedUser,
  PaymentMethod,
  Product,
  ProductCategory,
  StockAdjustment,
  StoreSettings,
  Transaction,
  TransactionItem,
  UserRole,
} from '../src/types.js';

function genId(prefix: string): string {
  return `${prefix}-${randomUUID().slice(0, 8)}`;
}

async function getAllManagedUsers(db: DbClient): Promise<ManagedUser[]> {
  const rows = await db.all<{
    id: string;
    username: string;
    display_name: string;
    role: string;
    created_at: string;
  }>('SELECT id, username, display_name, role, created_at FROM users ORDER BY created_at ASC');
  return rows.map((r) => ({
    id: r.id,
    username: r.username,
    displayName: r.display_name,
    role: r.role === 'admin' ? 'admin' : 'owner',
    createdAt: r.created_at,
  }));
}

async function getAllSettings(db: DbClient): Promise<StoreSettings> {
  const rows = await db.all<{ key: string; value: string }>('SELECT key, value FROM settings');
  const map = new Map(rows.map((r) => [r.key, r.value]));
  return {
    storeName: map.get('storeName') ?? INITIAL_SETTINGS.storeName,
    tagline: map.get('tagline') ?? INITIAL_SETTINGS.tagline,
    address: map.get('address') ?? INITIAL_SETTINGS.address,
    phone: map.get('phone') ?? INITIAL_SETTINGS.phone,
    cashierName: map.get('cashierName') ?? INITIAL_SETTINGS.cashierName,
    receiptFooter: map.get('receiptFooter') ?? INITIAL_SETTINGS.receiptFooter,
    lowStockThreshold: Number(
      map.get('lowStockThreshold') ?? INITIAL_SETTINGS.lowStockThreshold
    ),
  };
}

async function getAllProducts(db: DbClient): Promise<Product[]> {
  const prodRows = await db.all<{
    id: string;
    sku: string;
    name: string;
    brand: string;
    category: ProductCategory;
    color: string;
    cost_price: number;
    sell_price: number;
    created_at: string;
    updated_at: string;
  }>(
    `SELECT id, sku, name, brand, category, color, cost_price, sell_price, created_at, updated_at
     FROM products ORDER BY created_at DESC`
  );

  const sizeRows = await db.all<{ product_id: string; size: string; stock: number }>(
    'SELECT product_id, size, stock FROM product_sizes'
  );

  const sizesByProduct = new Map<string, Record<string, number>>();
  for (const s of sizeRows) {
    const map = sizesByProduct.get(s.product_id) ?? {};
    map[s.size] = Number(s.stock);
    sizesByProduct.set(s.product_id, map);
  }

  return prodRows.map((p) => ({
    id: p.id,
    sku: p.sku,
    name: p.name,
    brand: p.brand,
    category: p.category,
    color: p.color,
    costPrice: Number(p.cost_price),
    sellPrice: Number(p.sell_price),
    sizes: sizesByProduct.get(p.id) ?? {},
    createdAt: p.created_at,
    updatedAt: p.updated_at,
  }));
}

async function getAllTransactions(db: DbClient): Promise<Transaction[]> {
  const trxRows = await db.all<{
    id: string;
    invoice_no: string;
    created_at: string;
    cashier_name: string;
    customer_name: string;
    customer_phone: string;
    subtotal: number;
    order_discount: number;
    total: number;
    payment_method: PaymentMethod;
    paid_amount: number;
    change_amount: number;
    status: 'Selesai' | 'Tukar Ukuran' | 'Retur';
    note: string;
  }>(
    `SELECT id, invoice_no, created_at, cashier_name, customer_name, customer_phone,
            subtotal, order_discount, total, payment_method, paid_amount, change_amount, status, note
     FROM transactions ORDER BY created_at DESC`
  );

  const itemRows = await db.all<{
    transaction_id: string;
    product_id: string;
    sku: string;
    name: string;
    color: string;
    size: string;
    cost_price: number;
    unit_price: number;
    discount_per_unit: number;
    qty: number;
    subtotal: number;
  }>(
    `SELECT transaction_id, product_id, sku, name, color, size, cost_price, unit_price, discount_per_unit, qty, subtotal
     FROM transaction_items ORDER BY id ASC`
  );

  const itemsByTrx = new Map<string, TransactionItem[]>();
  for (const row of itemRows) {
    const list = itemsByTrx.get(row.transaction_id) ?? [];
    list.push({
      productId: row.product_id,
      sku: row.sku,
      name: row.name,
      color: row.color,
      size: row.size,
      costPrice: Number(row.cost_price),
      unitPrice: Number(row.unit_price),
      discountPerUnit: Number(row.discount_per_unit),
      qty: Number(row.qty),
      subtotal: Number(row.subtotal),
    });
    itemsByTrx.set(row.transaction_id, list);
  }

  return trxRows.map((t) => ({
    id: t.id,
    invoiceNo: t.invoice_no,
    createdAt: t.created_at,
    cashierName: t.cashier_name,
    customerName: t.customer_name,
    customerPhone: t.customer_phone,
    items: itemsByTrx.get(t.id) ?? [],
    subtotal: Number(t.subtotal),
    orderDiscount: Number(t.order_discount),
    total: Number(t.total),
    paymentMethod: t.payment_method,
    paidAmount: Number(t.paid_amount),
    changeAmount: Number(t.change_amount),
    status: t.status,
    note: t.note,
  }));
}

async function getAllHeldOrders(db: DbClient): Promise<HeldOrder[]> {
  const rows = await db.all<{
    id: string;
    label: string;
    saved_at: string;
    customer_name: string;
    customer_phone: string;
    order_discount: number;
    items_json: string;
  }>(
    'SELECT id, label, saved_at, customer_name, customer_phone, order_discount, items_json FROM held_orders ORDER BY saved_at DESC'
  );

  return rows.map((r) => ({
    id: r.id,
    label: r.label,
    savedAt: r.saved_at,
    customerName: r.customer_name,
    customerPhone: r.customer_phone,
    orderDiscount: Number(r.order_discount),
    items: JSON.parse(r.items_json) as CartItem[],
  }));
}

async function getAllAdjustments(db: DbClient): Promise<StockAdjustment[]> {
  const rows = await db.all<{
    id: string;
    product_id: string;
    product_name: string;
    size: string;
    delta: number;
    previous_stock: number;
    new_stock: number;
    reason: string;
    created_at: string;
  }>(
    `SELECT id, product_id, product_name, size, delta, previous_stock, new_stock, reason, created_at
     FROM stock_adjustments ORDER BY created_at DESC LIMIT 200`
  );

  return rows.map((r) => ({
    id: r.id,
    productId: r.product_id,
    productName: r.product_name,
    size: r.size,
    delta: Number(r.delta),
    previousStock: Number(r.previous_stock),
    newStock: Number(r.new_stock),
    reason: r.reason,
    createdAt: r.created_at,
  }));
}

async function getAllCashExpenses(db: DbClient): Promise<CashExpense[]> {
  const rows = await db.all<{
    id: string;
    created_at: string;
    source: CashSource;
    category: ExpenseCategory;
    amount: number;
    description: string;
    recorded_by: string;
  }>(
    `SELECT id, created_at, source, category, amount, description, recorded_by
     FROM cash_expenses ORDER BY created_at DESC`
  );

  return rows.map((r) => ({
    id: r.id,
    createdAt: r.created_at,
    source: r.source,
    category: r.category,
    amount: Number(r.amount),
    description: r.description,
    recordedBy: r.recorded_by,
  }));
}

// Simple per-IP login failure rate limiter
const loginAttempts = new Map<string, { count: number; resetAt: number }>();

function checkLoginRateLimit(ip: string): boolean {
  const now = Date.now();
  const entry = loginAttempts.get(ip);
  if (!entry || now > entry.resetAt) return true;
  return entry.count < 12;
}

function recordLoginFailure(ip: string): void {
  const now = Date.now();
  const entry = loginAttempts.get(ip);
  if (!entry || now > entry.resetAt) {
    loginAttempts.set(ip, { count: 1, resetAt: now + 5 * 60 * 1000 });
  } else {
    entry.count += 1;
  }
}

export function createApp() {
  let dbPromise: Promise<DbClient> | null = null;
  const getDb = (): Promise<DbClient> => {
    if (!dbPromise) {
      dbPromise = openDatabase().catch((err) => {
        dbPromise = null;
        throw err;
      });
    }
    return dbPromise;
  };

  const app = express();
  app.set('trust proxy', 1);
  app.use(express.json({ limit: '5mb' }));

  const requireAuth = requireOwnerAuth(getDb);

  const asyncHandler =
    (
      fn: (req: AuthenticatedRequest, res: Response, next: NextFunction) => Promise<void>
    ) =>
    (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
      Promise.resolve(fn(req, res, next)).catch(next);
    };

  // Healthcheck
  app.get(
    '/api/health',
    asyncHandler(async (_req, res) => {
      const db = await getDb();
      res.json({ ok: true, database: db.mode });
    })
  );

  // ---- AUTHENTICATION (OWNER ONLY) ----
  app.get(
    '/api/auth/me',
    asyncHandler(async (req, res) => {
      const db = await getDb();
      const auth = await getSessionUser(db, req);
      if (!auth) {
        res.json({ authenticated: false, user: null });
        return;
      }
      res.json({ authenticated: true, user: auth.user });
    })
  );

  app.post(
    '/api/auth/login',
    asyncHandler(async (req, res) => {
      const ip = req.ip || 'unknown';
      if (!checkLoginRateLimit(ip)) {
        res.status(429).json({
          error: 'Terlalu banyak percobaan login gagal. Coba lagi dalam 5 menit.',
        });
        return;
      }

      const db = await getDb();
      const { username, password } = (req.body ?? {}) as {
        username?: string;
        password?: string;
      };
      const cleanUser = String(username ?? '').trim().toLowerCase();
      const cleanPass = String(password ?? '');

      if (!cleanUser || !cleanPass) {
        res.status(400).json({ error: 'Username dan password wajib diisi.' });
        return;
      }

      const row = await db.get<{
        id: string;
        username: string;
        display_name: string;
        password_hash: string;
        role: string;
      }>(
        'SELECT id, username, display_name, password_hash, role FROM users WHERE lower(username) = ?',
        [cleanUser]
      );

      if (!row || !verifyPassword(cleanPass, row.password_hash)) {
        recordLoginFailure(ip);
        res.status(401).json({ error: 'Username atau password salah.' });
        return;
      }

      const normalizedRole: UserRole = row.role === 'admin' ? 'admin' : 'owner';

      loginAttempts.delete(ip);
      const { token } = await createSession(db, row.id);
      setSessionCookie(req, res, token);
      res.json({
        user: {
          id: row.id,
          username: row.username,
          displayName: row.display_name,
          role: normalizedRole,
        },
      });
    })
  );

  app.post(
    '/api/auth/logout',
    asyncHandler(async (req, res) => {
      const db = await getDb();
      const auth = await getSessionUser(db, req);
      if (auth) {
        await db.run('DELETE FROM sessions WHERE token = ?', [auth.token]);
      }
      clearSessionCookie(req, res);
      res.json({ ok: true });
    })
  );

  app.post(
    '/api/auth/update-account',
    requireAuth,
    asyncHandler(async (req, res) => {
      const db = await getDb();
      const owner = req.owner!;
      const { currentPassword, newUsername, newDisplayName, newPassword } = (req.body ??
        {}) as {
        currentPassword?: string;
        newUsername?: string;
        newDisplayName?: string;
        newPassword?: string;
      };

      const row = await db.get<{
        id: string;
        username: string;
        display_name: string;
        password_hash: string;
        role: string;
      }>('SELECT id, username, display_name, password_hash, role FROM users WHERE id = ?', [
        owner.id,
      ]);

      if (!row || !verifyPassword(String(currentPassword ?? ''), row.password_hash)) {
        res.status(400).json({ error: 'Password saat ini tidak sesuai.' });
        return;
      }

      const nextUsername = String(newUsername ?? row.username).trim().toLowerCase();
      const nextDisplayName = String(newDisplayName ?? row.display_name).trim();
      if (!nextUsername || !nextDisplayName) {
        res.status(400).json({ error: 'Username dan nama tampilan tidak boleh kosong.' });
        return;
      }

      const dup = await db.get<{ id: string }>(
        'SELECT id FROM users WHERE lower(username) = ? AND id != ?',
        [nextUsername, owner.id]
      );
      if (dup) {
        res.status(400).json({ error: 'Username sudah dipakai akun lain.' });
        return;
      }

      let nextHash = row.password_hash;
      if (newPassword && String(newPassword).length > 0) {
        if (String(newPassword).length < 6) {
          res.status(400).json({ error: 'Password baru minimal 6 karakter.' });
          return;
        }
        nextHash = hashPassword(String(newPassword));
      }

      await db.run(
        'UPDATE users SET username = ?, display_name = ?, password_hash = ? WHERE id = ?',
        [nextUsername, nextDisplayName, nextHash, owner.id]
      );

      const normalizedRole: UserRole = row.role === 'admin' ? 'admin' : 'owner';

      res.json({
        user: {
          id: owner.id,
          username: nextUsername,
          displayName: nextDisplayName,
          role: normalizedRole,
        },
      });
    })
  );

  // ---- USER & ROLE MANAGEMENT (OWNER ONLY) ----
  app.get(
    '/api/users',
    requireAuth,
    requireOwnerRoleOnly,
    asyncHandler(async (_req, res) => {
      const db = await getDb();
      res.json({ users: await getAllManagedUsers(db) });
    })
  );

  app.post(
    '/api/users',
    requireAuth,
    requireOwnerRoleOnly,
    asyncHandler(async (req, res) => {
      const db = await getDb();
      const { username, displayName, password, role } = (req.body ?? {}) as {
        username?: string;
        displayName?: string;
        password?: string;
        role?: string;
      };

      const cleanUsername = String(username ?? '').trim().toLowerCase();
      const cleanDisplay = String(displayName ?? '').trim();
      const cleanPass = String(password ?? '');
      const cleanRole: UserRole = role === 'owner' ? 'owner' : 'admin';

      if (!cleanUsername || !cleanDisplay) {
        res.status(400).json({ error: 'Username dan nama tampilan wajib diisi.' });
        return;
      }
      if (!/^[a-z0-9._-]{3,32}$/.test(cleanUsername)) {
        res.status(400).json({
          error: 'Username minimal 3 karakter (hanya huruf kecil, angka, titik, _ atau -).',
        });
        return;
      }
      if (cleanPass.length < 6) {
        res.status(400).json({ error: 'Password akun minimal 6 karakter.' });
        return;
      }

      const existing = await db.get<{ id: string }>(
        'SELECT id FROM users WHERE lower(username) = ?',
        [cleanUsername]
      );
      if (existing) {
        res.status(400).json({ error: `Username "${cleanUsername}" sudah terdaftar.` });
        return;
      }

      await db.run(
        `INSERT INTO users (id, username, display_name, password_hash, role, created_at)
         VALUES (?, ?, ?, ?, ?, ?)`,
        [
          genId('usr'),
          cleanUsername,
          cleanDisplay,
          hashPassword(cleanPass),
          cleanRole,
          new Date().toISOString(),
        ]
      );

      res.json({ users: await getAllManagedUsers(db) });
    })
  );

  app.delete(
    '/api/users/:id',
    requireAuth,
    requireOwnerRoleOnly,
    asyncHandler(async (req, res) => {
      const db = await getDb();
      const targetId = String(req.params.id);
      if (targetId === req.owner?.id) {
        res.status(400).json({ error: 'Tidak dapat menghapus akun yang sedang aktif login.' });
        return;
      }

      const target = await db.get<{ id: string; role: string }>(
        'SELECT id, role FROM users WHERE id = ?',
        [targetId]
      );
      if (!target) {
        res.status(404).json({ error: 'Akun pengguna tidak ditemukan.' });
        return;
      }
      if (target.role === 'owner') {
        const ownerCnt = (await db.get<{ cnt: number }>(
          "SELECT COUNT(*) AS cnt FROM users WHERE role = 'owner'"
        )) ?? { cnt: 0 };
        if (Number(ownerCnt.cnt) <= 1) {
          res.status(400).json({ error: 'Minimal harus ada 1 akun Pemilik (Owner).' });
          return;
        }
      }

      await db.run('DELETE FROM users WHERE id = ?', [targetId]);
      res.json({ users: await getAllManagedUsers(db) });
    })
  );

  // ---- BOOTSTRAP STATE ----
  app.get(
    '/api/bootstrap',
    requireAuth,
    asyncHandler(async (req, res) => {
      const db = await getDb();
      const [products, transactions, heldOrders, adjustments, cashExpenses, settings, users] =
        await Promise.all([
          getAllProducts(db),
          getAllTransactions(db),
          getAllHeldOrders(db),
          getAllAdjustments(db),
          getAllCashExpenses(db),
          getAllSettings(db),
          req.owner?.role === 'owner' ? getAllManagedUsers(db) : Promise.resolve([]),
        ]);
      res.json({
        products,
        transactions,
        heldOrders,
        adjustments,
        cashExpenses,
        settings,
        users,
      });
    })
  );

  const verifyOwnerActionPassword = async (
    db: DbClient,
    req: AuthenticatedRequest,
    res: Response,
    password: unknown,
    actionLabel: string
  ): Promise<boolean> => {
    const cleanPass = String(password ?? '');
    if (!cleanPass) {
      res.status(400).json({
        error: `Password pemilik wajib diisi untuk ${actionLabel}.`,
      });
      return false;
    }

    const userRow = await db.get<{ password_hash: string; role: string }>(
      'SELECT password_hash, role FROM users WHERE id = ?',
      [req.owner!.id]
    );

    if (!userRow || userRow.role !== 'owner') {
      res.status(403).json({
        error: 'Akses ditolak. Hanya Pemilik (Owner) yang dapat mengubah stok.',
      });
      return false;
    }

    if (!verifyPassword(cleanPass, userRow.password_hash)) {
      res.status(403).json({
        error: `Password pemilik salah. Proses ${actionLabel} dibatalkan.`,
      });
      return false;
    }

    return true;
  };

  // ---- PRODUCTS ----
  app.post(
    '/api/products',
    requireAuth,
    requireOwnerRoleOnly,
    asyncHandler(async (req, res) => {
      const db = await getDb();
      const body = (req.body ?? {}) as Partial<Product> & { password?: string };
      if (
        !(await verifyOwnerActionPassword(
          db,
          req,
          res,
          body.password,
          body.id ? 'mengedit produk & stok' : 'menambah produk & stok'
        ))
      ) {
        return;
      }

      const sku = String(body.sku ?? '').trim().toUpperCase();
      const name = String(body.name ?? '').trim();
      const brand = String(body.brand ?? 'Bunda Aci Collection').trim();
      const category = String(body.category ?? 'Sepatu Sekolah') as ProductCategory;
      const color = String(body.color ?? '-').trim();
      const costPrice = Math.max(0, Math.round(Number(body.costPrice ?? 0)));
      const sellPrice = Math.max(0, Math.round(Number(body.sellPrice ?? 0)));
      const sizes = body.sizes ?? {};

      if (!sku || !name || sellPrice <= 0 || Object.keys(sizes).length === 0) {
        res.status(400).json({
          error: 'SKU, Nama Produk, Harga Jual (>0), dan minimal 1 ukuran wajib diisi.',
        });
        return;
      }

      const nowIso = new Date().toISOString();
      const id = body.id ? String(body.id) : genId('prd');

      await db.transaction(async (tx) => {
        const exists = await tx.get('SELECT id FROM products WHERE id = ?', [id]);
        if (exists) {
          await tx.run(
            `UPDATE products
             SET sku = ?, name = ?, brand = ?, category = ?, color = ?, cost_price = ?, sell_price = ?, updated_at = ?
             WHERE id = ?`,
            [sku, name, brand, category, color, costPrice, sellPrice, nowIso, id]
          );
          await tx.run('DELETE FROM product_sizes WHERE product_id = ?', [id]);
        } else {
          await tx.run(
            `INSERT INTO products (id, sku, name, brand, category, color, cost_price, sell_price, created_at, updated_at)
             VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
            [id, sku, name, brand, category, color, costPrice, sellPrice, nowIso, nowIso]
          );
        }

        for (const [sizeKey, qty] of Object.entries(sizes)) {
          const cleanSize = sizeKey.trim();
          if (!cleanSize) continue;
          await tx.run('INSERT INTO product_sizes (product_id, size, stock) VALUES (?, ?, ?)', [
            id,
            cleanSize,
            Math.max(0, Math.round(Number(qty) || 0)),
          ]);
        }
      });

      res.json({ products: await getAllProducts(db) });
    })
  );

  app.delete(
    '/api/products/:id',
    requireAuth,
    requireOwnerRoleOnly,
    asyncHandler(async (req, res) => {
      const db = await getDb();
      const { password } = (req.body ?? {}) as { password?: string };
      if (!(await verifyOwnerActionPassword(db, req, res, password, 'menghapus produk'))) {
        return;
      }
      await db.run('DELETE FROM products WHERE id = ?', [String(req.params.id)]);
      res.json({ products: await getAllProducts(db) });
    })
  );

  app.post(
    '/api/products/clear-samples',
    requireAuth,
    requireOwnerRoleOnly,
    asyncHandler(async (req, res) => {
      const db = await getDb();
      const { password } = (req.body ?? {}) as { password?: string };
      if (
        !(await verifyOwnerActionPassword(
          db,
          req,
          res,
          password,
          'mengosongkan katalog produk'
        ))
      ) {
        return;
      }
      await db.run('DELETE FROM product_sizes');
      await db.run('DELETE FROM products');
      res.json({ products: [] });
    })
  );

  app.post(
    '/api/products/:id/adjust-stock',
    requireAuth,
    requireOwnerRoleOnly,
    asyncHandler(async (req, res) => {
      const db = await getDb();
      const productId = String(req.params.id);
      const { size, delta, reason, password } = (req.body ?? {}) as {
        size?: string;
        delta?: number;
        reason?: string;
        password?: string;
      };

      if (!(await verifyOwnerActionPassword(db, req, res, password, 'memodifikasi stok'))) {
        return;
      }

      const cleanSize = String(size ?? '').trim();
      const numDelta = Math.trunc(Number(delta ?? 0));
      if (!cleanSize || numDelta === 0) {
        res.status(400).json({ error: 'Ukuran dan jumlah penyesuaian tidak valid.' });
        return;
      }

      const prod = await db.get<{ id: string; name: string }>(
        'SELECT id, name FROM products WHERE id = ?',
        [productId]
      );
      if (!prod) {
        res.status(404).json({ error: 'Produk tidak ditemukan.' });
        return;
      }

      const sizeRow = await db.get<{ stock: number }>(
        'SELECT stock FROM product_sizes WHERE product_id = ? AND size = ?',
        [productId, cleanSize]
      );

      const prevStock = Number(sizeRow?.stock ?? 0);
      const nextStock = Math.max(0, prevStock + numDelta);
      const actualDelta = nextStock - prevStock;
      const nowIso = new Date().toISOString();

      await db.transaction(async (tx) => {
        await tx.run(
          `INSERT INTO product_sizes (product_id, size, stock) VALUES (?, ?, ?)
           ON CONFLICT(product_id, size) DO UPDATE SET stock = excluded.stock`,
          [productId, cleanSize, nextStock]
        );

        await tx.run('UPDATE products SET updated_at = ? WHERE id = ?', [nowIso, productId]);

        if (actualDelta !== 0) {
          await tx.run(
            `INSERT INTO stock_adjustments (id, product_id, product_name, size, delta, previous_stock, new_stock, reason, created_at)
             VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
            [
              genId('adj'),
              productId,
              prod.name,
              cleanSize,
              actualDelta,
              prevStock,
              nextStock,
              String(reason ?? 'Penyesuaian stok').trim() || 'Penyesuaian stok',
              nowIso,
            ]
          );
        }
      });

      res.json({
        products: await getAllProducts(db),
        adjustments: await getAllAdjustments(db),
      });
    })
  );

  // ---- TRANSACTIONS ----
  app.post(
    '/api/transactions',
    requireAuth,
    asyncHandler(async (req, res) => {
      const db = await getDb();
      const {
        items = [],
        customerName = '',
        customerPhone = '',
        orderDiscount = 0,
        paymentMethod = 'Tunai',
        paidAmount = 0,
        note = '',
      } = (req.body ?? {}) as {
        items?: CartItem[];
        customerName?: string;
        customerPhone?: string;
        orderDiscount?: number;
        paymentMethod?: PaymentMethod;
        paidAmount?: number;
        note?: string;
      };

      if (!Array.isArray(items) || items.length === 0) {
        res.status(400).json({ error: 'Keranjang belanja masih kosong.' });
        return;
      }

      const settings = await getAllSettings(db);
      const nowIso = new Date().toISOString();

      let validationError: string | null = null;
      let createdTransaction: Transaction | null = null;

      await db.transaction(async (tx) => {
        const trxItems: TransactionItem[] = [];
        for (const item of items) {
          if (item.isManual) {
            const name = String(item.name ?? '').trim();
            const unitPrice = Math.max(0, Math.round(Number(item.unitPrice ?? 0)));
            const qty = Math.max(1, Math.round(Number(item.qty ?? 1)));
            const discountPerUnit = Math.max(
              0,
              Math.min(unitPrice, Math.round(Number(item.discountPerUnit ?? 0)))
            );
            if (!name || unitPrice <= 0) {
              validationError = 'Produk input manual harus memiliki nama dan harga jual.';
              throw new Error('VALIDATION');
            }
            const netUnit = Math.max(0, unitPrice - discountPerUnit);
            trxItems.push({
              productId: '',
              sku: String(item.sku ?? '').trim(),
              name,
              color: '-',
              size: String(item.size ?? '-').trim() || '-',
              costPrice: 0,
              unitPrice,
              discountPerUnit,
              qty,
              subtotal: netUnit * qty,
            });
            continue;
          }

          const prod = await tx.get<{
            id: string;
            name: string;
            sku: string;
            color: string;
            cost_price: number;
            sell_price: number;
          }>(
            'SELECT id, name, sku, color, cost_price, sell_price FROM products WHERE id = ?',
            [item.productId]
          );

          if (!prod) {
            validationError = `Produk "${item.name}" tidak ditemukan.`;
            throw new Error('VALIDATION');
          }

          const sizeRow = await tx.get<{ stock: number }>(
            'SELECT stock FROM product_sizes WHERE product_id = ? AND size = ?',
            [item.productId, item.size]
          );

          const avail = Number(sizeRow?.stock ?? 0);
          if (item.qty > avail) {
            validationError = `Stok ${prod.name} ukuran ${item.size} tersisa ${avail} pasang.`;
            throw new Error('VALIDATION');
          }

          const netUnit = Math.max(0, item.unitPrice - (item.discountPerUnit || 0));
          trxItems.push({
            productId: prod.id,
            sku: prod.sku,
            name: prod.name,
            color: prod.color,
            size: item.size,
            costPrice: Number(prod.cost_price),
            unitPrice: item.unitPrice,
            discountPerUnit: item.discountPerUnit || 0,
            qty: item.qty,
            subtotal: netUnit * item.qty,
          });

          await tx.run(
            'UPDATE product_sizes SET stock = stock - ? WHERE product_id = ? AND size = ?',
            [item.qty, prod.id, item.size]
          );
          await tx.run('UPDATE products SET updated_at = ? WHERE id = ?', [nowIso, prod.id]);
        }

        const subtotal = trxItems.reduce((s, i) => s + i.subtotal, 0);
        const safeOrderDiscount = Math.min(subtotal, Math.max(0, Math.round(orderDiscount)));
        const total = Math.max(0, subtotal - safeOrderDiscount);
        const paid =
          paymentMethod === 'Tunai' ? Math.max(0, Math.round(paidAmount)) : total;

        if (paymentMethod === 'Tunai' && paid < total) {
          validationError = 'Nominal bayar tunai kurang dari total belanja.';
          throw new Error('VALIDATION');
        }

        const changeAmount = Math.max(0, paid - total);
        const countRow = (await tx.get<{ cnt: number }>(
          'SELECT COUNT(*) AS cnt FROM transactions'
        )) ?? { cnt: 0 };
        const invoiceNo = `INV-BA-${String(Number(countRow.cnt) + 1).padStart(4, '0')}`;
        const trxId = genId('trx');
        const cashierName = settings.cashierName || req.owner?.displayName || 'Pemilik';

        await tx.run(
          `INSERT INTO transactions (
            id, invoice_no, created_at, cashier_name, customer_name, customer_phone,
            subtotal, order_discount, total, payment_method, paid_amount, change_amount, status, note
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'Selesai', ?)`,
          [
            trxId,
            invoiceNo,
            nowIso,
            cashierName,
            customerName.trim() || 'Pelanggan Umum',
            customerPhone.trim(),
            subtotal,
            safeOrderDiscount,
            total,
            paymentMethod,
            paid,
            changeAmount,
            note.trim(),
          ]
        );

        for (const ti of trxItems) {
          await tx.run(
            `INSERT INTO transaction_items (
              transaction_id, product_id, sku, name, color, size, cost_price, unit_price, discount_per_unit, qty, subtotal
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
            [
              trxId,
              ti.productId,
              ti.sku,
              ti.name,
              ti.color,
              ti.size,
              ti.costPrice,
              ti.unitPrice,
              ti.discountPerUnit,
              ti.qty,
              ti.subtotal,
            ]
          );
        }

        createdTransaction = {
          id: trxId,
          invoiceNo,
          createdAt: nowIso,
          cashierName,
          customerName: customerName.trim() || 'Pelanggan Umum',
          customerPhone: customerPhone.trim(),
          items: trxItems,
          subtotal,
          orderDiscount: safeOrderDiscount,
          total,
          paymentMethod,
          paidAmount: paid,
          changeAmount,
          status: 'Selesai',
          note: note.trim(),
        };
      }).catch((err: Error) => {
        if (err.message === 'VALIDATION' && validationError) {
          res.status(400).json({ error: validationError });
          return;
        }
        throw err;
      });

      if (!createdTransaction) return;

      res.json({
        transaction: createdTransaction,
        products: await getAllProducts(db),
        transactions: await getAllTransactions(db),
      });
    })
  );

  app.post(
    '/api/transactions/:id/exchange',
    requireAuth,
    asyncHandler(async (req, res) => {
      const db = await getDb();
      const trxId = String(req.params.id);
      const { itemIndex, newSize } = (req.body ?? {}) as {
        itemIndex?: number;
        newSize?: string;
      };

      const transactions = await getAllTransactions(db);
      const trx = transactions.find((t) => t.id === trxId);
      if (!trx) {
        res.status(404).json({ error: 'Transaksi tidak ditemukan.' });
        return;
      }
      if (trx.status === 'Retur') {
        res.status(400).json({ error: 'Transaksi yang sudah diretur tidak dapat ditukar.' });
        return;
      }
      const idx = Number(itemIndex ?? 0);
      const targetItem = trx.items[idx];
      if (!targetItem || !newSize) {
        res.status(400).json({ error: 'Item atau ukuran pengganti tidak valid.' });
        return;
      }
      if (targetItem.size === newSize) {
        res.status(400).json({ error: 'Ukuran baru sama dengan ukuran sebelumnya.' });
        return;
      }
      if (!targetItem.productId) {
        res.status(400).json({
          error: 'Produk input manual tidak memiliki stok dan tidak dapat ditukar ukuran.',
        });
        return;
      }

      const newSizeRow = await db.get<{ stock: number }>(
        'SELECT stock FROM product_sizes WHERE product_id = ? AND size = ?',
        [targetItem.productId, newSize]
      );

      const availNew = Number(newSizeRow?.stock ?? 0);
      if (availNew < targetItem.qty) {
        res.status(400).json({
          error: `Stok ukuran ${newSize} hanya tersisa ${availNew} pasang.`,
        });
        return;
      }

      const itemRows = await db.all<{ id: number }>(
        'SELECT id FROM transaction_items WHERE transaction_id = ? ORDER BY id ASC',
        [trxId]
      );
      const dbItemId = itemRows[idx]?.id;
      if (!dbItemId) {
        res.status(404).json({ error: 'Baris item transaksi tidak ditemukan.' });
        return;
      }

      const nowIso = new Date().toISOString();
      const exchangeNote = `Tukar ukuran ${targetItem.name}: ${targetItem.size} → ${newSize}`;
      const nextNote = trx.note ? `${trx.note} | ${exchangeNote}` : exchangeNote;

      await db.transaction(async (tx) => {
        await tx.run(
          `INSERT INTO product_sizes (product_id, size, stock) VALUES (?, ?, ?)
           ON CONFLICT(product_id, size) DO UPDATE SET stock = stock + excluded.stock`,
          [targetItem.productId, targetItem.size, targetItem.qty]
        );

        await tx.run(
          'UPDATE product_sizes SET stock = MAX(0, stock - ?) WHERE product_id = ? AND size = ?',
          [targetItem.qty, targetItem.productId, newSize]
        );

        await tx.run('UPDATE products SET updated_at = ? WHERE id = ?', [
          nowIso,
          targetItem.productId,
        ]);

        await tx.run('UPDATE transaction_items SET size = ? WHERE id = ?', [newSize, dbItemId]);
        await tx.run("UPDATE transactions SET status = 'Tukar Ukuran', note = ? WHERE id = ?", [
          nextNote,
          trxId,
        ]);
      });

      res.json({
        products: await getAllProducts(db),
        transactions: await getAllTransactions(db),
      });
    })
  );

  app.post(
    '/api/transactions/:id/refund',
    requireAuth,
    asyncHandler(async (req, res) => {
      const db = await getDb();
      const trxId = String(req.params.id);
      const { reason } = (req.body ?? {}) as { reason?: string };

      const transactions = await getAllTransactions(db);
      const trx = transactions.find((t) => t.id === trxId);
      if (!trx || trx.status === 'Retur') {
        res.status(400).json({ error: 'Transaksi tidak ditemukan atau sudah diretur.' });
        return;
      }

      const nowIso = new Date().toISOString();
      const refundNote = `Retur: ${String(reason ?? 'Dibatalkan').trim() || 'Dibatalkan'}`;
      const nextNote = trx.note ? `${trx.note} | ${refundNote}` : refundNote;

      await db.transaction(async (tx) => {
        for (const item of trx.items) {
          if (!item.productId) continue;
          await tx.run(
            `INSERT INTO product_sizes (product_id, size, stock) VALUES (?, ?, ?)
             ON CONFLICT(product_id, size) DO UPDATE SET stock = stock + excluded.stock`,
            [item.productId, item.size, item.qty]
          );
          await tx.run('UPDATE products SET updated_at = ? WHERE id = ?', [
            nowIso,
            item.productId,
          ]);
        }
        await tx.run("UPDATE transactions SET status = 'Retur', note = ? WHERE id = ?", [
          nextNote,
          trxId,
        ]);
      });

      res.json({
        products: await getAllProducts(db),
        transactions: await getAllTransactions(db),
      });
    })
  );

  // ---- HELD ORDERS ----
  app.post(
    '/api/held-orders',
    requireAuth,
    asyncHandler(async (req, res) => {
      const db = await getDb();
      const {
        label,
        customerName = '',
        customerPhone = '',
        orderDiscount = 0,
        items = [],
      } = (req.body ?? {}) as Partial<HeldOrder>;
      if (!label || !Array.isArray(items) || items.length === 0) {
        res.status(400).json({ error: 'Data pesanan tertahan tidak valid.' });
        return;
      }
      const id = genId('hold');
      const savedAt = new Date().toISOString();
      await db.run(
        `INSERT INTO held_orders (id, label, saved_at, customer_name, customer_phone, order_discount, items_json)
         VALUES (?, ?, ?, ?, ?, ?, ?)`,
        [
          id,
          label.trim(),
          savedAt,
          customerName.trim(),
          customerPhone.trim(),
          Math.max(0, Math.round(orderDiscount)),
          JSON.stringify(items),
        ]
      );
      res.json({ heldOrders: await getAllHeldOrders(db) });
    })
  );

  app.delete(
    '/api/held-orders/:id',
    requireAuth,
    asyncHandler(async (req, res) => {
      const db = await getDb();
      await db.run('DELETE FROM held_orders WHERE id = ?', [String(req.params.id)]);
      res.json({ heldOrders: await getAllHeldOrders(db) });
    })
  );

  // ---- CASH EXPENSES / PENGAMBILAN UANG PENJUALAN ----
  app.post(
    '/api/cash-expenses',
    requireAuth,
    asyncHandler(async (req, res) => {
      const db = await getDb();
      const { source, category, amount, description } = (req.body ?? {}) as {
        source?: CashSource;
        category?: ExpenseCategory;
        amount?: number;
        description?: string;
      };

      const numAmount = Math.round(Number(amount ?? 0));
      if (!numAmount || numAmount <= 0) {
        res.status(400).json({ error: 'Nominal pengambilan uang harus lebih dari Rp 0.' });
        return;
      }

      const cleanSource: CashSource = source === 'Non-Tunai' ? 'Non-Tunai' : 'Kas Tunai';
      const cleanCategory = String(category ?? 'Lainnya') as ExpenseCategory;
      const cleanDesc = String(description ?? '').trim();
      if (!cleanDesc) {
        res.status(400).json({ error: 'Keterangan kebutuhan pengambilan uang wajib diisi.' });
        return;
      }

      const id = genId('exp');
      const nowIso = new Date().toISOString();
      const recordedBy = req.owner?.displayName ?? 'Pemilik';

      await db.run(
        `INSERT INTO cash_expenses (id, created_at, source, category, amount, description, recorded_by)
         VALUES (?, ?, ?, ?, ?, ?, ?)`,
        [id, nowIso, cleanSource, cleanCategory, numAmount, cleanDesc, recordedBy]
      );

      res.json({ cashExpenses: await getAllCashExpenses(db) });
    })
  );

  app.delete(
    '/api/cash-expenses/:id',
    requireAuth,
    asyncHandler(async (req, res) => {
      const db = await getDb();
      const owner = req.owner!;
      const { password } = (req.body ?? {}) as { password?: string };
      const cleanPass = String(password ?? '');

      if (!cleanPass) {
        res.status(400).json({
          error: 'Password akun wajib diisi untuk menghapus riwayat kas saldo.',
        });
        return;
      }

      const userRow = await db.get<{ password_hash: string }>(
        'SELECT password_hash FROM users WHERE id = ?',
        [owner.id]
      );

      if (!userRow || !verifyPassword(cleanPass, userRow.password_hash)) {
        res.status(403).json({
          error: 'Password akun salah. Penghapusan riwayat kas dibatalkan.',
        });
        return;
      }

      const result = await db.run('DELETE FROM cash_expenses WHERE id = ?', [
        String(req.params.id),
      ]);

      if (result.changes === 0) {
        res.status(404).json({ error: 'Catatan riwayat kas tidak ditemukan.' });
        return;
      }

      res.json({ cashExpenses: await getAllCashExpenses(db) });
    })
  );

  // ---- SETTINGS & BACKUP ----
  app.put(
    '/api/settings',
    requireAuth,
    asyncHandler(async (req, res) => {
      const db = await getDb();
      const body = (req.body ?? {}) as Partial<StoreSettings>;
      const current = await getAllSettings(db);
      const merged: StoreSettings = {
        ...current,
        ...body,
        lowStockThreshold: Math.max(
          0,
          Math.round(Number(body.lowStockThreshold ?? current.lowStockThreshold))
        ),
      };
      for (const [k, v] of Object.entries(merged)) {
        await db.run(
          `INSERT INTO settings (key, value) VALUES (?, ?)
           ON CONFLICT(key) DO UPDATE SET value = excluded.value`,
          [k, String(v)]
        );
      }
      res.json({ settings: await getAllSettings(db) });
    })
  );

  app.get(
    '/api/backup',
    requireAuth,
    asyncHandler(async (_req, res) => {
      const db = await getDb();
      const [products, transactions, heldOrders, adjustments, cashExpenses, settings] =
        await Promise.all([
          getAllProducts(db),
          getAllTransactions(db),
          getAllHeldOrders(db),
          getAllAdjustments(db),
          getAllCashExpenses(db),
          getAllSettings(db),
        ]);
      res.json({
        version: 2,
        exportedAt: new Date().toISOString(),
        products,
        transactions,
        heldOrders,
        adjustments,
        cashExpenses,
        settings,
      });
    })
  );

  app.post(
    '/api/backup/restore',
    requireAuth,
    asyncHandler(async (req, res) => {
      const db = await getDb();
      const parsed = (req.body ?? {}) as {
        products?: Product[];
        transactions?: Transaction[];
        heldOrders?: HeldOrder[];
        adjustments?: StockAdjustment[];
        cashExpenses?: CashExpense[];
        settings?: StoreSettings;
      };

      if (!Array.isArray(parsed.products) || !Array.isArray(parsed.transactions)) {
        res.status(400).json({ error: 'Format file backup JSON tidak valid.' });
        return;
      }

      await db.transaction(async (tx) => {
        await tx.run('DELETE FROM transaction_items');
        await tx.run('DELETE FROM transactions');
        await tx.run('DELETE FROM product_sizes');
        await tx.run('DELETE FROM products');
        await tx.run('DELETE FROM held_orders');
        await tx.run('DELETE FROM stock_adjustments');
        await tx.run('DELETE FROM cash_expenses');

        for (const p of parsed.products!) {
          await tx.run(
            `INSERT INTO products (id, sku, name, brand, category, color, cost_price, sell_price, created_at, updated_at)
             VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
            [
              p.id,
              p.sku,
              p.name,
              p.brand,
              p.category,
              p.color,
              p.costPrice,
              p.sellPrice,
              p.createdAt,
              p.updatedAt,
            ]
          );
          for (const [sz, qty] of Object.entries(p.sizes ?? {})) {
            await tx.run('INSERT INTO product_sizes (product_id, size, stock) VALUES (?, ?, ?)', [
              p.id,
              sz,
              qty,
            ]);
          }
        }

        for (const t of parsed.transactions!) {
          await tx.run(
            `INSERT INTO transactions (
              id, invoice_no, created_at, cashier_name, customer_name, customer_phone,
              subtotal, order_discount, total, payment_method, paid_amount, change_amount, status, note
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
            [
              t.id,
              t.invoiceNo,
              t.createdAt,
              t.cashierName,
              t.customerName,
              t.customerPhone ?? '',
              t.subtotal,
              t.orderDiscount,
              t.total,
              t.paymentMethod,
              t.paidAmount,
              t.changeAmount,
              t.status,
              t.note ?? '',
            ]
          );
          for (const it of t.items ?? []) {
            await tx.run(
              `INSERT INTO transaction_items (
                transaction_id, product_id, sku, name, color, size, cost_price, unit_price, discount_per_unit, qty, subtotal
              ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
              [
                t.id,
                it.productId,
                it.sku,
                it.name,
                it.color,
                it.size,
                it.costPrice,
                it.unitPrice,
                it.discountPerUnit,
                it.qty,
                it.subtotal,
              ]
            );
          }
        }

        if (Array.isArray(parsed.heldOrders)) {
          for (const h of parsed.heldOrders) {
            await tx.run(
              `INSERT INTO held_orders (id, label, saved_at, customer_name, customer_phone, order_discount, items_json)
               VALUES (?, ?, ?, ?, ?, ?, ?)`,
              [
                h.id,
                h.label,
                h.savedAt,
                h.customerName ?? '',
                h.customerPhone ?? '',
                h.orderDiscount ?? 0,
                JSON.stringify(h.items ?? []),
              ]
            );
          }
        }

        if (Array.isArray(parsed.adjustments)) {
          for (const a of parsed.adjustments) {
            await tx.run(
              `INSERT INTO stock_adjustments (id, product_id, product_name, size, delta, previous_stock, new_stock, reason, created_at)
               VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
              [
                a.id,
                a.productId,
                a.productName,
                a.size,
                a.delta,
                a.previousStock,
                a.newStock,
                a.reason,
                a.createdAt,
              ]
            );
          }
        }

        if (Array.isArray(parsed.cashExpenses)) {
          for (const e of parsed.cashExpenses) {
            await tx.run(
              `INSERT INTO cash_expenses (id, created_at, source, category, amount, description, recorded_by)
               VALUES (?, ?, ?, ?, ?, ?, ?)`,
              [e.id, e.createdAt, e.source, e.category, e.amount, e.description, e.recordedBy]
            );
          }
        }

        if (parsed.settings) {
          for (const [k, v] of Object.entries({ ...INITIAL_SETTINGS, ...parsed.settings })) {
            await tx.run(
              `INSERT INTO settings (key, value) VALUES (?, ?)
               ON CONFLICT(key) DO UPDATE SET value = excluded.value`,
              [k, String(v)]
            );
          }
        }
      });

      const [products, transactions, heldOrders, adjustments, cashExpenses, settings] =
        await Promise.all([
          getAllProducts(db),
          getAllTransactions(db),
          getAllHeldOrders(db),
          getAllAdjustments(db),
          getAllCashExpenses(db),
          getAllSettings(db),
        ]);
      res.json({
        products,
        transactions,
        heldOrders,
        adjustments,
        cashExpenses,
        settings,
      });
    })
  );

  // Global JSON error handler for /api routes
  app.use('/api', (err: unknown, _req: Request, res: Response, _next: NextFunction) => {
    console.error('[POS API Error]', err);
    const message = err instanceof Error ? err.message : 'Terjadi kesalahan server database.';
    res.status(500).json({ error: message });
  });

  // Serve built frontend in standalone Node production mode (not Vercel serverless)
  if (!process.env.VERCEL) {
    const distDir = resolve(process.cwd(), 'dist');
    if (existsSync(distDir)) {
      app.use(express.static(distDir));
      app.get(/^(?!\/api\/).*/, (_req, res) => {
        res.sendFile(resolve(distDir, 'index.html'));
      });
    }
  }

  return {
    app,
    getDb,
    close: async () => {
      if (dbPromise) {
        const db = await dbPromise;
        await db.close();
      }
    },
  };
}

// Start standalone HTTP server when executed directly
const currentFilePath = fileURLToPath(import.meta.url);
const isMain =
  process.argv[1] && resolve(process.argv[1]) === resolve(currentFilePath);
if (isMain) {
  const port = Number(process.env.PORT ?? 3001);
  const { app, getDb } = createApp();
  getDb()
    .then((db) => {
      app.listen(port, '0.0.0.0', () => {
        console.log(
          `POS Bunda Aci running at http://localhost:${port} (DB mode: ${db.mode})`
        );
      });
    })
    .catch((err) => {
      console.error('Failed to initialize database:', err);
      process.exit(1);
    });
}

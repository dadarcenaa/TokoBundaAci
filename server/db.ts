import { existsSync, mkdirSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { createClient, type Client, type InValue, type Transaction as LibsqlTx } from '@libsql/client/web';
import { hashPassword } from './auth.js';
import type { Product, StoreSettings } from '../src/types.js';

let envLoaded = false;
function ensureEnvLoaded(): void {
  if (envLoaded) return;
  envLoaded = true;
  if (process.env.VERCEL) return;
  const envPath = resolve(process.cwd(), '.env');
  if (existsSync(envPath) && typeof process.loadEnvFile === 'function') {
    try {
      process.loadEnvFile(envPath);
    } catch {
      // Ignore if .env cannot be loaded
    }
  }
}

export const DEFAULT_DB_PATH = resolve(
  process.cwd(),
  process.env.DB_PATH || 'data/pos_bunda_aci.sqlite'
);

export const INITIAL_SETTINGS: StoreSettings = {
  storeName: 'Toko Sepatu & Sendal Bunda Aci',
  tagline: 'Nyaman Melangkah, Harga Bersahabat',
  address: 'Jl. Pasar Baru Blok B No. 14, Kel. Sukamaju',
  phone: '0812-8899-4455',
  cashierName: 'Bunda Aci',
  receiptFooter:
    'Terima kasih telah berbelanja! Tukar ukuran maks. 3 hari dengan membawa struk & barang dalam kondisi bersih.',
  lowStockThreshold: 2,
};

export type SqlParam = string | number | null;

export interface DbClient {
  mode: 'local-sqlite' | 'turso-cloud';
  get<T = Record<string, unknown>>(sql: string, params?: SqlParam[]): Promise<T | undefined>;
  all<T = Record<string, unknown>>(sql: string, params?: SqlParam[]): Promise<T[]>;
  run(sql: string, params?: SqlParam[]): Promise<{ changes: number }>;
  exec(sql: string): Promise<void>;
  transaction<T>(fn: (tx: DbClient) => Promise<T>): Promise<T>;
  close(): Promise<void>;
}

const SCHEMA_STATEMENTS = [
  `CREATE TABLE IF NOT EXISTS users (
    id TEXT PRIMARY KEY,
    username TEXT NOT NULL UNIQUE,
    display_name TEXT NOT NULL,
    password_hash TEXT NOT NULL,
    role TEXT NOT NULL DEFAULT 'owner',
    created_at TEXT NOT NULL
  )`,
  `CREATE TABLE IF NOT EXISTS sessions (
    token TEXT PRIMARY KEY,
    user_id TEXT NOT NULL,
    expires_at TEXT NOT NULL,
    created_at TEXT NOT NULL,
    FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
  )`,
  `CREATE TABLE IF NOT EXISTS settings (
    key TEXT PRIMARY KEY,
    value TEXT NOT NULL
  )`,
  `CREATE TABLE IF NOT EXISTS products (
    id TEXT PRIMARY KEY,
    sku TEXT NOT NULL,
    name TEXT NOT NULL,
    brand TEXT NOT NULL,
    category TEXT NOT NULL,
    color TEXT NOT NULL,
    cost_price INTEGER NOT NULL DEFAULT 0,
    sell_price INTEGER NOT NULL DEFAULT 0,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
  )`,
  `CREATE TABLE IF NOT EXISTS product_sizes (
    product_id TEXT NOT NULL,
    size TEXT NOT NULL,
    stock INTEGER NOT NULL DEFAULT 0,
    PRIMARY KEY (product_id, size),
    FOREIGN KEY (product_id) REFERENCES products(id) ON DELETE CASCADE
  )`,
  `CREATE TABLE IF NOT EXISTS transactions (
    id TEXT PRIMARY KEY,
    invoice_no TEXT NOT NULL UNIQUE,
    created_at TEXT NOT NULL,
    cashier_name TEXT NOT NULL,
    customer_name TEXT NOT NULL,
    customer_phone TEXT NOT NULL DEFAULT '',
    subtotal INTEGER NOT NULL,
    order_discount INTEGER NOT NULL DEFAULT 0,
    total INTEGER NOT NULL,
    payment_method TEXT NOT NULL,
    paid_amount INTEGER NOT NULL,
    change_amount INTEGER NOT NULL DEFAULT 0,
    status TEXT NOT NULL DEFAULT 'Selesai',
    note TEXT NOT NULL DEFAULT ''
  )`,
  `CREATE TABLE IF NOT EXISTS transaction_items (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    transaction_id TEXT NOT NULL,
    product_id TEXT NOT NULL,
    sku TEXT NOT NULL,
    name TEXT NOT NULL,
    color TEXT NOT NULL,
    size TEXT NOT NULL,
    cost_price INTEGER NOT NULL DEFAULT 0,
    unit_price INTEGER NOT NULL,
    discount_per_unit INTEGER NOT NULL DEFAULT 0,
    qty INTEGER NOT NULL,
    subtotal INTEGER NOT NULL,
    FOREIGN KEY (transaction_id) REFERENCES transactions(id) ON DELETE CASCADE
  )`,
  `CREATE TABLE IF NOT EXISTS held_orders (
    id TEXT PRIMARY KEY,
    label TEXT NOT NULL,
    saved_at TEXT NOT NULL,
    customer_name TEXT NOT NULL DEFAULT '',
    customer_phone TEXT NOT NULL DEFAULT '',
    order_discount INTEGER NOT NULL DEFAULT 0,
    items_json TEXT NOT NULL
  )`,
  `CREATE TABLE IF NOT EXISTS stock_adjustments (
    id TEXT PRIMARY KEY,
    product_id TEXT NOT NULL,
    product_name TEXT NOT NULL,
    size TEXT NOT NULL,
    delta INTEGER NOT NULL,
    previous_stock INTEGER NOT NULL,
    new_stock INTEGER NOT NULL,
    reason TEXT NOT NULL,
    created_at TEXT NOT NULL
  )`,
  `CREATE TABLE IF NOT EXISTS cash_expenses (
    id TEXT PRIMARY KEY,
    created_at TEXT NOT NULL,
    source TEXT NOT NULL,
    category TEXT NOT NULL,
    amount INTEGER NOT NULL,
    description TEXT NOT NULL,
    recorded_by TEXT NOT NULL
  )`,
];

function wrapLibsqlExecutor(executor: Client | LibsqlTx): Omit<DbClient, 'transaction' | 'close'> {
  return {
    mode: 'turso-cloud',
    async get<T>(sql: string, params: SqlParam[] = []): Promise<T | undefined> {
      const res = await executor.execute({ sql, args: params as InValue[] });
      return (res.rows[0] as unknown as T) ?? undefined;
    },
    async all<T>(sql: string, params: SqlParam[] = []): Promise<T[]> {
      const res = await executor.execute({ sql, args: params as InValue[] });
      return res.rows as unknown as T[];
    },
    async run(sql: string, params: SqlParam[] = []): Promise<{ changes: number }> {
      const res = await executor.execute({ sql, args: params as InValue[] });
      return { changes: Number(res.rowsAffected ?? 0) };
    },
    async exec(sql: string): Promise<void> {
      await executor.executeMultiple(sql);
    },
  };
}

function createTursoClient(url: string, authToken?: string): DbClient {
  const client = createClient({ url, authToken });
  const base = wrapLibsqlExecutor(client);
  return {
    ...base,
    async transaction<T>(fn: (tx: DbClient) => Promise<T>): Promise<T> {
      const tx = await client.transaction('write');
      const txBase = wrapLibsqlExecutor(tx);
      const txClient: DbClient = {
        ...txBase,
        transaction: async (inner) => inner(txClient),
        close: async () => {},
      };
      try {
        const result = await fn(txClient);
        await tx.commit();
        return result;
      } catch (err) {
        try {
          await tx.rollback();
        } catch {
          // Ignore rollback failure
        }
        throw err;
      }
    },
    async close(): Promise<void> {
      client.close();
    },
  };
}

async function createLocalSqliteClient(dbPath: string): Promise<DbClient> {
  const sqliteBuiltin = ['node', 'sqlite'].join(':');
  const { DatabaseSync } = (await import(
    /* @vite-ignore */ sqliteBuiltin
  )) as typeof import('node:sqlite');
  mkdirSync(dirname(dbPath), { recursive: true });
  const sqlite = new DatabaseSync(dbPath);
  sqlite.exec('PRAGMA journal_mode = WAL;');
  sqlite.exec('PRAGMA foreign_keys = ON;');

  let txQueue = Promise.resolve();

  const client: DbClient = {
    mode: 'local-sqlite',
    async get<T>(sql: string, params: SqlParam[] = []): Promise<T | undefined> {
      return sqlite.prepare(sql).get(...params) as T | undefined;
    },
    async all<T>(sql: string, params: SqlParam[] = []): Promise<T[]> {
      return sqlite.prepare(sql).all(...params) as T[];
    },
    async run(sql: string, params: SqlParam[] = []): Promise<{ changes: number }> {
      const info = sqlite.prepare(sql).run(...params);
      return { changes: Number(info.changes ?? 0) };
    },
    async exec(sql: string): Promise<void> {
      sqlite.exec(sql);
    },
    async transaction<T>(fn: (tx: DbClient) => Promise<T>): Promise<T> {
      const runTx = async () => {
        sqlite.exec('BEGIN');
        try {
          const result = await fn(client);
          sqlite.exec('COMMIT');
          return result;
        } catch (err) {
          try {
            sqlite.exec('ROLLBACK');
          } catch {
            // Ignore
          }
          throw err;
        }
      };
      const next = txQueue.then(runTx, runTx);
      txQueue = next.then(
        () => undefined,
        () => undefined
      );
      return next;
    },
    async close(): Promise<void> {
      sqlite.close();
    },
  };

  return client;
}

function sanitizeEnvValue(raw: string | undefined, keyName: string): string | undefined {
  if (!raw) return undefined;
  let val = raw.trim();
  if (val.startsWith(`${keyName}=`)) {
    val = val.slice(keyName.length + 1).trim();
  }
  if (
    (val.startsWith('"') && val.endsWith('"')) ||
    (val.startsWith("'") && val.endsWith("'"))
  ) {
    val = val.slice(1, -1).trim();
  }
  return val || undefined;
}

export async function openDatabase(customLocalPath?: string): Promise<DbClient> {
  ensureEnvLoaded();
  const tursoUrl = sanitizeEnvValue(process.env.TURSO_DATABASE_URL, 'TURSO_DATABASE_URL');
  const tursoToken = sanitizeEnvValue(process.env.TURSO_AUTH_TOKEN, 'TURSO_AUTH_TOKEN');

  if (process.env.VERCEL && !tursoUrl && !customLocalPath) {
    throw new Error(
      'TURSO_DATABASE_URL belum diatur di Environment Variables Vercel.'
    );
  }

  const db =
    tursoUrl && !customLocalPath
      ? createTursoClient(tursoUrl, tursoToken)
      : await createLocalSqliteClient(customLocalPath ?? DEFAULT_DB_PATH);

  for (const stmt of SCHEMA_STATEMENTS) {
    await db.run(stmt);
  }

  await seedInitialData(db);
  return db;
}

async function seedInitialData(db: DbClient): Promise<void> {
  const nowIso = new Date().toISOString();
  const hoursAgo = (h: number) => new Date(Date.now() - h * 3600 * 1000).toISOString();

  // 1. Seed default owner account if none exists
  const userCount = (await db.get<{ cnt: number }>('SELECT COUNT(*) AS cnt FROM users')) ?? {
    cnt: 0,
  };
  if (Number(userCount.cnt) === 0) {
    await db.run(
      `INSERT INTO users (id, username, display_name, password_hash, role, created_at)
       VALUES (?, ?, ?, ?, 'owner', ?)`,
      ['usr-owner-1', 'bundaaci', 'Bunda Aci (Pemilik)', hashPassword('bundaaci123'), nowIso]
    );
  }

  // 2. Seed store settings if empty
  const settingCount = (await db.get<{ cnt: number }>(
    'SELECT COUNT(*) AS cnt FROM settings'
  )) ?? { cnt: 0 };
  if (Number(settingCount.cnt) === 0) {
    for (const [key, val] of Object.entries(INITIAL_SETTINGS)) {
      await db.run('INSERT INTO settings (key, value) VALUES (?, ?)', [key, String(val)]);
    }
  }

  // 3. Seed sample products across the 6 requested categories if database is brand new
  const prodCount = (await db.get<{ cnt: number }>('SELECT COUNT(*) AS cnt FROM products')) ?? {
    cnt: 0,
  };
  const trxCount = (await db.get<{ cnt: number }>(
    'SELECT COUNT(*) AS cnt FROM transactions'
  )) ?? { cnt: 0 };

  if (Number(prodCount.cnt) === 0 && Number(trxCount.cnt) === 0) {
    const sampleProducts: Omit<Product, 'createdAt' | 'updatedAt'>[] = [
      {
        id: 'prd-skl-01',
        sku: 'SKL-01',
        name: 'Sepatu Sekolah Hitam Perekat (Contoh)',
        brand: 'Pro ATT',
        category: 'Sepatu Sekolah',
        color: 'Hitam Putih',
        costPrice: 78000,
        sellPrice: 115000,
        sizes: { '29': 3, '30': 4, '31': 5, '32': 4, '33': 3, '34': 2 },
      },
      {
        id: 'prd-skl-02',
        sku: 'SKL-02',
        name: 'Sepatu Sekolah Tali Kanvas SMP/SMA (Contoh)',
        brand: 'Warrior',
        category: 'Sepatu Sekolah',
        color: 'Hitam Polos',
        costPrice: 88000,
        sellPrice: 129000,
        sizes: { '36': 3, '37': 4, '38': 5, '39': 4, '40': 3, '41': 2 },
      },
      {
        id: 'prd-pria-01',
        sku: 'SPD-01',
        name: 'Sneakers Pria Dewasa Kasual (Contoh)',
        brand: 'Ardiles',
        category: 'Sepatu Pria Dewasa',
        color: 'Hitam Abu',
        costPrice: 140000,
        sellPrice: 205000,
        sizes: { '39': 2, '40': 4, '41': 5, '42': 4, '43': 2 },
      },
      {
        id: 'prd-pria-02',
        sku: 'SPD-02',
        name: 'Pantofel Kerja Pria Kulit Sintetis (Contoh)',
        brand: 'Pakalolo',
        category: 'Sepatu Pria Dewasa',
        color: 'Hitam Kilap',
        costPrice: 165000,
        sellPrice: 245000,
        sizes: { '39': 2, '40': 3, '41': 3, '42': 2, '43': 1 },
      },
      {
        id: 'prd-wnt-01',
        sku: 'SWD-01',
        name: 'Flat Shoes Wanita Dewasa Pita (Contoh)',
        brand: 'Bunda Aci Collection',
        category: 'Sepatu Wanita Dewasa',
        color: 'Mocca',
        costPrice: 82000,
        sellPrice: 125000,
        sizes: { '36': 3, '37': 5, '38': 5, '39': 4, '40': 2 },
      },
      {
        id: 'prd-wnt-02',
        sku: 'SWD-02',
        name: 'Sneakers Wanita Dewasa Empuk (Contoh)',
        brand: 'Bunda Aci Collection',
        category: 'Sepatu Wanita Dewasa',
        color: 'Putih Tulang',
        costPrice: 112000,
        sellPrice: 165000,
        sizes: { '36': 2, '37': 4, '38': 5, '39': 3, '40': 2 },
      },
      {
        id: 'prd-snd-01',
        sku: 'SND-01',
        name: 'Sendal Selop Jelly Wanita (Contoh)',
        brand: 'Porto',
        category: 'Sendal Pria & Wanita',
        color: 'Sage Green',
        costPrice: 32000,
        sellPrice: 52000,
        sizes: { '36': 4, '37': 6, '38': 6, '39': 4, '40': 3 },
      },
      {
        id: 'prd-snd-02',
        sku: 'SND-02',
        name: 'Sendal Jepit Kulit Pria Dewasa (Contoh)',
        brand: 'Carvil',
        category: 'Sendal Pria & Wanita',
        color: 'Coklat Tua',
        costPrice: 58000,
        sellPrice: 89000,
        sizes: { '39': 3, '40': 5, '41': 5, '42': 4, '43': 2 },
      },
      {
        id: 'prd-obr-01',
        sku: 'OBR-01',
        name: 'Sendal Obral Harian Karet Tebal (Contoh)',
        brand: 'Obral Hemat',
        category: 'Sendal Obral',
        color: 'Campur / Random',
        costPrice: 14000,
        sellPrice: 25000,
        sizes: { '36': 6, '37': 8, '38': 8, '39': 6, '40': 6 },
      },
      {
        id: 'prd-obr-02',
        sku: 'OBR-02',
        name: 'Sendal Obral Selop Santai (Contoh)',
        brand: 'Obral Hemat',
        category: 'Sendal Obral',
        color: 'Hitam / Navy',
        costPrice: 18000,
        sellPrice: 30000,
        sizes: { '38': 5, '39': 6, '40': 6, '41': 5, '42': 4 },
      },
      {
        id: 'prd-imp-01',
        sku: 'IMP-01',
        name: 'Sepatu Import Sport Mesh Breathable (Contoh)',
        brand: 'Import Fashion',
        category: 'Sepatu Import',
        color: 'Beige Cream',
        costPrice: 175000,
        sellPrice: 265000,
        sizes: { '36': 2, '37': 3, '38': 4, '39': 3, '40': 2 },
      },
      {
        id: 'prd-imp-02',
        sku: 'IMP-02',
        name: 'Sepatu Import Sneakers Sol Tebal (Contoh)',
        brand: 'Import Premium',
        category: 'Sepatu Import',
        color: 'Putih Silver',
        costPrice: 195000,
        sellPrice: 295000,
        sizes: { '37': 2, '38': 3, '39': 3, '40': 2, '41': 2 },
      },
    ];

    await db.transaction(async (tx) => {
      for (const p of sampleProducts) {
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
            hoursAgo(48),
            hoursAgo(12),
          ]
        );
        for (const [size, qty] of Object.entries(p.sizes)) {
          await tx.run('INSERT INTO product_sizes (product_id, size, stock) VALUES (?, ?, ?)', [
            p.id,
            size,
            qty,
          ]);
        }
      }

      await tx.run(
        `INSERT INTO transactions (
          id, invoice_no, created_at, cashier_name, customer_name, customer_phone,
          subtotal, order_discount, total, payment_method, paid_amount, change_amount, status, note
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [
          'trx-seed-1',
          'INV-BA-0001',
          hoursAgo(4),
          'Bunda Aci',
          'Ibu Sari',
          '0813-4421-9087',
          140000,
          0,
          140000,
          'Tunai',
          150000,
          10000,
          'Selesai',
          'Contoh transaksi tunai',
        ]
      );
      await tx.run(
        `INSERT INTO transaction_items (
          transaction_id, product_id, sku, name, color, size, cost_price, unit_price, discount_per_unit, qty, subtotal
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [
          'trx-seed-1',
          'prd-skl-01',
          'SKL-01',
          'Sepatu Sekolah Hitam Perekat (Contoh)',
          'Hitam Putih',
          '31',
          78000,
          115000,
          0,
          1,
          115000,
        ]
      );
      await tx.run(
        `INSERT INTO transaction_items (
          transaction_id, product_id, sku, name, color, size, cost_price, unit_price, discount_per_unit, qty, subtotal
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [
          'trx-seed-1',
          'prd-obr-01',
          'OBR-01',
          'Sendal Obral Harian Karet Tebal (Contoh)',
          'Campur / Random',
          '38',
          14000,
          25000,
          0,
          1,
          25000,
        ]
      );

      await tx.run(
        `INSERT INTO transactions (
          id, invoice_no, created_at, cashier_name, customer_name, customer_phone,
          subtotal, order_discount, total, payment_method, paid_amount, change_amount, status, note
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [
          'trx-seed-2',
          'INV-BA-0002',
          hoursAgo(2),
          'Bunda Aci',
          'Mbak Rina',
          '',
          265000,
          0,
          265000,
          'QRIS',
          265000,
          0,
          'Selesai',
          'Contoh transaksi QRIS',
        ]
      );
      await tx.run(
        `INSERT INTO transaction_items (
          transaction_id, product_id, sku, name, color, size, cost_price, unit_price, discount_per_unit, qty, subtotal
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [
          'trx-seed-2',
          'prd-imp-01',
          'IMP-01',
          'Sepatu Import Sport Mesh Breathable (Contoh)',
          'Beige Cream',
          '38',
          175000,
          265000,
          0,
          1,
          265000,
        ]
      );

      await tx.run(
        `INSERT INTO cash_expenses (id, created_at, source, category, amount, description, recorded_by)
         VALUES (?, ?, ?, ?, ?, ?, ?)`,
        [
          'exp-seed-1',
          hoursAgo(1),
          'Kas Tunai',
          'Operasional Toko',
          25000,
          'Contoh: Beli kantong kresek & lakban toko',
          'Bunda Aci (Pemilik)',
        ]
      );
    });
  }
}

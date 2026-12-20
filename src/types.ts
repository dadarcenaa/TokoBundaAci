export type ProductCategory =
  | 'Sepatu Sekolah'
  | 'Sepatu Pria Dewasa'
  | 'Sepatu Wanita Dewasa'
  | 'Sendal Pria & Wanita'
  | 'Sendal Obral'
  | 'Sepatu Import';

export const PRODUCT_CATEGORIES: ProductCategory[] = [
  'Sepatu Sekolah',
  'Sepatu Pria Dewasa',
  'Sepatu Wanita Dewasa',
  'Sendal Pria & Wanita',
  'Sendal Obral',
  'Sepatu Import',
];

export type SizeStockMap = Record<string, number>;

export interface Product {
  id: string;
  sku: string;
  name: string;
  brand: string;
  category: ProductCategory;
  color: string;
  costPrice: number;
  sellPrice: number;
  sizes: SizeStockMap;
  createdAt: string;
  updatedAt: string;
}

export interface CartItem {
  productId: string;
  sku: string;
  name: string;
  category: ProductCategory;
  color: string;
  size: string;
  costPrice: number;
  unitPrice: number;
  discountPerUnit: number;
  qty: number;
  isManual?: boolean;
}

export type PaymentMethod = 'Tunai' | 'QRIS' | 'Transfer Bank' | 'Kartu Debit';

export const PAYMENT_METHODS: PaymentMethod[] = [
  'Tunai',
  'QRIS',
  'Transfer Bank',
  'Kartu Debit',
];

export type TransactionStatus = 'Selesai' | 'Tukar Ukuran' | 'Retur';

export interface TransactionItem {
  productId: string;
  sku: string;
  name: string;
  color: string;
  size: string;
  costPrice: number;
  unitPrice: number;
  discountPerUnit: number;
  qty: number;
  subtotal: number;
}

export interface Transaction {
  id: string;
  invoiceNo: string;
  createdAt: string;
  cashierName: string;
  customerName: string;
  customerPhone: string;
  items: TransactionItem[];
  subtotal: number;
  orderDiscount: number;
  total: number;
  paymentMethod: PaymentMethod;
  paidAmount: number;
  changeAmount: number;
  status: TransactionStatus;
  note: string;
}

export interface HeldOrder {
  id: string;
  label: string;
  savedAt: string;
  customerName: string;
  customerPhone: string;
  orderDiscount: number;
  items: CartItem[];
}

export interface StockAdjustment {
  id: string;
  productId: string;
  productName: string;
  size: string;
  delta: number;
  previousStock: number;
  newStock: number;
  reason: string;
  createdAt: string;
}

export type CashSource = 'Kas Tunai' | 'Non-Tunai';

export type ExpenseCategory =
  | 'Kulakan / Belanja Stok'
  | 'Operasional Toko'
  | 'Kebutuhan Pribadi Pemilik'
  | 'Gaji / Uang Makan'
  | 'Lainnya';

export const EXPENSE_CATEGORIES: ExpenseCategory[] = [
  'Kulakan / Belanja Stok',
  'Operasional Toko',
  'Kebutuhan Pribadi Pemilik',
  'Gaji / Uang Makan',
  'Lainnya',
];

export interface CashExpense {
  id: string;
  createdAt: string;
  source: CashSource;
  category: ExpenseCategory;
  amount: number;
  description: string;
  recordedBy: string;
}

export interface StoreSettings {
  storeName: string;
  tagline: string;
  address: string;
  phone: string;
  cashierName: string;
  receiptFooter: string;
  lowStockThreshold: number;
}

export type UserRole = 'owner' | 'admin';

export interface OwnerUser {
  id: string;
  username: string;
  displayName: string;
  role: UserRole;
}

export interface ManagedUser extends OwnerUser {
  createdAt: string;
}

export type ColorSchemePreference = 'system' | 'light' | 'dark';

export type ActiveTab =
  | 'pos'
  | 'inventory'
  | 'cashflow'
  | 'history'
  | 'reports'
  | 'settings';

// Shared types for the whole app. The same shapes are used in demo mode
// (localStorage) and Supabase mode, so the UI never cares where data lives.

export type Role = "admin" | "cashier";
export type PaymentType = "cash" | "udhaar";

export interface Shop {
  id: string;
  name: string;
  address: string;
  phone: string;
}

export interface Product {
  id: string;
  name: string;
  category: string;
  costPrice: number; // PKR — only Admin should see this
  salePrice: number; // PKR
  stock: number;
  unit: string; // piece / kg / litre / pack
  lowStockLimit: number;
}

export interface Customer {
  id: string;
  name: string;
  phone: string;
}

export interface SaleItem {
  productId: string | null;
  productName: string; // snapshot, so old receipts stay correct
  quantity: number;
  salePrice: number;
  costPrice: number;
  unit: string;
}

export interface Sale {
  id: string;
  createdAt: string; // ISO date string
  customerId: string | null;
  customerName: string | null;
  items: SaleItem[];
  subtotal: number;
  discount: number;
  total: number;
  paymentType: PaymentType;
  cashReceived: number | null;
  changeGiven: number | null;
  soldBy: Role;
  clientRef?: string | null; // idempotency key of the checkout attempt
}

export interface UdhaarPayment {
  id: string;
  customerId: string;
  amount: number;
  note: string;
  createdAt: string;
  clientRef?: string | null; // idempotency key of the payment attempt
}

export interface ShopState {
  shop: Shop;
  products: Product[];
  customers: Customer[];
  sales: Sale[];
  payments: UdhaarPayment[];
}

export interface CartLine {
  product: Product;
  quantity: number;
}

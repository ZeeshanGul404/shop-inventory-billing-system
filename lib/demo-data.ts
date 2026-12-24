// Demo kiryana shop data. Used when no Supabase credentials are set,
// so the app runs out of the box. Prices are rough PKR demo values.

import type { Product, Sale, ShopState } from "./types";

function daysBefore(days: number, hour: number): string {
  const d = new Date();
  d.setDate(d.getDate() - days);
  d.setHours(hour, 15, 0, 0);
  return d.toISOString();
}

const products: Product[] = [
  { id: "p1", name: "Atta 10kg", category: "Grocery", costPrice: 1250, salePrice: 1400, stock: 25, unit: "pack", lowStockLimit: 5 },
  { id: "p2", name: "Cheeni (Sugar) 1kg", category: "Grocery", costPrice: 160, salePrice: 185, stock: 60, unit: "kg", lowStockLimit: 10 },
  { id: "p3", name: "Chawal (Rice) 5kg", category: "Grocery", costPrice: 1450, salePrice: 1650, stock: 18, unit: "pack", lowStockLimit: 5 },
  { id: "p4", name: "Cooking Oil 1L", category: "Grocery", costPrice: 520, salePrice: 580, stock: 40, unit: "litre", lowStockLimit: 8 },
  { id: "p5", name: "Desi Ghee 1kg", category: "Grocery", costPrice: 1150, salePrice: 1300, stock: 12, unit: "kg", lowStockLimit: 4 },
  { id: "p6", name: "Chai Patti 250g", category: "Grocery", costPrice: 380, salePrice: 450, stock: 30, unit: "pack", lowStockLimit: 6 },
  { id: "p7", name: "Doodh (Milk) 1L", category: "Dairy", costPrice: 190, salePrice: 220, stock: 35, unit: "litre", lowStockLimit: 10 },
  { id: "p8", name: "Anday (Eggs) Dozen", category: "Dairy", costPrice: 320, salePrice: 380, stock: 20, unit: "pack", lowStockLimit: 5 },
  { id: "p9", name: "Daal Chana 1kg", category: "Grocery", costPrice: 340, salePrice: 400, stock: 22, unit: "kg", lowStockLimit: 5 },
  { id: "p10", name: "Namak 800g", category: "Grocery", costPrice: 60, salePrice: 80, stock: 50, unit: "pack", lowStockLimit: 10 },
  { id: "p11", name: "Surf Excel 500g", category: "Household", costPrice: 260, salePrice: 310, stock: 28, unit: "pack", lowStockLimit: 6 },
  { id: "p12", name: "Sabun (Soap)", category: "Household", costPrice: 90, salePrice: 120, stock: 45, unit: "piece", lowStockLimit: 10 },
  { id: "p13", name: "Shampoo Sachet", category: "Household", costPrice: 25, salePrice: 40, stock: 100, unit: "piece", lowStockLimit: 20 },
  { id: "p14", name: "Coca-Cola 1.5L", category: "Drinks", costPrice: 160, salePrice: 200, stock: 36, unit: "litre", lowStockLimit: 8 },
  // Stock 3 with limit 10 on purpose: the low-stock alert has something to show.
  { id: "p15", name: "Biscuits Pack", category: "Snacks", costPrice: 70, salePrice: 100, stock: 3, unit: "pack", lowStockLimit: 10 },
];

function item(productId: string, quantity: number) {
  const p = products.find((x) => x.id === productId)!;
  return {
    productId: p.id,
    productName: p.name,
    quantity,
    salePrice: p.salePrice,
    costPrice: p.costPrice,
    unit: p.unit,
  };
}

function sale(
  id: string,
  createdAt: string,
  items: ReturnType<typeof item>[],
  paymentType: "cash" | "udhaar",
  extra: Partial<Sale> = {}
): Sale {
  const subtotal = items.reduce((sum, i) => sum + i.salePrice * i.quantity, 0);
  const discount = extra.discount ?? 0;
  const total = subtotal - discount;
  return {
    id,
    createdAt,
    customerId: null,
    customerName: null,
    items,
    subtotal,
    discount,
    total,
    paymentType,
    cashReceived: paymentType === "cash" ? Math.ceil(total / 100) * 100 : null,
    changeGiven:
      paymentType === "cash" ? Math.ceil(total / 100) * 100 - total : null,
    soldBy: "cashier",
    ...extra,
  };
}

export function demoState(): ShopState {
  return {
    shop: {
      id: "demo-shop",
      name: "Zeeshan General Store",
      address: "Main Bazaar, Pakistan",
      phone: "0300-0000000",
    },
    products: products.map((p) => ({ ...p })),
    customers: [
      { id: "c1", name: "Ali Raza", phone: "0301-1111111" },
      { id: "c2", name: "Fatima Khan", phone: "0302-2222222" },
      { id: "c3", name: "Usman Tariq", phone: "0303-3333333" },
      { id: "c4", name: "Ayesha Malik", phone: "0304-4444444" },
      { id: "c5", name: "Bilal Ahmed", phone: "0305-5555555" },
    ],
    sales: [
      sale("s1", daysBefore(0, 10), [item("p7", 2), item("p8", 1), item("p12", 1)], "cash"),
      sale("s2", daysBefore(0, 12), [item("p6", 1), item("p2", 1)], "cash", { soldBy: "admin" }),
      sale("s3", daysBefore(1, 18), [item("p1", 1), item("p4", 1)], "udhaar", {
        customerId: "c1",
        customerName: "Ali Raza",
      }),
      sale("s4", daysBefore(2, 16), [item("p3", 1), item("p9", 1)], "cash", {
        discount: 50,
        soldBy: "admin",
        cashReceived: 2000,
        changeGiven: 0,
      }),
      sale("s5", daysBefore(3, 19), [item("p11", 1), item("p13", 5), item("p12", 1)], "udhaar", {
        customerId: "c2",
        customerName: "Fatima Khan",
      }),
      sale("s6", daysBefore(5, 17), [item("p14", 2), item("p15", 2)], "cash"),
      sale("s7", daysBefore(8, 18), [item("p5", 1), item("p2", 1)], "udhaar", {
        customerId: "c3",
        customerName: "Usman Tariq",
        soldBy: "admin",
      }),
      sale("s8", daysBefore(15, 15), [item("p1", 1), item("p10", 1), item("p4", 1)], "cash", {
        discount: 60,
        soldBy: "admin",
        cashReceived: 2000,
        changeGiven: 0,
      }),
    ],
    payments: [
      {
        id: "pay1",
        customerId: "c2",
        amount: 200,
        note: "Partial payment",
        createdAt: daysBefore(1, 11),
      },
      {
        id: "pay2",
        customerId: "c3",
        amount: 500,
        note: "Cash received",
        createdAt: daysBefore(6, 12),
      },
    ],
  };
}

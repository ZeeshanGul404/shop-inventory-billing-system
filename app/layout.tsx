import type { Metadata } from "next";
import type { ReactNode } from "react";
import { ShopProvider } from "@/lib/ShopContext";
import "./globals.css";

export const metadata: Metadata = {
  title: "Shop Inventory & Billing System",
  description:
    "Inventory, billing, receipts and udhaar khata for small Pakistani shops. Built with Next.js, TypeScript, Tailwind and Supabase.",
};

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en">
      <body>
        <ShopProvider>{children}</ShopProvider>
      </body>
    </html>
  );
}

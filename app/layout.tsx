import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "FinanceFlow",
  description: "Admin tracker for monthly-interest loans",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}

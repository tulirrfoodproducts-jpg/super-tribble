import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "Ghee Business Manager",
  description: "Tulirr Ghee seller billing, order, dispatch and payment management",
  icons: { icon: "/tulirr-ghee-logo.webp" }
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return <html lang="en"><body>{children}</body></html>;
}

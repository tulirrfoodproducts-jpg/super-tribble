import { supabase } from "./supabase";
export const db = supabase!;
export const statuses = [
  "Booked",
  "Processing",
  "Dispatched",
  "Delivered",
  "Cancelled",
];
export type Customer = {
  id: string;
  name: string;
  phone: string | null;
  customer_type: string;
  updated_at: string;
  billing_address: string | null;
};
export type Item = { id?: string; name: string; qty: string; price: string };
export type Charge = { name: string; amount: string };
export type Payment = {
  id: string;
  amount: number;
  created_at: string;
  notes: string | null;
  reversal_of: string | null;
};
export const cents = (x: string | number) => Math.round(Number(x) * 100);
export const sub = (i: Item) =>
  Math.round((Math.round(+i.qty * 1000) * cents(i.price)) / 1000);
export const gst = (i: Item, rate: string) =>
  Math.round((sub(i) * cents(rate)) / 10000);
const fmt = new Intl.NumberFormat("en-IN", { maximumFractionDigits: 2 });
export const money = (n: number) => "₹" + fmt.format(n);
export const signed = (n: number) =>
  (n < 0 ? "−" : "+") + money(Math.abs(n) / 100);
export async function pages<T>(
  query: (
    start: number,
    end: number,
  ) => PromiseLike<{ data: T[] | null; error: any }>,
) {
  const rows: T[] = [];
  for (;;) {
    const { data, error } = await query(rows.length, rows.length + 499);
    if (error) throw error;
    rows.push(...(data || []));
    if (!data || data.length < 500) return rows;
  }
}
export function bills() {
  return db
    .from("orders")
    .select(
      "id,updated_at,invoice_number,booking_date,status,total_amount,sale_type,subtotal,gst_amount,gst_enabled,charges,discount,client:customers(id,name,phone,customer_type,updated_at,billing_address),items:order_items(id,product_name,quantity,unit_price,gst_rate),payments(id,amount,created_at,notes,reversal_of)",
    );
}
export function normalize(r: any) {
  const client: Customer = r.client;
  const payments: Payment[] = r.payments.sort((a: Payment, b: Payment) =>
    b.created_at.localeCompare(a.created_at),
  );
  const items: Item[] = r.items.map((i: any) => ({
    id: i.id,
    name: i.product_name,
    qty: String(i.quantity),
    price: String(i.unit_price),
  }));
  const paid = payments.reduce((s, p) => s + cents(p.amount), 0) / 100;
  return {
    id: String(r.id),
    invoice: String(r.invoice_number),
    version: String(r.updated_at),
    client,
    customer: client.name,
    phone: client.phone || "",
    kind: String(r.sale_type || client.customer_type),
    booking: String(r.booking_date),
    items,
    payments,
    paid,
    amount: Number(r.total_amount),
    due: (cents(r.total_amount) - cents(paid)) / 100,
    status: String(r.status[0].toUpperCase() + r.status.slice(1)),
    rate: String(r.items[0]?.gst_rate || ""),
    tax: Number(r.gst_amount),
    legacyGST: !!r.gst_enabled && !r.items[0]?.gst_rate,
    subtotal: Number(r.subtotal),
    discount: Number(r.discount),
    charges: r.charges as Charge[],
  };
}
export type Order = ReturnType<typeof normalize>;
export async function latest(id: string) {
  const { data, error } = await bills().eq("id", id).single();
  if (error) throw error;
  return normalize(data);
}

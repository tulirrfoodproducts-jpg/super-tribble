"use client";
import { useEffect, useMemo, useState } from "react";
import { supabase } from "@/lib/supabase";
import {
  LayoutDashboard,
  Users,
  ReceiptText,
  Truck,
  Wallet,
  Package,
  Plus,
  Search,
  ArrowUpRight,
  CheckCircle2,
  Boxes,
} from "lucide-react";

import {
  bills,
  normalize,
  Order,
  Customer,
  db,
  latest,
  statuses,
  money,
  pages,
  cents,
} from "@/lib/billing";
import Editor from "./editor";
const DEFAULT_PRODUCTS = [
  "Cow Ghee · 500 ml jar",
  "Cow Ghee · 1 L jar",
  "A2 Cow Ghee · 1 L jar",
  "Buffalo Ghee · 1 L jar",
  "Cow Ghee · 15 kg tin",
  "Buffalo Ghee · 15 kg tin",
];
const todayISO = () => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
};
export default function Home() {
  const [connected, setConnected] = useState(false);
  const [session, setSession] = useState<any>(null),
    [authReady, setAuthReady] = useState(false),
    [authEmail, setAuthEmail] = useState(""),
    [authPassword, setAuthPassword] = useState(""),
    [authError, setAuthError] = useState(""),
    [authBusy, setAuthBusy] = useState(false);
  useEffect(() => {
    setConnected(!!supabase);
    if (!supabase) {
      setAuthReady(true);
      return;
    }
    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange((_, next) => {
      setSession(next);
      setAuthReady(true);
      if (next) setAuthPassword("");
    });
    return () => subscription.unsubscribe();
  }, []);
  async function signIn(e: React.FormEvent) {
    e.preventDefault();
    if (!supabase) return;
    setAuthBusy(true);
    setAuthError("");
    const { error } = await supabase.auth.signInWithPassword({
      email: authEmail,
      password: authPassword,
    });
    if (error) setAuthError(error.message);
    setAuthBusy(false);
  }
  async function signOut() {
    if (supabase) await supabase.auth.signOut();
    setSession(null);
  }
  if (!authReady)
    return (
      <div className="shell" style={{ padding: 40 }}>
        Loading Tulirr Ghee…
      </div>
    );
  if (!connected)
    return (
      <div
        className="shell"
        style={{
          minHeight: "100vh",
          display: "grid",
          placeItems: "center",
          padding: 20,
        }}
      >
        <section
          className="modal"
          style={{ width: "min(520px,100%)", textAlign: "center" }}
        >
          <img
            src="/tulirr-ghee-logo.webp"
            alt="Tulirr Ghee"
            style={{ width: 100, height: 100, objectFit: "contain" }}
          />
          <h2 style={{ fontFamily: "Manrope", fontSize: 24, color: "#315b3e" }}>
            Connect your business database
          </h2>
          <p className="muted">
            Add your Supabase Project URL and publishable/anon key to the
            deployment environment, then redeploy. This app does not use sample
            data or save business records only in the browser.
          </p>
          <p className="muted">
            Required variables: NEXT_PUBLIC_SUPABASE_URL and
            NEXT_PUBLIC_SUPABASE_ANON_KEY.
          </p>
        </section>
      </div>
    );
  if (connected && !session)
    return (
      <div
        className="shell"
        style={{
          minHeight: "100vh",
          display: "grid",
          placeItems: "center",
          padding: 20,
        }}
      >
        <form
          onSubmit={signIn}
          className="modal"
          style={{ width: "min(420px,100%)" }}
        >
          <div style={{ textAlign: "center", marginBottom: 24 }}>
            <img
              src="/tulirr-ghee-logo.webp"
              alt="Tulirr Ghee"
              style={{ width: 90, height: 90, objectFit: "contain" }}
            />
            <h2
              style={{ fontFamily: "Manrope", fontSize: 24, color: "#315b3e" }}
            >
              Tulirr Ghee
            </h2>
            <div className="muted">Seller account sign in</div>
          </div>
          <div className="formgrid" style={{ gridTemplateColumns: "1fr" }}>
            <div className="field">
              <label>Email address</label>
              <input
                type="email"
                required
                value={authEmail}
                onChange={(e) => setAuthEmail(e.target.value)}
                placeholder="seller@yourbusiness.com"
              />
            </div>
            <div className="field">
              <label>Password</label>
              <input
                type="password"
                required
                value={authPassword}
                onChange={(e) => setAuthPassword(e.target.value)}
                placeholder="Your password"
              />
            </div>
          </div>
          {authError && <div className="notice">{authError}</div>}
          <button
            className="primary"
            disabled={authBusy}
            style={{ width: "100%", justifyContent: "center" }}
          >
            {authBusy ? "Signing in…" : "Sign in"}
          </button>
          <div className="muted" style={{ textAlign: "center", marginTop: 14 }}>
            Seller-only access. Create the seller account in Supabase
            Authentication first.
          </div>
        </form>
      </div>
    );

  return <Workspace key={session.user.id} signOut={signOut} />;
}
function Workspace({ signOut }: { signOut: () => void }) {
  const [rates, setRates] = useState<string[]>([]);
  const [orders, setOrders] = useState<Order[]>([]),
    [customers, setCustomers] = useState<Customer[]>([]),
    [products, setProducts] = useState<string[]>(DEFAULT_PRODUCTS);
  const [tab, changeTab] = useState("Dashboard"),
    [search, setSearch] = useState(""),
    [filter, setFilter] = useState("All"),
    [dataError, setDataError] = useState(""),
    [limit, setLimit] = useState(25);
  const [editor, open] = useState<{ mode: string; order?: Order }>();
  function setTab(n: string) {
    changeTab(n);
    setSearch("");
    setFilter("All");
    setLimit(25);
  }
  useEffect(() => {
    let alive = true;
    Promise.all([
      pages<any>((a, b) =>
        bills()
          .order("booking_date", { ascending: false })
          .order("created_at", { ascending: false })
          .order("id")
          .range(a, b),
      ),
      pages<Customer>((a, b) =>
        db
          .from("customers")
          .select("id,name,phone,customer_type,updated_at,billing_address")
          .order("name")
          .order("id")
          .range(a, b),
      ),
      pages<{ name: string }>((a, b) =>
        db
          .from("products")
          .select("name")
          .eq("active", true)
          .order("name")
          .order("id")
          .range(a, b),
      ),
      pages<{ rate: number }>((a, b) =>
        db.from("saved_gst_rates").select("rate").order("rate").range(a, b),
      ),
    ])
      .then(([rows, clients, names, history]) => {
        if (!alive) return;
        setRates(history.map((r) => String(r.rate)));
        setOrders(rows.map(normalize));
        setCustomers(clients);
        setProducts([
          ...new Set([...names.map((x) => x.name), ...DEFAULT_PRODUCTS]),
        ]);
      })
      .catch((e) => alive && setDataError(e.message));
    return () => {
      alive = false;
    };
  }, []);
  const [total, outstanding] = useMemo(
    () =>
      orders
        .reduce(
          ([t, d], o) =>
            o.status === "Cancelled"
              ? [t, d]
              : [t + cents(o.amount), d + cents(o.due)],
          [0, 0],
        )
        .map((n) => n / 100),
    [orders],
  );
  const q = search.trim().toLowerCase();
  const filtered = useMemo(
    () =>
      orders.filter(
        (o) =>
          (filter === "All" ||
            o.status === filter ||
            (filter === "Pending dispatch" &&
              ["Booked", "Processing"].includes(o.status))) &&
          (!q ||
            [o.customer, o.phone, o.invoice, ...o.items.map((i) => i.name)]
              .join(" ")
              .toLowerCase()
              .includes(q)),
      ),
    [orders, q, filter],
  );
  const summaries = useMemo(() => {
    const map = new Map<
      string,
      { client: Customer; count: number; sum: number }
    >();
    if (tab === "Customers")
      for (const o of filtered) {
        const row = map.get(o.client.id) || {
          client: o.client,
          count: 0,
          sum: 0,
        };
        row.count++;
        row.sum += cents(o.amount);
        map.set(o.client.id, row);
      }
    return [...map.values()];
  }, [tab, filtered]);
  function replace(row: Order) {
    if (row.rate)
      setRates((prev) =>
        prev.includes(row.rate) ? prev : [...prev, row.rate],
      );
    setOrders((prev) =>
      prev.some((o) => o.id === row.id)
        ? prev.map((o) =>
            o.id === row.id
              ? row
              : o.client.id === row.client.id
                ? {
                    ...o,
                    client: row.client,
                    customer: row.customer,
                    phone: row.phone,
                  }
                : o,
          )
        : [row, ...prev],
    );
    setCustomers((prev) => [
      row.client,
      ...prev.filter((c) => c.id !== row.client.id),
    ]);
    setProducts((prev) => [
      ...new Set([...row.items.map((i) => i.name), ...prev]),
    ]);
  }
  async function saved(id: string) {
    open(undefined);
    setDataError("");
    try {
      replace(await latest(id));
    } catch {
      setDataError("Saved. Refresh to see the updated order.");
    }
  }
  async function updateStatus(o: Order, status: string) {
    const patch: any = {
      status: status.toLowerCase(),
      updated_at: new Date().toISOString(),
    };
    if (status === "Dispatched") patch.dispatch_date = todayISO();
    if (status === "Delivered") patch.delivery_date = todayISO();
    const { error } = await db
      .from("orders")
      .update(patch)
      .eq("id", o.id)
      .eq("updated_at", o.version)
      .select("id")
      .single();
    if (error)
      setDataError(
        "Could not change status. Refresh to load the latest order.",
      );
    else await saved(o.id);
  }
  async function exportBill(o: Order, action: string) {
    const win = action === "Print" ? window.open("", "_blank") : null;
    try {
      const [row, pdf] = await Promise.all([latest(o.id), import("@/lib/pdf")]);
      replace(row);
      await pdf.output(row, action, win);
    } catch (e: any) {
      win?.close();
      if (e.name !== "AbortError") setDataError(e.message);
    }
  }
  function table(rows: Order[]) {
    return (
      <div className="orderlist">
        {!rows.length && <div className="empty">No matching orders</div>}
        {rows.map((o) => (
          <article key={o.id}>
            <div className="rowhead">
              <div>
                <b>{o.customer}</b>
                <div className="muted">
                  {o.invoice} · {o.booking} · {o.phone}
                </div>
              </div>
              <select
                className="filter"
                aria-label={"Order status " + o.invoice}
                value={o.status}
                onChange={(e) => updateStatus(o, e.target.value)}
              >
                {statuses.map((s) => (
                  <option key={s}>{s}</option>
                ))}
              </select>
            </div>
            <p>
              {o.kind} · {o.items.map((i) => i.qty + " × " + i.name).join(", ")}
            </p>
            <div className="rowhead">
              <b>{money(o.amount)}</b> Paid {money(o.paid)}{" "}
              <span className={"pill " + (o.due ? "amber" : "green")}>
                {o.due ? "Due " + money(o.due) : "Paid"}
              </span>
            </div>
            <div className="actions">
              {["Edit", "Payments", "Expenses"].map((mode) => (
                <button
                  className="secondary"
                  key={mode}
                  onClick={() => open({ mode, order: o })}
                >
                  {mode}
                </button>
              ))}
              {["PDF", "Print", "Share"].map((a) => (
                <button
                  className="secondary"
                  key={a}
                  onClick={() => exportBill(o, a)}
                >
                  {a}
                </button>
              ))}
            </div>
          </article>
        ))}
      </div>
    );
  }
  const names = products.filter((p) => p.toLowerCase().includes(q));
  const count =
    tab === "Products"
      ? names.length
      : tab === "Customers"
        ? summaries.length
        : filtered.length;
  const greeting =
    new Date().getHours() < 12
      ? "Good morning"
      : new Date().getHours() < 17
        ? "Good afternoon"
        : "Good evening";
  const nav = [
    ["Dashboard", LayoutDashboard],
    ["Orders & Billing", ReceiptText],
    ["Customers", Users],
    ["Dispatch", Truck],
    ["Payments", Wallet],
    ["Products", Package],
  ] as const;
  return (
    <div className="shell">
      <header className="topbar">
        <div className="brand">
          <img
            src="/tulirr-ghee-logo.webp"
            alt="Tulirr Ghee logo"
            style={{
              width: 48,
              height: 48,
              objectFit: "contain",
              borderRadius: 8,
            }}
          />
          <span>
            Tulirr <span style={{ color: "#8b9b88" }}>Ghee</span>
          </span>
        </div>
        <div className="topright">
          <span className="businesslabel">Business workspace</span>
          <span className="pill green">Supabase connected</span>
          <button
            className="secondary"
            onClick={signOut}
            style={{ padding: "7px 10px" }}
          >
            Sign out
          </button>
          <div className="avatar">GB</div>
        </div>
      </header>
      <div className="mobilebar">
        {nav.map(([n, I]) => (
          <button
            key={n}
            className={`nav ${tab === n ? "active" : ""}`}
            onClick={() => setTab(n)}
          >
            <I size={15} />
            {n}
          </button>
        ))}
      </div>
      <div className="layout">
        <aside className="side">
          <div className="navlabel">Workspace</div>
          {nav.map(([n, I]) => (
            <button
              key={n}
              className={`nav ${tab === n ? "active" : ""}`}
              onClick={() => setTab(n)}
            >
              <I size={17} />
              {n}
            </button>
          ))}
          <div className="navlabel" style={{ marginTop: 25 }}>
            Settings
          </div>
          <div className="muted" style={{ padding: "10px 12px" }}>
            GST: Optional per invoice
          </div>
        </aside>
        <main className="main">
          <div className="heading">
            <div>
              <div className="eyebrow">
                {new Intl.DateTimeFormat("en-IN", {
                  weekday: "long",
                  day: "numeric",
                  month: "long",
                  year: "numeric",
                }).format(new Date())}
              </div>
              <h1>{tab === "Dashboard" ? `${greeting} 👋` : tab}</h1>
              <div className="sub">
                Here’s what’s happening with your ghee business today.
              </div>
            </div>
            <button className="primary" onClick={() => open({ mode: "Edit" })}>
              <Plus size={16} /> New order
            </button>
          </div>
          {dataError && (
            <div className="notice" role="alert">
              {dataError}
            </div>
          )}
          {tab === "Dashboard" && (
            <>
              <div className="stats">
                <div className="stat">
                  <div className="stathead">
                    Total sales{" "}
                    <span className="staticon">
                      <ArrowUpRight size={17} />
                    </span>
                  </div>
                  <div className="statnum">{money(total)}</div>
                  <div className="statfoot">
                    Across {orders.length} recorded orders
                  </div>
                </div>
                <div className="stat">
                  <div className="stathead">
                    Orders{" "}
                    <span className="staticon">
                      <ReceiptText size={17} />
                    </span>
                  </div>
                  <div className="statnum">{orders.length}</div>
                  <div className="statfoot">
                    {
                      orders.filter((o) =>
                        ["Booked", "Processing"].includes(o.status),
                      ).length
                    }{" "}
                    awaiting dispatch
                  </div>
                </div>
                <div className="stat">
                  <div className="stathead">
                    Outstanding{" "}
                    <span className="staticon">
                      <Wallet size={17} />
                    </span>
                  </div>
                  <div className="statnum">{money(outstanding)}</div>
                  <div className="statfoot">Balance to be collected</div>
                </div>
                <div className="stat">
                  <div className="stathead">
                    Delivered{" "}
                    <span className="staticon">
                      <CheckCircle2 size={17} />
                    </span>
                  </div>
                  <div className="statnum">
                    {orders.filter((o) => o.status === "Delivered").length}
                  </div>
                  <div className="statfoot">Completed orders</div>
                </div>
              </div>
              <div className="contentgrid">
                <section className="panel">
                  <div className="paneltitle">
                    <h2>Recent orders</h2>
                    <button
                      className="secondary"
                      onClick={() => setTab("Orders & Billing")}
                    >
                      View all <ArrowUpRight size={14} />
                    </button>
                  </div>
                  {table(orders.slice(0, 5))}
                </section>
                <section className="panel">
                  <div className="paneltitle">
                    <h2>Quick actions</h2>
                    <span className="muted">Shortcuts</span>
                  </div>
                  <div className="quick">
                    <div className="quickrow">
                      <div className="qicon">
                        <Plus size={17} />
                      </div>
                      <div>
                        <div className="qtitle">Create new order</div>
                        <div className="qsub">
                          Book retail or wholesale sale
                        </div>
                      </div>
                      <button onClick={() => open({ mode: "Edit" })}>
                        Create
                      </button>
                    </div>
                    <div className="quickrow">
                      <div className="qicon">
                        <Truck size={17} />
                      </div>
                      <div>
                        <div className="qtitle">Pending dispatch</div>
                        <div className="qsub">
                          {
                            orders.filter((o) =>
                              ["Booked", "Processing"].includes(o.status),
                            ).length
                          }{" "}
                          orders need dispatch
                        </div>
                      </div>
                      <button
                        onClick={() => {
                          setTab("Dispatch");
                          setFilter("Pending dispatch");
                        }}
                      >
                        Open
                      </button>
                    </div>
                    <div className="quickrow">
                      <div className="qicon">
                        <Wallet size={17} />
                      </div>
                      <div>
                        <div className="qtitle">Collect payments</div>
                        <div className="qsub">
                          {money(outstanding)} outstanding
                        </div>
                      </div>
                      <button onClick={() => setTab("Payments")}>View</button>
                    </div>
                    <div className="quickrow">
                      <div className="qicon">
                        <Boxes size={17} />
                      </div>
                      <div>
                        <div className="qtitle">Order summary</div>
                        <div className="qsub">Retail and wholesale mix</div>
                      </div>
                      <button onClick={() => setTab("Orders & Billing")}>
                        View
                      </button>
                    </div>
                  </div>
                </section>
              </div>
            </>
          )}
          {tab !== "Dashboard" && (
            <section className="panel">
              <div className="sectionbar">
                <div style={{ position: "relative" }}>
                  <Search
                    size={15}
                    style={{
                      position: "absolute",
                      left: 11,
                      top: 12,
                      color: "#8b968c",
                    }}
                  />
                  <input
                    className="search"
                    style={{ paddingLeft: 34 }}
                    placeholder={
                      tab === "Products" ? "Search products" : "Search orders"
                    }
                    value={search}
                    onChange={(e) => {
                      setSearch(e.target.value);
                      setLimit(25);
                    }}
                  />
                </div>
                <select
                  hidden={tab === "Products"}
                  className="filter"
                  value={filter}
                  onChange={(e) => setFilter(e.target.value)}
                >
                  <option>All</option>
                  <option>Pending dispatch</option>
                  <option>Booked</option>
                  <option>Processing</option>
                  <option>Dispatched</option>
                  <option>Delivered</option>
                  <option>Cancelled</option>
                </select>
                <button
                  className="secondary"
                  onClick={() => open({ mode: "Edit" })}
                >
                  <Plus size={14} /> Add order
                </button>
              </div>

              {tab === "Customers"
                ? summaries.slice(0, limit).map(({ client, count, sum }) => (
                    <div className="quickrow" key={client.id}>
                      <div>
                        <b>{client.name}</b>
                        <div>
                          {client.phone} · {count} orders · {money(sum / 100)}{" "}
                          billed
                        </div>
                      </div>
                      <button
                        onClick={() => {
                          setTab("Orders & Billing");
                          setSearch(client.phone || client.name);
                        }}
                      >
                        Orders
                      </button>
                    </div>
                  ))
                : tab === "Products"
                  ? names.slice(0, limit).map((n) => (
                      <div className="quickrow" key={n}>
                        {n}
                      </div>
                    ))
                  : table(filtered.slice(0, limit))}
              {count > limit && (
                <button
                  className="secondary"
                  onClick={() => setLimit(limit + 25)}
                >
                  Show more
                </button>
              )}
            </section>
          )}
        </main>
      </div>
      {editor && (
        <Editor
          {...editor}
          close={() => open(undefined)}
          saved={saved}
          customers={customers}
          products={products}
          rates={rates}
        />
      )}
    </div>
  );
}

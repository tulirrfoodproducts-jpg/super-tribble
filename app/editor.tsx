import { useState, useEffect, useRef } from "react";
import {
  Customer,
  Order,
  Item,
  Charge,
  db,
  cents,
  sub,
  gst,
  money,
  signed,
} from "@/lib/billing";
type Props = {
  order?: Order;
  mode: string;
  customers: Customer[];
  products: string[];
  rates: string[];
  close: () => void;
  saved: (id: string) => Promise<void>;
};
type Cost = { name: string; cp: string; sp: string };
const empty = () => ({ name: "", qty: "1", price: "" });
function field(
  label: string,
  value: string,
  set: (v: string) => void,
  opts: React.InputHTMLAttributes<HTMLInputElement> = {},
) {
  return (
    <label className="field">
      {label}
      <input
        required
        value={value}
        onChange={(e) => set(e.target.value)}
        {...opts}
      />
    </label>
  );
}
const num = { type: "number", step: "0.01", min: "0" };
export default function Editor({
  order: o,
  mode,
  customers,
  products,
  rates,
  close,
  saved,
}: Props) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [client, select] = useState(o?.client),
    [name, setName] = useState(o?.customer || ""),
    [phone, setPhone] = useState(o?.phone || ""),
    [kind, setKind] = useState(o?.kind || "retail");
  const [suggest, show] = useState(false);
  const [items, setItems] = useState<Item[]>(
    o?.items.length ? o.items : [empty()],
  );
  const [charges, setCharges] = useState<Charge[]>(o?.charges || []);
  const [rate, setRate] = useState(o?.rate || ""),
    [discount, setDiscount] = useState(String(o?.discount || "")),
    [paid, setPaid] = useState(String(o?.paid || 0));
  const [costs, setCosts] = useState<Cost[]>([]),
    [adj, adjust] = useState(""),
    [ready, setReady] = useState(mode !== "Expenses");
  const [busy, setBusy] = useState(false),
    [error, fail] = useState("");
  useEffect(() => {
    dialog.current?.showModal();
    if (mode === "Expenses" && o)
      db.from("production_costs")
        .select("entries,adjustment")
        .eq("order_id", o.id)
        .maybeSingle()
        .then(({ data, error }) => {
          if (error) return fail(error.message);
          setCosts(data?.entries || []);
          adjust(String(data?.adjustment || ""));
          setReady(true);
        });
  }, []);
  const subtotal = items.reduce((s, i) => s + sub(i), 0);
  const tax = items.reduce((s, i) => s + gst(i, rate), 0);
  const total =
    mode === "Payments" && o
      ? cents(o.amount)
      : subtotal +
        tax +
        charges.reduce((s, c) => s + cents(c.amount), 0) -
        cents(discount);
  const due = total - cents(paid);
  const profit = costs.reduce(
    (s, c) => s + cents(c.sp) - cents(c.cp),
    cents(adj),
  );
  const reversed = new Set(o?.payments.map((p) => p.reversal_of));
  async function submit(undo?: string) {
    if (busy) return;
    setBusy(true);
    fail("");
    try {
      if (mode === "Expenses" && o) {
        const { error } = await db
          .from("production_costs")
          .upsert({ order_id: o.id, entries: costs, adjustment: Number(adj) });
        if (error) throw error;
        close();
        return;
      }
      if (mode === "Payments" && o) {
        const { error } = await db.rpc("change_payment", {
          oid: o.id,
          expected: o.paid,
          target: Number(paid),
          undo: undo || null,
        });
        if (error) throw error;
        await saved(o.id);
        return;
      }
      const { data, error } = await db.rpc("save_bill", {
        d: {
          id: o?.id,
          version: o?.version,
          customerId: client?.id,
          customerVersion: client?.updated_at,
          name,
          phone,
          kind,
          items,
          removed: o?.items
            .filter((old) => !items.some((i) => i.id === old.id))
            .map((i) => i.id),
          charges,
          rate,
          discount,
          paid,
          expected: o?.paid || 0,
        },
      });
      if (error) throw error;
      await saved(data);
    } catch (e: any) {
      fail(e.message || "Save failed");
    } finally {
      setBusy(false);
    }
  }
  function choose(c: Customer | undefined) {
    select(c);
    setName(c?.name || "");
    setPhone(c?.phone || "");
    setKind(c?.customer_type || "retail");
    show(false);
  }
  return (
    <dialog
      className="modal"
      ref={dialog}
      onCancel={(e) => {
        e.preventDefault();
        if (!busy) close();
      }}
    >
      <form
        onSubmit={(e) => {
          e.preventDefault();
          void submit();
        }}
      >
        <div className="paneltitle">
          <h2>{o ? mode + " · " + o.invoice : "New order"}</h2>
          <button
            className="secondary"
            type="button"
            disabled={busy}
            onClick={close}
          >
            Close
          </button>
        </div>
        <fieldset disabled={busy || !ready}>
          {mode === "Edit" && (
            <>
              <div className="formgrid">
                <div>
                  {field(
                    "Customer name",
                    name,
                    (v) => {
                      setName(v);
                      show(!client);
                    },
                    { autoComplete: "off", onFocus: () => show(!client) },
                  )}
                  {client ? (
                    <>
                      <small>Changes apply to this saved customer.</small>
                      <button
                        type="button"
                        className="secondary"
                        onClick={() => choose(undefined)}
                      >
                        Switch customer
                      </button>
                    </>
                  ) : (
                    suggest &&
                    name.trim() && (
                      <div className="matches">
                        {customers
                          .filter((c) =>
                            c.name
                              .toLowerCase()
                              .includes(name.trim().toLowerCase()),
                          )
                          .slice(0, 8)
                          .map((c) => (
                            <button
                              type="button"
                              key={c.id}
                              onClick={() => choose(c)}
                            >
                              {c.name} · {c.phone}
                            </button>
                          ))}
                      </div>
                    )
                  )}
                </div>
                {field("Mobile number", phone, setPhone, {
                  type: "tel",
                  inputMode: "numeric",
                  pattern: "[0-9]{10}",
                  title: "Enter exactly 10 digits",
                  onFocus: () => show(false),
                })}
                <label className="field">
                  Sale type
                  <select
                    value={kind}
                    onChange={(e) => setKind(e.target.value)}
                  >
                    <option value="retail">Retail</option>
                    <option value="wholesale">Wholesale</option>
                    <option value="both">Both</option>
                  </select>
                </label>
                {client?.billing_address && (
                  <small>{client.billing_address}</small>
                )}
              </div>
              <datalist id="products">
                {products.map((p) => (
                  <option key={p} value={p} />
                ))}
              </datalist>
              {items.map((i, k) => {
                const edit = (v: Partial<Item>) =>
                  setItems(items.map((x, j) => (j === k ? { ...x, ...v } : x)));
                return (
                  <div className="line" key={k}>
                    {field("Product / pack", i.name, (name) => edit({ name }), {
                      list: "products",
                    })}
                    {field("Quantity", i.qty, (qty) => edit({ qty }), {
                      ...num,
                      min: "0.001",
                      step: "0.001",
                    })}
                    {field(
                      "Unit price (₹)",
                      i.price,
                      (price) => edit({ price }),
                      num,
                    )}
                    <b>{money(sub(i) / 100)}</b>
                    {items.length > 1 && (
                      <button
                        type="button"
                        className="secondary"
                        onClick={() => setItems(items.filter((x) => x !== i))}
                      >
                        Remove
                      </button>
                    )}
                  </div>
                );
              })}
              <button
                className="secondary"
                type="button"
                onClick={() => setItems([...items, empty()])}
              >
                + Product
              </button>
              <div className="formgrid">
                {field("GST (%)", rate, setRate, {
                  ...num,
                  max: 100,
                  list: "rates",
                  required: !!o?.legacyGST,
                })}
                <datalist id="rates">
                  {rates.map((r) => (
                    <option key={r} value={r} />
                  ))}
                </datalist>
                {field("Discount (₹)", discount, setDiscount, {
                  ...num,
                  required: false,
                })}
              </div>
              {o?.legacyGST && (
                <p>Legacy GST flag. Enter the rate or 0 to clear it.</p>
              )}
              {charges.map((c, k) => (
                <div className="line" key={k}>
                  {field("Charge", c.name, (name) =>
                    setCharges(
                      charges.map((x) => (x === c ? { ...x, name } : x)),
                    ),
                  )}
                  {field(
                    "Amount (₹)",
                    c.amount,
                    (amount) =>
                      setCharges(
                        charges.map((x) => (x === c ? { ...x, amount } : x)),
                      ),
                    num,
                  )}
                  <button
                    type="button"
                    className="secondary"
                    onClick={() => setCharges(charges.filter((x) => x !== c))}
                  >
                    Remove
                  </button>
                </div>
              ))}
              <button
                type="button"
                className="secondary"
                onClick={() =>
                  setCharges([...charges, { name: "", amount: "" }])
                }
              >
                + Charge
              </button>
              <p>
                Subtotal {money(subtotal / 100)} · GST {money(tax / 100)}
              </p>
            </>
          )}
          {mode === "Expenses" ? (
            <>
              <p>Private production expenses · Excluded from invoices</p>
              {costs.map((c, k) => {
                const edit = (v: Partial<Cost>) =>
                  setCosts(costs.map((x) => (x === c ? { ...x, ...v } : x)));
                return (
                  <div className="line" key={k}>
                    {field("Expense", c.name, (name) => edit({ name }))}
                    {field("CP (₹)", c.cp, (cp) => edit({ cp }), num)}
                    {field("SP (₹)", c.sp, (sp) => edit({ sp }), num)}
                    <b>{signed(cents(c.sp) - cents(c.cp))}</b>
                    <button
                      className="secondary"
                      type="button"
                      onClick={() => setCosts(costs.filter((x) => x !== c))}
                    >
                      Remove
                    </button>
                  </div>
                );
              })}
              <button
                type="button"
                className="secondary"
                onClick={() =>
                  setCosts([...costs, { name: "", cp: "", sp: "" }])
                }
              >
                + Expense
              </button>
              {field("Profit / loss adjustment (₹)", adj, adjust, {
                type: "number",
                step: "0.01",
                required: false,
              })}
              <p>
                Net profit / loss <b>{signed(profit)}</b>
              </p>
            </>
          ) : (
            <>
              {field("Amount paid to date (₹)", paid, setPaid, {
                ...num,
                max: total / 100,
              })}
              <p className="summary">
                Total {money(total / 100)} · Due {money(due / 100)}{" "}
                {due === 0 && " · Paid"}
              </p>
              {mode === "Payments" && o && (
                <>
                  <h3>Payment history</h3>
                  {o.payments.map((p) => (
                    <div className="quickrow" key={p.id}>
                      <div>
                        {p.notes || "Payment"} · {signed(cents(p.amount))}
                        <div className="muted">
                          {new Date(p.created_at).toLocaleString()}{" "}
                          {reversed.has(p.id) && " · Reversed"}
                        </div>
                      </div>
                      {!p.reversal_of && !reversed.has(p.id) && (
                        <button
                          type="button"
                          onClick={() => {
                            if (
                              confirm(
                                "Reverse " + signed(cents(p.amount)) + "?",
                              )
                            )
                              void submit(p.id);
                          }}
                        >
                          Rollback
                        </button>
                      )}
                    </div>
                  ))}
                </>
              )}
            </>
          )}
        </fieldset>
        {error && (
          <p className="notice" role="alert">
            {error}
          </p>
        )}
        <div className="modalactions">
          <button className="primary" disabled={!ready || busy}>
            {busy ? "Saving…" : o ? "Save changes" : "Save order"}
          </button>
        </div>
      </form>
    </dialog>
  );
}

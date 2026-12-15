import { jsPDF } from "jspdf";
import { Order, money, sub } from "./billing";

export async function output(o: Order, action: string, win: Window | null) {
  const logo = new Image();
  logo.src = "/tulirr-ghee-logo.webp";
  await logo.decode();
  const doc = new jsPDF();
  // Browser fonts preserve local scripts and the rupee symbol.
  const canvas = document.createElement("canvas");
  canvas.width = 1240;
  canvas.height = 1754;
  const ctx = canvas.getContext("2d")!;
  ctx.scale(2, 2);
  const green = "#164b33";
  let y = 0;
  function label(
    value: string,
    x: number,
    top: number,
    size = 12,
    bold = false,
    right = false,
    color = green,
  ) {
    ctx.font = (bold ? "bold " : "") + size + "px Arial, sans-serif";
    ctx.fillStyle = color;
    ctx.textAlign = right ? "right" : "left";
    ctx.fillText(value, x, top);
  }
  function start() {
    ctx.fillStyle = "white";
    ctx.fillRect(0, 0, 620, 877);
    ctx.fillStyle = green;
    ctx.fillRect(0, 0, 620, 10);
    const scale = 74 / Math.max(logo.width, logo.height);
    ctx.drawImage(logo, 36, 28, logo.width * scale, logo.height * scale);
    label("TULIRR GHEE", 120, 59, 21, true);
    label("Traditional Taste From Mother Nature", 120, 79, 10);
    label("INVOICE", 580, 45, 15, true, true);
    label(o.invoice, 580, 65, 11, false, true);
    label(o.booking, 580, 83, 11, false, true);
    label("Thank you for choosing Tulirr Ghee!", 40, 842, 11, true);
    label(String(doc.getNumberOfPages()), 580, 842, 10, false, true);
    y = 129;
  }
  function flush() {
    doc.addImage(canvas.toDataURL("image/jpeg", 0.94), "JPEG", 0, 0, 210, 297);
  }
  function row(title: string, value = "", highlight = false) {
    ctx.font = "bold 13px Arial, sans-serif";
    let line = "";
    const lines: string[] = [];
    for (const ch of Array.from(title)) {
      if (ctx.measureText(line + ch).width > 345 || ch === "\n") {
        lines.push(line);
        line = "";
      }
      if (ch !== "\n") line += ch;
    }
    lines.push(line);
    lines.forEach((str, index) => {
      if (y > 795) {
        flush();
        doc.addPage();
        start();
      }
      ctx.fillStyle = highlight ? green : "#f2f6ef";
      ctx.fillRect(40, y - 18, 540, 27);
      const color = highlight ? "white" : green;
      label(str, 50, y, 12, highlight, false, color);
      if (!index) label(value, 570, y, 12, true, true, color);
      y += 30;
    });
  }
  start();
  row("Bill to · " + o.customer, o.phone, true);
  if (o.client.billing_address) row(o.client.billing_address);
  row("Order status", o.status);
  y += 10;
  row("Product · Quantity × Unit price", "Amount", true);
  for (const i of o.items)
    row(i.name + " · " + i.qty + " × " + money(+i.price), money(sub(i) / 100));
  row("Subtotal", money(o.subtotal));
  if (o.tax || o.rate || o.legacyGST)
    row(
      o.legacyGST ? "GST · Rate unspecified" : "GST " + o.rate + "%",
      money(o.tax),
    );
  for (const c of o.charges) row(c.name, money(+c.amount));
  if (o.discount) row("Discount", "−" + money(o.discount));
  row("Grand total", money(o.amount), true);
  row("Amount paid", money(o.paid));
  row("Due amount", money(o.due));
  row("Payment status", o.due ? "Due" : "Paid", true);
  flush();
  const filename = o.invoice + ".pdf";
  if (win && !win.closed) {
    const url = URL.createObjectURL(doc.output("blob"));
    win.addEventListener("load", () => win.print(), { once: true });
    win.location.href = url;
    setTimeout(() => URL.revokeObjectURL(url), 120000);
    return;
  }
  if (action === "Share") {
    const files = [
      new File([doc.output("blob")], filename, { type: "application/pdf" }),
    ];
    if (navigator.canShare?.({ files })) {
      try {
        await navigator.share({ files, title: o.invoice });
        return;
      } catch (e: any) {
        if (e.name === "AbortError") return;
      }
    }
  }
  doc.save(filename);
}

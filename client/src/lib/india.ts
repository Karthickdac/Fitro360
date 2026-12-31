export const inr = (n: number | string | null | undefined) =>
  "₹" + Number(n || 0).toLocaleString("en-IN", { maximumFractionDigits: 2 });

export function waReminderLink(phone: string, memberName: string, gymName: string, detail: string, lang: "en" | "ta" = "en") {
  const digits = String(phone || "").replace(/\D/g, "");
  const full = digits.length === 10 ? `91${digits}` : digits;
  const msg = lang === "ta"
    ? `வணக்கம் ${memberName}, ${gymName} இலிருந்து நினைவூட்டல்: ${detail}. நன்றி!`
    : `Hello ${memberName}, a reminder from ${gymName}: ${detail}. Thank you!`;
  return `https://wa.me/${full}?text=${encodeURIComponent(msg)}`;
}

export function printReceipt(data: any) {
  const { payment, tenant, balanceDue, gst, receiptNo } = data;
  const w = window.open("", "_blank", "width=420,height=640");
  if (!w) return;
  const rows = gst
    ? `<tr><td>Base amount</td><td style="text-align:right">₹${gst.base.toFixed(2)}</td></tr>
       <tr><td>CGST (${gst.rate / 2}%)</td><td style="text-align:right">₹${gst.cgst.toFixed(2)}</td></tr>
       <tr><td>SGST (${gst.rate / 2}%)</td><td style="text-align:right">₹${gst.sgst.toFixed(2)}</td></tr>`
    : "";
  w.document.write(`<!doctype html><html><head><title>${receiptNo}</title>
    <style>body{font-family:Arial,sans-serif;padding:24px;color:#111}h1{font-size:20px;margin:0}
    .muted{color:#555;font-size:12px}table{width:100%;border-collapse:collapse;margin-top:16px}
    td{padding:6px 0;border-bottom:1px dashed #ccc;font-size:14px}.total{font-weight:bold;font-size:16px}
    @media print{button{display:none}}</style></head><body>
    <h1>${tenant?.gym_name || "Fitro360"}</h1>
    <div class="muted">${tenant?.address || ""} ${tenant?.city || ""}<br>${tenant?.phone || ""} ${tenant?.email || ""}
    ${tenant?.gstin ? `<br>GSTIN: ${tenant.gstin}` : ""}</div>
    <h2>${gst ? "GST Invoice / Receipt" : "Payment Receipt"}</h2>
    <div class="muted">Receipt No: ${receiptNo}<br>Date: ${new Date(payment.created_at).toLocaleString("en-IN")}</div>
    <table>
      <tr><td>Member</td><td style="text-align:right">${payment.first_name || ""} ${payment.last_name || ""}</td></tr>
      <tr><td>Method</td><td style="text-align:right">${String(payment.method || "").toUpperCase()}${payment.reference ? ` · Ref ${payment.reference}` : ""}</td></tr>
      ${rows}
      <tr class="total"><td>Paid</td><td style="text-align:right">₹${Number(payment.amount).toLocaleString("en-IN")}</td></tr>
      <tr><td>Balance due</td><td style="text-align:right">₹${Number(balanceDue || 0).toLocaleString("en-IN")}</td></tr>
    </table>
    <p class="muted">Thank you! / நன்றி!</p>
    <button onclick="window.print()">Print / Save PDF</button>
    <script>window.onload=()=>setTimeout(()=>window.print(),300)</script>
    </body></html>`);
  w.document.close();
}

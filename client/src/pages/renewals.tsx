import { useState } from "react";
import { useQuery, useMutation } from "@tanstack/react-query";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { useToast } from "@/hooks/use-toast";
import { apiRequest, queryClient } from "@/lib/queryClient";
import { useI18n } from "@/lib/i18n";
import { inr, waReminderLink, printReceipt } from "@/lib/india";
import { useAuth } from "@/lib/auth";
import { MessageCircle, IndianRupee, RefreshCw, Snowflake, Check, X, QrCode } from "lucide-react";

export default function RenewalsPage() {
  const { toast } = useToast(); const { t, lang } = useI18n(); const { tenant } = useAuth();
  const [tab, setTab] = useState("expiring");
  const [collect, setCollect] = useState<any>(null);
  const [amount, setAmount] = useState(""); const [method, setMethod] = useState("upi");
  const [reference, setReference] = useState(""); const [qr, setQr] = useState<any>(null);
  const { data, isLoading } = useQuery<any>({ queryKey: ["/api/renewals"] });
  const members = data?.members || [];
  const invalidate = () => { queryClient.invalidateQueries({ queryKey: ["/api/renewals"] }); queryClient.invalidateQueries({ queryKey: ["/api/members"] }); };
  const act = useMutation({
    mutationFn: async ({ url, body }: any) => (await apiRequest("POST", url, body)).json(),
    onSuccess: (d: any) => { toast({ title: d.message || "Done", description: d.balanceDue !== undefined ? `Balance due ${inr(d.balanceDue)}` : undefined }); invalidate(); },
    onError: (e: any) => toast({ title: "Error", description: e.message, variant: "destructive" }),
  });
  const filtered = members.filter((m: any) =>
    tab === "expired" ? m.bucket === "expired" :
    tab === "due" ? m.balanceDue > 0 :
    tab === "all" ? true : ["1d", "3d", "7d"].includes(m.bucket));

  const pay = async () => {
    const d = await act.mutateAsync({ url: "/api/collections/pay",
      body: { memberId: collect.id, amount: Number(amount), method, reference } });
    if (d?.payment?.id) {
      const r = await (await apiRequest("GET", `/api/collections/receipt/${d.payment.id}`)).json();
      printReceipt(r);
    }
    setCollect(null); setQr(null); setAmount(""); setReference("");
  };
  const showQr = async () => {
    try {
      const d = await (await apiRequest("POST", "/api/collections/upi-qr", { memberId: collect.id, amount: Number(amount) })).json();
      setQr(d);
    } catch (e: any) { toast({ title: "UPI QR", description: e.message, variant: "destructive" }); }
  };
  const reminder = (m: any) => {
    const detail = m.balanceDue > 0
      ? (lang === "ta" ? `உங்கள் நிலுவை ${inr(m.balanceDue)}. தயவுசெய்து செலுத்தவும்` : `your balance due is ${inr(m.balanceDue)}. Please pay at your convenience`)
      : (lang === "ta" ? `உங்கள் உறுப்பினர் ${m.daysLeft} நாட்களில் காலாவதியாகும். புதுப்பிக்கவும்` : `your membership expires in ${m.daysLeft} day(s). Please renew to continue`);
    return waReminderLink(m.phone, m.first_name, tenant?.gymName || "our gym", detail, lang);
  };

  return (
    <div className="p-4 sm:p-6 space-y-4 max-w-6xl mx-auto">
      <div><h1 className="text-2xl font-bold">{t("Renewals & Dues")}</h1>
        <p className="text-sm text-muted-foreground">Expiring memberships, balance dues, UPI verification and freezes.</p></div>

      <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
        {[[t("Expired"), data?.summary?.expired ?? 0], [t("Expiring soon") + " (7d)", data?.summary?.expiring7 ?? 0],
          ["Members with dues", data?.summary?.dueMembers ?? 0], [t("Balance due"), inr(data?.summary?.totalDue)]].map(([label, v]) => (
          <Card key={label as string}><CardContent className="pt-5">
            <div className="text-2xl font-bold">{v}</div><div className="text-sm text-muted-foreground">{label}</div>
          </CardContent></Card>
        ))}
      </div>

      {(data?.pendingSubmissions?.length > 0) && (
        <Card><CardContent className="pt-5 space-y-3">
          <h2 className="font-semibold">UPI payments to verify</h2>
          {data.pendingSubmissions.map((s: any) => (
            <div key={s.id} className="flex flex-wrap items-center justify-between gap-2 border rounded-lg p-3">
              <div><span className="font-medium">{s.first_name} {s.last_name}</span> · {inr(s.amount)}
                <div className="text-sm text-muted-foreground">UTR: {s.reference} · {new Date(s.created_at).toLocaleString("en-IN")}</div></div>
              <div className="flex gap-2">
                <Button size="sm" onClick={() => act.mutate({ url: `/api/collections/submissions/${s.id}/review`, body: { approve: true } })}>
                  <Check className="h-4 w-4 mr-1" />Approve</Button>
                <Button size="sm" variant="outline" onClick={() => act.mutate({ url: `/api/collections/submissions/${s.id}/review`, body: { approve: false } })}>
                  <X className="h-4 w-4 mr-1" />Reject</Button>
              </div>
            </div>
          ))}
        </CardContent></Card>
      )}

      {(data?.freezes?.length > 0) && (
        <Card><CardContent className="pt-5 space-y-3">
          <h2 className="font-semibold flex items-center gap-2"><Snowflake className="h-5 w-5" />Freeze requests & active freezes</h2>
          {data.freezes.map((f: any) => (
            <div key={f.id} className="flex flex-wrap items-center justify-between gap-2 border rounded-lg p-3">
              <div><span className="font-medium">{f.first_name} {f.last_name}</span> · {f.days} days
                <div className="text-sm text-muted-foreground">{f.status}{f.reason ? ` · ${f.reason}` : ""}</div></div>
              <div className="flex gap-2">
                {f.status === "requested" && (<>
                  <Button size="sm" onClick={() => act.mutate({ url: `/api/freezes/${f.id}/review`, body: { approve: true } })}>Approve</Button>
                  <Button size="sm" variant="outline" onClick={() => act.mutate({ url: `/api/freezes/${f.id}/review`, body: { approve: false } })}>Reject</Button>
                </>)}
                {f.status === "active" && (
                  <Button size="sm" variant="outline" onClick={() => act.mutate({ url: `/api/freezes/${f.id}/unfreeze`, body: {} })}>Unfreeze now</Button>
                )}
              </div>
            </div>
          ))}
        </CardContent></Card>
      )}

      <div className="flex gap-2 flex-wrap">
        {[["expiring", "Expiring in 7 days"], ["expired", t("Expired")], ["due", "Balance due"], ["all", "All members"]].map(([v, l]) => (
          <Button key={v} size="sm" variant={tab === v ? "default" : "outline"} onClick={() => setTab(v)}>{l}</Button>
        ))}
      </div>

      {isLoading ? <p>Loading…</p> : filtered.length === 0 ? (
        <Card><CardContent className="py-10 text-center text-muted-foreground">Nothing here. All clear.</CardContent></Card>
      ) : (
        <div className="grid gap-3 md:grid-cols-2">
          {filtered.map((m: any) => (
            <Card key={m.id}><CardContent className="pt-5 space-y-2">
              <div className="flex items-start justify-between gap-2">
                <div><div className="font-semibold">{m.first_name} {m.last_name}</div>
                  <div className="text-sm text-muted-foreground">{m.phone || ""}{m.plan_name ? ` · ${m.plan_name}` : ""}</div></div>
                <Badge variant={m.bucket === "expired" ? "destructive" : m.bucket === "ok" ? "secondary" : "default"}>
                  {m.daysLeft === null ? "No end date" : m.daysLeft < 0 ? `${-m.daysLeft}d expired` : `${m.daysLeft}d left`}
                </Badge>
              </div>
              <div className="text-sm">
                {m.membership_end && <>Ends {new Date(m.membership_end).toLocaleDateString("en-IN")} · </>}
                {t("Balance due")}: <span className="font-semibold">{inr(m.balanceDue)}</span>
                {m.status === "frozen" && <Badge variant="outline" className="ml-2">Frozen</Badge>}
              </div>
              <div className="flex flex-wrap gap-2">
                <Button size="sm" onClick={() => { setCollect(m); setAmount(String(m.balanceDue > 0 ? m.balanceDue : m.plan_price || "")); }}>
                  <IndianRupee className="h-4 w-4 mr-1" />{t("Collect payment")}</Button>
                <Button size="sm" variant="outline" onClick={() => act.mutate({ url: `/api/renewals/${m.id}/renew`, body: {} })}>
                  <RefreshCw className="h-4 w-4 mr-1" />{t("Renew")}</Button>
                {m.phone && <a href={reminder(m)} target="_blank" rel="noreferrer">
                  <Button size="sm" variant="outline"><MessageCircle className="h-4 w-4 mr-1" />WhatsApp</Button></a>}
                {m.status !== "frozen" && (
                  <Button size="sm" variant="ghost" onClick={() => {
                    const days = prompt("Freeze for how many days?");
                    if (days) act.mutate({ url: `/api/members/${m.id}/freeze`, body: { days: Number(days), reason: prompt("Reason (optional)") || undefined } });
                  }}><Snowflake className="h-4 w-4 mr-1" />Freeze</Button>
                )}
              </div>
            </CardContent></Card>
          ))}
        </div>
      )}

      <Dialog open={!!collect} onOpenChange={(o) => { if (!o) { setCollect(null); setQr(null); } }}>
        <DialogContent className="max-w-[calc(100vw-2rem)] sm:max-w-md">
          <DialogHeader><DialogTitle>{t("Collect payment")} — {collect?.first_name} {collect?.last_name}</DialogTitle></DialogHeader>
          <div className="space-y-3">
            <div className="text-sm text-muted-foreground">{t("Balance due")}: {inr(collect?.balanceDue)} · Partial payment allowed</div>
            <div><Label>{t("Amount")} (₹)</Label><Input inputMode="decimal" value={amount} onChange={(e) => setAmount(e.target.value)} /></div>
            <div><Label>Method</Label>
              <Select value={method} onValueChange={setMethod}><SelectTrigger><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="upi">UPI</SelectItem><SelectItem value="cash">Cash</SelectItem>
                  <SelectItem value="card">Card</SelectItem><SelectItem value="bank">Bank transfer</SelectItem>
                </SelectContent></Select></div>
            <div><Label>Reference / UTR (optional)</Label><Input value={reference} onChange={(e) => setReference(e.target.value)} /></div>
            {method === "upi" && (
              <Button type="button" variant="outline" className="w-full" onClick={showQr}>
                <QrCode className="h-4 w-4 mr-1" />Show UPI QR for this amount</Button>
            )}
            {qr && <div className="text-center"><img src={qr.qrDataUrl} alt="UPI QR" className="mx-auto h-56 w-56" />
              <div className="text-sm">{qr.payeeName} · {qr.upiId} · {inr(qr.amount)}</div></div>}
            <Button className="w-full" onClick={pay} disabled={act.isPending}>Record payment & print receipt</Button>
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );
}

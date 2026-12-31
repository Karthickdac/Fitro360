import { useState } from "react";
import { useQuery, useMutation } from "@tanstack/react-query";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { useToast } from "@/hooks/use-toast";
import { apiRequest, queryClient } from "@/lib/queryClient";
import { useI18n } from "@/lib/i18n";
import { inr, printReceipt } from "@/lib/india";
import { Flame, CalendarCheck, IndianRupee, Salad, Dumbbell, Snowflake, QrCode, Receipt } from "lucide-react";

export default function MyFitroPage() {
  const { toast } = useToast(); const { t } = useI18n();
  const [payOpen, setPayOpen] = useState(false);
  const [amount, setAmount] = useState(""); const [utr, setUtr] = useState(""); const [qr, setQr] = useState<any>(null);
  const [freezeDays, setFreezeDays] = useState(""); const [freezeReason, setFreezeReason] = useState("");
  const { data, isLoading, error } = useQuery<any>({ queryKey: ["/api/member/me/overview"] });
  const invalidate = () => queryClient.invalidateQueries({ queryKey: ["/api/member/me/overview"] });
  const act = useMutation({
    mutationFn: async ({ url, method = "POST", body }: any) => (await apiRequest(method, url, body)).json(),
    onSuccess: (d: any) => { toast({ title: d.message || "Done" }); invalidate(); },
    onError: (e: any) => toast({ title: "Error", description: e.message, variant: "destructive" }),
  });
  if (isLoading) return <div className="p-6">Loading…</div>;
  if (error || !data) return <div className="p-6 text-muted-foreground">
    Your member profile is not linked yet. Please ask your gym to link your login.</div>;
  const { member, plan, expiry, balanceDue, payments, attendance, streak, bookings, sessions, wellness, freezes } = data;
  const bookedIds = new Set(bookings.map((b: any) => b.session_id));
  const showQr = async () => {
    try { setQr(await (await apiRequest("POST", "/api/collections/upi-qr", { amount: Number(amount) })).json()); }
    catch (e: any) { toast({ title: "UPI QR", description: e.message, variant: "destructive" }); }
  };
  return (
    <div className="p-4 sm:p-6 space-y-4 max-w-4xl mx-auto">
      <div>
        <h1 className="text-2xl font-bold">{t("My Fitro")}</h1>
        <p className="text-muted-foreground">{member.first_name} {member.last_name} · {data.tenant?.gym_name}</p>
      </div>

      <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
        <Card><CardContent className="pt-5">
          <div className="text-2xl font-bold">{expiry.daysLeft === null ? "—" : expiry.daysLeft < 0 ? "Expired" : expiry.daysLeft}</div>
          <div className="text-sm text-muted-foreground">{t("Days left")}{plan ? ` · ${plan.name}` : ""}</div>
          {expiry.end && <div className="text-xs text-muted-foreground">Ends {new Date(expiry.end).toLocaleDateString("en-IN")}</div>}
        </CardContent></Card>
        <Card><CardContent className="pt-5">
          <div className="text-2xl font-bold flex items-center gap-1"><Flame className="h-6 w-6 text-orange-500" />{streak}</div>
          <div className="text-sm text-muted-foreground">Day streak · {attendance.length} visits</div>
        </CardContent></Card>
        <Card><CardContent className="pt-5">
          <div className="text-2xl font-bold">{inr(balanceDue)}</div>
          <div className="text-sm text-muted-foreground">{t("Balance due")}</div>
          {balanceDue > 0 && <Button size="sm" className="mt-2" onClick={() => { setAmount(String(balanceDue)); setPayOpen(true); }}>
            <IndianRupee className="h-4 w-4 mr-1" />{t("Pay now")}</Button>}
        </CardContent></Card>
        <Card><CardContent className="pt-5">
          <div className="text-2xl font-bold capitalize">{member.status}</div>
          <div className="text-sm text-muted-foreground">{t("Status")}</div>
        </CardContent></Card>
      </div>

      {wellness.length > 0 && (
        <div className="grid gap-3 md:grid-cols-2">
          {wellness.map((w: any) => (
            <Card key={w.id}><CardContent className="pt-5 space-y-2">
              <div className="font-semibold flex items-center gap-2">
                {w.kind === "diet" ? <Salad className="h-5 w-5 text-emerald-600" /> : <Dumbbell className="h-5 w-5 text-violet-600" />}
                {w.title}</div>
              <ul className="text-sm space-y-1">{(w.items || []).map((i: any, idx: number) => (
                <li key={idx}><span className="font-medium">{i.label}:</span> {i.detail}</li>))}</ul>
              {w.notes && <p className="text-sm text-muted-foreground">{w.notes}</p>}
            </CardContent></Card>
          ))}
        </div>
      )}

      <Card><CardContent className="pt-5 space-y-3">
        <h2 className="font-semibold flex items-center gap-2"><CalendarCheck className="h-5 w-5" />Upcoming classes</h2>
        {sessions.length === 0 ? <p className="text-sm text-muted-foreground">No upcoming classes scheduled.</p> :
          sessions.slice(0, 10).map((s: any) => (
            <div key={s.id} className="flex flex-wrap items-center justify-between gap-2 border rounded-lg p-3">
              <div><span className="font-medium">{s.title}</span>
                <div className="text-sm text-muted-foreground">{new Date(s.start_time).toLocaleString("en-IN")}
                  {s.trainer_first ? ` · ${s.trainer_first}` : ""}</div></div>
              {bookedIds.has(s.id)
                ? <Badge>Booked</Badge>
                : <Button size="sm" onClick={() => act.mutate({ url: `/api/member/me/book/${s.id}`, body: {} })}>{t("Book class")}</Button>}
            </div>
          ))}
        {bookings.length > 0 && <div className="text-sm text-muted-foreground">My bookings: {bookings.map((b: any) => b.title).join(", ")}</div>}
      </CardContent></Card>

      <div className="grid gap-3 md:grid-cols-2">
        <Card><CardContent className="pt-5 space-y-2">
          <h2 className="font-semibold">{t("Payment history")}</h2>
          {payments.length === 0 ? <p className="text-sm text-muted-foreground">No payments yet.</p> :
            payments.slice(0, 10).map((p: any) => (
              <div key={p.id} className="flex items-center justify-between text-sm border-b pb-2">
                <span>{new Date(p.created_at).toLocaleDateString("en-IN")} · {String(p.method).toUpperCase()}</span>
                <span className="flex items-center gap-2 font-medium">{inr(p.amount)}
                  <Button size="sm" variant="ghost" onClick={async () =>
                    printReceipt(await (await apiRequest("GET", `/api/collections/receipt/${p.id}`)).json())}>
                    <Receipt className="h-4 w-4" /></Button></span>
              </div>
            ))}
        </CardContent></Card>

        <Card><CardContent className="pt-5 space-y-3">
          <h2 className="font-semibold flex items-center gap-2"><Snowflake className="h-5 w-5" />{t("Freeze membership")}</h2>
          {freezes.filter((f: any) => ["requested", "active"].includes(f.status)).map((f: any) => (
            <p key={f.id} className="text-sm">Freeze {f.days} days — <Badge variant="secondary">{f.status}</Badge></p>
          ))}
          <div className="flex gap-2">
            <Input inputMode="numeric" placeholder="Days" value={freezeDays} onChange={(e) => setFreezeDays(e.target.value)} className="w-24" />
            <Input placeholder="Reason" value={freezeReason} onChange={(e) => setFreezeReason(e.target.value)} />
          </div>
          <Button variant="outline" onClick={() => act.mutate({ url: "/api/member/me/freeze-request",
            body: { days: Number(freezeDays), reason: freezeReason } })}>Request freeze</Button>
          <h3 className="font-semibold pt-2">{t("Attendance")} (recent)</h3>
          <div className="text-sm text-muted-foreground">
            {attendance.slice(0, 7).map((a: any) => new Date(a.check_in_time).toLocaleDateString("en-IN")).join(" · ") || "No visits yet"}
          </div>
        </CardContent></Card>
      </div>

      <Dialog open={payOpen} onOpenChange={(o) => { setPayOpen(o); if (!o) setQr(null); }}>
        <DialogContent className="max-w-[calc(100vw-2rem)] sm:max-w-md">
          <DialogHeader><DialogTitle>Pay by UPI</DialogTitle></DialogHeader>
          <div className="space-y-3">
            <div><Label>{t("Amount")} (₹)</Label><Input inputMode="decimal" value={amount} onChange={(e) => setAmount(e.target.value)} /></div>
            <Button variant="outline" className="w-full" onClick={showQr}><QrCode className="h-4 w-4 mr-1" />Show UPI QR</Button>
            {qr && <div className="text-center"><img src={qr.qrDataUrl} alt="UPI QR" className="mx-auto h-56 w-56" />
              <div className="text-sm">{qr.payeeName} · {qr.upiId} · {inr(qr.amount)}</div></div>}
            <div><Label>After paying, enter UTR / reference</Label><Input value={utr} onChange={(e) => setUtr(e.target.value)} /></div>
            <Button className="w-full" onClick={async () => {
              await act.mutateAsync({ url: "/api/collections/submit-upi", body: { amount: Number(amount), reference: utr } });
              setPayOpen(false); setUtr("");
            }}>Submit for gym verification</Button>
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );
}

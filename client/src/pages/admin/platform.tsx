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
import { inr } from "@/lib/india";
import { PasswordResetRequestsCard } from "@/components/onboarding-card";

export default function PlatformPage() {
  const { toast } = useToast();
  const [selected, setSelected] = useState<any>(null);
  const [pay, setPay] = useState({ amount: "", method: "upi", reference: "", plan: "basic", periodMonths: "1" });
  const { data: tenants = [], isLoading } = useQuery<any[]>({ queryKey: ["/api/admin/platform/tenants"] });
  const { data: audit = [] } = useQuery<any[]>({ queryKey: ["/api/admin/platform/audit-log"] });
  const { data: subPayments = [] } = useQuery<any[]>({ queryKey: ["/api/admin/platform/subscription-payments"] });
  const invalidate = () => {
    queryClient.invalidateQueries({ queryKey: ["/api/admin/platform/tenants"] });
    queryClient.invalidateQueries({ queryKey: ["/api/admin/platform/audit-log"] });
    queryClient.invalidateQueries({ queryKey: ["/api/admin/platform/subscription-payments"] });
  };
  const act = useMutation({
    mutationFn: async ({ url, body }: any) => (await apiRequest("POST", url, body)).json(),
    onSuccess: (d: any) => { toast({ title: d.message || "Done", description: d.receiptNo ? `Receipt ${d.receiptNo}` : undefined }); invalidate(); },
    onError: (e: any) => toast({ title: "Error", description: e.message, variant: "destructive" }),
  });
  const action = (t: any, a: string, extra: any = {}) =>
    act.mutate({ url: `/api/admin/platform/tenants/${t.id}/action`, body: { action: a, ...extra } });

  return (
    <div className="p-4 sm:p-6 space-y-4 max-w-6xl mx-auto">
      <div><h1 className="text-2xl font-bold">Platform — Gyms & Subscriptions</h1>
        <p className="text-sm text-muted-foreground">Trial, plan, suspend/reactivate, manual subscription payments (UPI/bank). No gateway charging without keys.</p></div>
      <PasswordResetRequestsCard />
      {isLoading ? <p>Loading…</p> : (
        <div className="grid gap-3 md:grid-cols-2">
          {tenants.map((t: any) => (
            <Card key={t.id}><CardContent className="pt-5 space-y-2">
              <div className="flex items-start justify-between gap-2">
                <div><div className="font-semibold">{t.gym_name}</div>
                  <div className="text-sm text-muted-foreground">{t.email || ""} · {t.phone || ""}{t.city ? ` · ${t.city}` : ""}</div></div>
                <Badge variant={t.is_active === false ? "destructive" : t.subscription_status === "trialing" ? "secondary" : "default"}>
                  {t.is_active === false ? "suspended" : t.subscription_status || "trialing"}
                </Badge>
              </div>
              <div className="text-sm capitalize">Plan: <b>{t.subscription_plan}</b>
                {t.subscription_status === "trialing" && <> · Trial {t.trialDaysLeft ?? "—"} days left</>}
                {t.current_period_end && <> · Paid until {new Date(t.current_period_end).toLocaleDateString("en-IN")}</>}
              </div>
              <div className="text-sm text-muted-foreground">
                {t.member_count} members · {t.branch_count} branches · {t.trainer_count} trainers · {t.user_count} users
              </div>
              <div className="flex flex-wrap gap-2">
                <Select value={t.subscription_plan || "basic"} onValueChange={(v) => action(t, "change_plan", { plan: v })}>
                  <SelectTrigger className="w-32 h-9"><SelectValue /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="basic">Basic ₹999</SelectItem>
                    <SelectItem value="pro">Pro ₹1,999</SelectItem>
                    <SelectItem value="premium">Premium ₹2,999</SelectItem>
                  </SelectContent>
                </Select>
                <Button size="sm" variant="outline" onClick={() => action(t, "extend_trial", { days: 14 })}>Extend trial +14d</Button>
                <Button size="sm" variant="outline" onClick={() => action(t, "activate")}>Activate</Button>
                <Button size="sm" variant="outline" onClick={() => action(t, "mark_past_due")}>Past due</Button>
                {t.is_active === false
                  ? <Button size="sm" onClick={() => action(t, "reactivate")}>Reactivate</Button>
                  : <Button size="sm" variant="destructive" onClick={() => confirm(`Suspend ${t.gym_name}? Their users will be blocked.`) && action(t, "suspend")}>Suspend</Button>}
                <Button size="sm" onClick={() => { setSelected(t); setPay({ ...pay, plan: t.subscription_plan || "basic" }); }}>
                  Record subscription payment</Button>
              </div>
            </CardContent></Card>
          ))}
        </div>
      )}

      {subPayments.length > 0 && (
        <Card><CardContent className="pt-5 space-y-2">
          <h2 className="font-semibold">Subscription payments</h2>
          {subPayments.slice(0, 20).map((p: any) => (
            <div key={p.id} className="flex flex-wrap justify-between gap-2 text-sm border-b pb-2">
              <span>{p.gym_name} · {p.plan_name} · {p.period_months} month(s) · {String(p.method).toUpperCase()}{p.reference ? ` · ${p.reference}` : ""}</span>
              <span className="font-medium">{inr(p.amount)} · {new Date(p.created_at).toLocaleDateString("en-IN")}</span>
            </div>
          ))}
        </CardContent></Card>
      )}

      {audit.length > 0 && (
        <Card><CardContent className="pt-5 space-y-2">
          <h2 className="font-semibold">Admin action log</h2>
          {audit.slice(0, 20).map((a: any) => (
            <div key={a.id} className="text-sm border-b pb-2">
              {new Date(a.created_at).toLocaleString("en-IN")} · <b>{a.action}</b>{a.gym_name ? ` · ${a.gym_name}` : ""}
            </div>
          ))}
        </CardContent></Card>
      )}

      <Dialog open={!!selected} onOpenChange={(o) => !o && setSelected(null)}>
        <DialogContent className="max-w-[calc(100vw-2rem)] sm:max-w-md">
          <DialogHeader><DialogTitle>Subscription payment — {selected?.gym_name}</DialogTitle></DialogHeader>
          <div className="space-y-3">
            <div><Label>Plan</Label>
              <Select value={pay.plan} onValueChange={(v) => setPay({ ...pay, plan: v })}>
                <SelectTrigger><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="basic">Basic ₹999/mo</SelectItem>
                  <SelectItem value="pro">Pro ₹1,999/mo</SelectItem>
                  <SelectItem value="premium">Premium ₹2,999/mo</SelectItem>
                </SelectContent></Select></div>
            <div><Label>Period</Label>
              <Select value={pay.periodMonths} onValueChange={(v) => setPay({ ...pay, periodMonths: v })}>
                <SelectTrigger><SelectValue /></SelectTrigger>
                <SelectContent><SelectItem value="1">Monthly</SelectItem><SelectItem value="12">Yearly (10 months price)</SelectItem></SelectContent>
              </Select></div>
            <div><Label>Amount received (₹)</Label><Input inputMode="decimal" value={pay.amount} onChange={(e) => setPay({ ...pay, amount: e.target.value })} /></div>
            <div><Label>Method</Label>
              <Select value={pay.method} onValueChange={(v) => setPay({ ...pay, method: v })}>
                <SelectTrigger><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="upi">UPI</SelectItem><SelectItem value="bank">Bank</SelectItem>
                  <SelectItem value="cash">Cash</SelectItem><SelectItem value="card">Card</SelectItem>
                </SelectContent></Select></div>
            <div><Label>Reference / UTR</Label><Input value={pay.reference} onChange={(e) => setPay({ ...pay, reference: e.target.value })} /></div>
            <Button className="w-full" onClick={async () => {
              await act.mutateAsync({ url: `/api/admin/platform/tenants/${selected.id}/subscription-payment`,
                body: { ...pay, amount: Number(pay.amount), periodMonths: Number(pay.periodMonths) } });
              setSelected(null);
            }}>Record payment & activate</Button>
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );
}

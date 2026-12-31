import { useQuery, useMutation } from "@tanstack/react-query";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { useLocation } from "wouter";
import { apiRequest, queryClient } from "@/lib/queryClient";
import { useToast } from "@/hooks/use-toast";
import { CheckCircle2, Circle, KeyRound } from "lucide-react";

export function OnboardingCard() {
  const [, navigate] = useLocation();
  const { data } = useQuery<any>({ queryKey: ["/api/onboarding"] });
  if (!data) return null;
  const done = data.steps.filter((s: any) => s.done).length;
  const trial = data.trial;
  if (done === data.steps.length && trial?.status !== "trialing") return null;
  return (
    <Card className="mb-4 border-violet-200">
      <CardContent className="pt-5 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="font-semibold">Getting started ({done}/{data.steps.length})</h2>
          {trial?.status === "trialing" && (
            <Badge variant="secondary">Free trial · {trial.daysLeft ?? "—"} days left · {trial.plan} plan</Badge>
          )}
          {trial?.status === "past_due" && <Badge variant="destructive">Subscription past due</Badge>}
        </div>
        <div className="grid gap-2 sm:grid-cols-2">
          {data.steps.map((s: any) => (
            <button key={s.key} onClick={() => navigate(s.href)}
              className="flex items-center gap-2 text-left text-sm rounded-lg border p-3 hover:bg-accent">
              {s.done ? <CheckCircle2 className="h-5 w-5 text-emerald-600 shrink-0" />
                      : <Circle className="h-5 w-5 text-muted-foreground shrink-0" />}
              <span className={s.done ? "line-through text-muted-foreground" : ""}>{s.label}</span>
            </button>
          ))}
        </div>
      </CardContent>
    </Card>
  );
}

export function PasswordResetRequestsCard() {
  const { toast } = useToast();
  const { data = [] } = useQuery<any[]>({ queryKey: ["/api/password-reset-requests"] });
  const pending = data.filter((r: any) => r.status === "pending");
  const reset = useMutation({
    mutationFn: async (id: string) => (await apiRequest("POST", `/api/password-reset-requests/${id}/reset`, {})).json(),
    onSuccess: (d: any) => {
      toast({ title: "Temporary password created", description: `${d.temporaryPassword} — share it with the user directly.` });
      queryClient.invalidateQueries({ queryKey: ["/api/password-reset-requests"] });
    },
    onError: (e: any) => toast({ title: "Error", description: e.message, variant: "destructive" }),
  });
  if (pending.length === 0) return null;
  return (
    <Card className="mb-4"><CardContent className="pt-5 space-y-2">
      <h2 className="font-semibold flex items-center gap-2"><KeyRound className="h-5 w-5" />Password reset requests</h2>
      {pending.map((r: any) => (
        <div key={r.id} className="flex flex-wrap items-center justify-between gap-2 border rounded-lg p-3 text-sm">
          <span>{r.identifier}{r.gym_name ? ` · ${r.gym_name}` : ""} · {new Date(r.created_at).toLocaleString("en-IN")}</span>
          <Button size="sm" disabled={!r.user_id} onClick={() => reset.mutate(r.id)}>
            {r.user_id ? "Reset & get temp password" : "No matching account"}
          </Button>
        </div>
      ))}
    </CardContent></Card>
  );
}

export function UsageCard() {
  const { data } = useQuery<any>({ queryKey: ["/api/tenant/usage"] });
  if (!data) return null;
  const rows: [string, number, number][] = [
    ["Members", data.usage.members, data.limits.members],
    ["Branches", data.usage.branches, data.limits.branches],
    ["Trainers", data.usage.trainers, data.limits.trainers],
  ];
  return (
    <Card><CardContent className="pt-5 space-y-3">
      <h2 className="font-semibold capitalize">{data.plan} plan usage
        {data.subscriptionStatus === "trialing" && <Badge variant="secondary" className="ml-2">Trial · {data.trialDaysLeft} days left</Badge>}
      </h2>
      {rows.map(([label, used, limit]) => (
        <div key={label}>
          <div className="flex justify-between text-sm"><span>{label}</span><span>{used} / {limit}</span></div>
          <div className="h-2 rounded bg-muted overflow-hidden">
            <div className={`h-full ${used >= limit ? "bg-red-500" : "bg-violet-600"}`}
              style={{ width: `${Math.min(100, (used / Math.max(1, limit)) * 100)}%` }} />
          </div>
        </div>
      ))}
      <p className="text-sm text-muted-foreground">Need more? Contact Fitro360 to upgrade — Basic ₹999 · Pro ₹1,999 · Premium ₹2,999/month.</p>
    </CardContent></Card>
  );
}

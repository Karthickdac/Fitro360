import { useState } from "react";
import { useQuery, useMutation } from "@tanstack/react-query";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { useToast } from "@/hooks/use-toast";
import { apiRequest, queryClient } from "@/lib/queryClient";
import { useI18n } from "@/lib/i18n";
import { waReminderLink } from "@/lib/india";
import { useAuth } from "@/lib/auth";
import { Plus, Phone, MessageCircle, UserPlus, CalendarCheck, Trash2 } from "lucide-react";

const STATUS = ["new", "contacted", "trial_booked", "converted", "lost"];
const SOURCES = [
  ["walk_in", "Walk-in"], ["instagram", "Instagram"], ["referral", "Referral"],
  ["website", "Website"], ["other", "Other"],
] as const;

export default function LeadsPage() {
  const { toast } = useToast(); const { t, lang } = useI18n(); const { tenant } = useAuth();
  const [open, setOpen] = useState(false);
  const [filter, setFilter] = useState("all");
  const [form, setForm] = useState({ name: "", phone: "", email: "", source: "walk_in", interestedPlanName: "", followUpDate: "", notes: "" });
  const { data, isLoading } = useQuery<any>({ queryKey: ["/api/leads"] });
  const leads = (data?.leads || []).filter((l: any) => filter === "all" || l.status === filter);
  const stats = data?.stats || {};
  const invalidate = () => queryClient.invalidateQueries({ queryKey: ["/api/leads"] });
  const act = useMutation({
    mutationFn: async ({ url, method = "POST", body }: any) => (await apiRequest(method, url, body)).json(),
    onSuccess: (d: any) => { toast({ title: d.message || "Done" }); invalidate(); queryClient.invalidateQueries({ queryKey: ["/api/members"] }); },
    onError: (e: any) => toast({ title: "Error", description: e.message, variant: "destructive" }),
  });
  const create = async (e: React.FormEvent) => {
    e.preventDefault();
    await act.mutateAsync({ url: "/api/leads", body: form });
    setOpen(false); setForm({ name: "", phone: "", email: "", source: "walk_in", interestedPlanName: "", followUpDate: "", notes: "" });
  };
  return (
    <div className="p-4 sm:p-6 space-y-4 max-w-6xl mx-auto">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div><h1 className="text-2xl font-bold">{t("Leads")}</h1>
          <p className="text-sm text-muted-foreground">Enquiries, follow-ups, trial classes and conversion.</p></div>
        <Dialog open={open} onOpenChange={setOpen}>
          <DialogTrigger asChild><Button><Plus className="h-4 w-4 mr-1" />{t("Add lead")}</Button></DialogTrigger>
          <DialogContent className="max-w-[calc(100vw-2rem)] sm:max-w-md">
            <DialogHeader><DialogTitle>{t("Add lead")}</DialogTitle></DialogHeader>
            <form onSubmit={create} className="space-y-3">
              <div><Label>{t("Name")}</Label><Input required value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} /></div>
              <div><Label>{t("Mobile")}</Label><Input required inputMode="numeric" value={form.phone} onChange={(e) => setForm({ ...form, phone: e.target.value })} /></div>
              <div><Label>{t("Email")}</Label><Input type="email" value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} /></div>
              <div><Label>Source</Label>
                <Select value={form.source} onValueChange={(v) => setForm({ ...form, source: v })}>
                  <SelectTrigger><SelectValue /></SelectTrigger>
                  <SelectContent>{SOURCES.map(([v, l]) => <SelectItem key={v} value={v}>{l}</SelectItem>)}</SelectContent>
                </Select></div>
              <div><Label>Interested plan</Label><Input value={form.interestedPlanName} onChange={(e) => setForm({ ...form, interestedPlanName: e.target.value })} placeholder="e.g. Monthly" /></div>
              <div><Label>Follow-up date</Label><Input type="date" value={form.followUpDate} onChange={(e) => setForm({ ...form, followUpDate: e.target.value })} /></div>
              <div><Label>Notes</Label><Input value={form.notes} onChange={(e) => setForm({ ...form, notes: e.target.value })} /></div>
              <Button className="w-full">{t("Save")}</Button>
            </form>
          </DialogContent>
        </Dialog>
      </div>

      <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
        {[["Total leads", stats.total ?? 0], [t("Follow-up due"), stats.follow_up_due ?? 0],
          ["Trial booked", stats.trials ?? 0], ["Conversion", `${stats.conversionRate ?? 0}%`]].map(([label, v]) => (
          <Card key={label as string}><CardContent className="pt-5">
            <div className="text-2xl font-bold">{v}</div><div className="text-sm text-muted-foreground">{label}</div>
          </CardContent></Card>
        ))}
      </div>

      <div className="flex gap-2 flex-wrap">
        {["all", ...STATUS].map((s) => (
          <Button key={s} size="sm" variant={filter === s ? "default" : "outline"} onClick={() => setFilter(s)}>
            {s.replace("_", " ")}
          </Button>
        ))}
      </div>

      {isLoading ? <p>Loading…</p> : leads.length === 0 ? (
        <Card><CardContent className="py-10 text-center text-muted-foreground">
          No leads here yet. Add your first enquiry.</CardContent></Card>
      ) : (
        <div className="grid gap-3 md:grid-cols-2">
          {leads.map((l: any) => (
            <Card key={l.id}><CardContent className="pt-5 space-y-2">
              <div className="flex items-start justify-between gap-2">
                <div><div className="font-semibold">{l.name}</div>
                  <div className="text-sm text-muted-foreground">{l.phone} · {SOURCES.find(([v]) => v === l.source)?.[1] || l.source}
                    {l.interested_plan_name ? ` · ${l.interested_plan_name}` : ""}</div></div>
                <Badge variant={l.status === "converted" ? "default" : l.status === "lost" ? "destructive" : "secondary"}>
                  {l.status.replace("_", " ")}</Badge>
              </div>
              {l.follow_up_date && <div className="text-sm">Follow-up: {new Date(l.follow_up_date).toLocaleDateString("en-IN")}</div>}
              {l.trial_date && <div className="text-sm">Trial: {new Date(l.trial_date).toLocaleString("en-IN")}</div>}
              {l.notes && <div className="text-sm text-muted-foreground">{l.notes}</div>}
              <div className="flex flex-wrap gap-2 pt-1">
                <a href={`tel:${l.phone}`}><Button size="sm" variant="outline"><Phone className="h-4 w-4 mr-1" />Call</Button></a>
                <a href={waReminderLink(l.phone, l.name, tenant?.gymName || "our gym",
                    lang === "ta" ? "உங்கள் ஜிம் விசாரணை குறித்து பேசலாமா?" : "shall we discuss your gym enquiry?", lang)}
                  target="_blank" rel="noreferrer">
                  <Button size="sm" variant="outline"><MessageCircle className="h-4 w-4 mr-1" />WhatsApp</Button></a>
                {l.status !== "converted" && l.status !== "lost" && (<>
                  <Button size="sm" variant="outline" onClick={() => act.mutate({ url: `/api/leads/${l.id}/trial`, body: {} })}>
                    <CalendarCheck className="h-4 w-4 mr-1" />{t("Trial class")}</Button>
                  <Button size="sm" onClick={() => act.mutate({ url: `/api/leads/${l.id}/convert`, body: {} })}>
                    <UserPlus className="h-4 w-4 mr-1" />{t("Convert to member")}</Button>
                  <Select value={l.status} onValueChange={(v) => act.mutate({ url: `/api/leads/${l.id}`, method: "PATCH", body: { status: v } })}>
                    <SelectTrigger className="w-36 h-9"><SelectValue /></SelectTrigger>
                    <SelectContent>{STATUS.map((s) => <SelectItem key={s} value={s}>{s.replace("_", " ")}</SelectItem>)}</SelectContent>
                  </Select>
                </>)}
                <Button size="sm" variant="ghost" onClick={() => act.mutate({ url: `/api/leads/${l.id}`, method: "DELETE" })}>
                  <Trash2 className="h-4 w-4" /></Button>
              </div>
            </CardContent></Card>
          ))}
        </div>
      )}
    </div>
  );
}

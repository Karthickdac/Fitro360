import { useState } from "react";
import { useQuery, useMutation } from "@tanstack/react-query";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import { Textarea } from "@/components/ui/textarea";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { useToast } from "@/hooks/use-toast";
import { apiRequest, queryClient } from "@/lib/queryClient";
import { useI18n } from "@/lib/i18n";
import { Plus, Salad, Dumbbell, Trash2, UserPlus } from "lucide-react";

export default function WellnessPage() {
  const { toast } = useToast(); const { t } = useI18n();
  const [open, setOpen] = useState(false);
  const [assignFor, setAssignFor] = useState<any>(null);
  const [memberId, setMemberId] = useState(""); const [notes, setNotes] = useState("");
  const [form, setForm] = useState({ kind: "diet", title: "", description: "", itemsText: "" });
  const { data: templates = [] } = useQuery<any[]>({ queryKey: ["/api/wellness/templates"] });
  const { data: assignments = [] } = useQuery<any[]>({ queryKey: ["/api/wellness/assignments"] });
  const { data: membersData } = useQuery<any>({ queryKey: ["/api/members"] });
  const members = Array.isArray(membersData) ? membersData : membersData?.members || [];
  const invalidate = () => {
    queryClient.invalidateQueries({ queryKey: ["/api/wellness/templates"] });
    queryClient.invalidateQueries({ queryKey: ["/api/wellness/assignments"] });
  };
  const act = useMutation({
    mutationFn: async ({ url, method = "POST", body }: any) => (await apiRequest(method, url, body)).json(),
    onSuccess: (d: any) => { toast({ title: d.message || "Done" }); invalidate(); },
    onError: (e: any) => toast({ title: "Error", description: e.message, variant: "destructive" }),
  });
  const create = async (e: React.FormEvent) => {
    e.preventDefault();
    const items = form.itemsText.split("\n").map((line) => {
      const [label, ...rest] = line.split(":");
      return { label: (label || "").trim(), detail: rest.join(":").trim() };
    }).filter((i) => i.label && i.detail);
    await act.mutateAsync({ url: "/api/wellness/templates", body: { kind: form.kind, title: form.title, description: form.description, items } });
    setOpen(false); setForm({ kind: "diet", title: "", description: "", itemsText: "" });
  };
  return (
    <div className="p-4 sm:p-6 space-y-4 max-w-6xl mx-auto">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div><h1 className="text-2xl font-bold">{t("Diet & Workout")}</h1>
          <p className="text-sm text-muted-foreground">Trainer-made templates, assigned to members. Members see them in My Fitro.</p></div>
        <Dialog open={open} onOpenChange={setOpen}>
          <DialogTrigger asChild><Button><Plus className="h-4 w-4 mr-1" />New template</Button></DialogTrigger>
          <DialogContent className="max-w-[calc(100vw-2rem)] sm:max-w-lg">
            <DialogHeader><DialogTitle>New diet / workout template</DialogTitle></DialogHeader>
            <form onSubmit={create} className="space-y-3">
              <div><Label>Type</Label>
                <Select value={form.kind} onValueChange={(v) => setForm({ ...form, kind: v })}>
                  <SelectTrigger><SelectValue /></SelectTrigger>
                  <SelectContent><SelectItem value="diet">Diet</SelectItem><SelectItem value="workout">Workout</SelectItem></SelectContent>
                </Select></div>
              <div><Label>Title</Label><Input required value={form.title} onChange={(e) => setForm({ ...form, title: e.target.value })} /></div>
              <div><Label>Description</Label><Input value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} /></div>
              <div><Label>Items — one per line, "Label: detail"</Label>
                <Textarea rows={7} value={form.itemsText} onChange={(e) => setForm({ ...form, itemsText: e.target.value })}
                  placeholder={"8:00 AM Breakfast: Idli with sambar\n1:00 PM Lunch: Rice, dal, vegetables"} /></div>
              <Button className="w-full">{t("Save")} template</Button>
            </form>
          </DialogContent>
        </Dialog>
      </div>

      <div className="grid gap-3 md:grid-cols-2">
        {templates.map((tpl: any) => (
          <Card key={tpl.id}><CardContent className="pt-5 space-y-2">
            <div className="flex items-start justify-between gap-2">
              <div className="font-semibold flex items-center gap-2">
                {tpl.kind === "diet" ? <Salad className="h-5 w-5 text-emerald-600" /> : <Dumbbell className="h-5 w-5 text-violet-600" />}
                {tpl.title}</div>
              {tpl.is_sample && <Badge variant="secondary">Sample</Badge>}
            </div>
            {tpl.description && <p className="text-sm text-muted-foreground">{tpl.description}</p>}
            <ul className="text-sm space-y-1">
              {(tpl.items || []).map((i: any, idx: number) => (
                <li key={idx}><span className="font-medium">{i.label}:</span> {i.detail}</li>
              ))}
            </ul>
            <div className="flex gap-2 pt-1">
              <Button size="sm" onClick={() => setAssignFor(tpl)}><UserPlus className="h-4 w-4 mr-1" />Assign to member</Button>
              <Button size="sm" variant="ghost" onClick={() => act.mutate({ url: `/api/wellness/templates/${tpl.id}`, method: "DELETE" })}>
                <Trash2 className="h-4 w-4" /></Button>
            </div>
          </CardContent></Card>
        ))}
      </div>

      {assignments.length > 0 && (
        <Card><CardContent className="pt-5 space-y-2">
          <h2 className="font-semibold">Assigned plans</h2>
          {assignments.map((a: any) => (
            <div key={a.id} className="flex flex-wrap items-center justify-between gap-2 border rounded-lg p-3">
              <div><span className="font-medium">{a.first_name} {a.last_name}</span> · {a.title}
                <div className="text-sm text-muted-foreground">{a.kind}{a.notes ? ` · ${a.notes}` : ""}</div></div>
              <Button size="sm" variant="ghost" onClick={() => act.mutate({ url: `/api/wellness/assignments/${a.id}`, method: "DELETE" })}>
                <Trash2 className="h-4 w-4" /></Button>
            </div>
          ))}
        </CardContent></Card>
      )}

      <Dialog open={!!assignFor} onOpenChange={(o) => !o && setAssignFor(null)}>
        <DialogContent className="max-w-[calc(100vw-2rem)] sm:max-w-md">
          <DialogHeader><DialogTitle>Assign: {assignFor?.title}</DialogTitle></DialogHeader>
          <div className="space-y-3">
            <div><Label>{t("Member")}</Label>
              <Select value={memberId} onValueChange={setMemberId}>
                <SelectTrigger><SelectValue placeholder="Select member" /></SelectTrigger>
                <SelectContent>{members.map((m: any) => (
                  <SelectItem key={m.id} value={m.id}>{m.firstName} {m.lastName}</SelectItem>))}</SelectContent>
              </Select></div>
            <div><Label>Notes for member</Label><Input value={notes} onChange={(e) => setNotes(e.target.value)} /></div>
            <Button className="w-full" disabled={!memberId} onClick={async () => {
              await act.mutateAsync({ url: "/api/wellness/assign", body: { memberId, templateId: assignFor.id, notes } });
              setAssignFor(null); setNotes("");
            }}>Assign plan</Button>
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );
}

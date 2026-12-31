import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { useLocation } from "wouter";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import { useToast } from "@/hooks/use-toast";
import { useAuth } from "@/lib/auth";
import { LanguageToggle, useI18n } from "@/lib/i18n";
import { inr } from "@/lib/india";
import {
  Dumbbell, Users, CalendarCheck, IndianRupee, MessageCircle, Snowflake,
  Salad, Fingerprint, BarChart3, Check, ShieldCheck, Smartphone,
} from "lucide-react";

const FEATURES = [
  { icon: Users, title: "Members & plans", text: "Memberships, renewals, freeze/pause and member history in one place." },
  { icon: IndianRupee, title: "UPI collections & dues", text: "Dynamic UPI QR, partial payments, balance-due tracking, GST receipts." },
  { icon: MessageCircle, title: "WhatsApp reminders", text: "One-tap renewal and dues reminders in English or Tamil. No bulk spam." },
  { icon: CalendarCheck, title: "Attendance & classes", text: "QR check-in, class schedule and bookings, biometric device support." },
  { icon: Salad, title: "Diet & workout plans", text: "Trainer-made plans assigned to members, visible in the member app." },
  { icon: Fingerprint, title: "Leads to members", text: "Enquiry CRM with follow-ups, trial classes and one-tap conversion." },
  { icon: Snowflake, title: "Freeze memberships", text: "Pause for travel or injury — expiry extends automatically." },
  { icon: BarChart3, title: "Reports that are real", text: "Collections, dues, conversion and attendance from your actual data." },
  { icon: Smartphone, title: "Member PWA", text: "Members see plan, dues, attendance streak and pay by UPI from their phone." },
];

function Shell({ children }: { children: React.ReactNode }) {
  const [, navigate] = useLocation();
  return (
    <div className="min-h-dvh bg-background">
      <header className="sticky top-0 z-10 border-b bg-background/95 backdrop-blur">
        <div className="mx-auto max-w-6xl px-4 py-3 flex items-center justify-between gap-2">
          <button className="flex items-center gap-2 font-bold text-lg" onClick={() => navigate("/")}>
            <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-gradient-to-br from-violet-500 to-violet-700 text-white">
              <Dumbbell className="h-5 w-5" />
            </span> Fitro360
          </button>
          <div className="flex items-center gap-2">
            <LanguageToggle />
            <Button variant="ghost" className="hidden sm:inline-flex" onClick={() => navigate("/login")}>Sign in</Button>
            <Button onClick={() => navigate("/signup")}>Free trial</Button>
          </div>
        </div>
      </header>
      {children}
      <footer className="border-t py-6 text-center text-sm text-muted-foreground">
        Fitro360 — gym management software for Indian gyms. Prices in INR, GST extra where applicable.
      </footer>
    </div>
  );
}

export function LandingPage() {
  const [, navigate] = useLocation();
  const { data } = useQuery<any>({ queryKey: ["/api/public/plans"] });
  const plans = data?.plans?.length ? data.plans : [
    { name: "Basic", price_monthly: 999, price_annual: 9990, features: ["Up to 100 members", "1 branch", "UPI collections", "Renewal reminders"] },
    { name: "Pro", price_monthly: 1999, price_annual: 19990, is_popular: true, features: ["Up to 500 members", "3 branches", "Leads CRM", "Diet & workout plans", "Member PWA"] },
    { name: "Premium", price_monthly: 2999, price_annual: 29990, features: ["Up to 5,000 members", "10 branches", "Biometric access", "Advanced reports"] },
  ];
  return (
    <Shell>
      <main className="mx-auto max-w-6xl px-4">
        <section className="py-14 text-center">
          <Badge variant="secondary" className="mb-4">Made for Indian gyms · EN / தமிழ்</Badge>
          <h1 className="text-4xl sm:text-5xl font-extrabold tracking-tight">
            Run your gym. Collect on time.<br className="hidden sm:block" /> Grow every month.
          </h1>
          <p className="mx-auto mt-4 max-w-2xl text-muted-foreground text-lg">
            Fitro360 brings members, UPI collections, renewals, leads, attendance and
            diet/workout plans into one simple system — so dues don't slip and members stay longer.
          </p>
          <div className="mt-8 flex flex-wrap justify-center gap-3">
            <Button size="lg" onClick={() => navigate("/signup")}>Start 14-day free trial</Button>
            <Button size="lg" variant="outline" onClick={() => navigate("/login")}>Sign in</Button>
          </div>
          <p className="mt-3 text-sm text-muted-foreground flex items-center justify-center gap-1">
            <ShieldCheck className="h-4 w-4" /> No card required for trial · Cancel anytime
          </p>
        </section>

        <section className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3 pb-14">
          {FEATURES.map((f) => (
            <Card key={f.title}><CardContent className="pt-6">
              <f.icon className="h-8 w-8 text-violet-600 mb-3" />
              <h3 className="font-semibold">{f.title}</h3>
              <p className="text-sm text-muted-foreground mt-1">{f.text}</p>
            </CardContent></Card>
          ))}
        </section>

        <section className="pb-16" id="pricing">
          <h2 className="text-3xl font-bold text-center">Simple INR pricing</h2>
          <p className="text-center text-muted-foreground mt-2">Yearly plan = pay for 10 months, use for 12.</p>
          <div className="grid gap-4 md:grid-cols-3 mt-8">
            {plans.map((p: any) => (
              <Card key={p.name} className={p.is_popular ? "border-violet-500 shadow-lg" : ""}>
                <CardHeader>
                  <CardTitle className="flex items-center justify-between">{p.name}
                    {p.is_popular && <Badge>Popular</Badge>}</CardTitle>
                  <div className="text-3xl font-extrabold">{inr(p.price_monthly)}<span className="text-base font-normal text-muted-foreground">/month</span></div>
                  <div className="text-sm text-muted-foreground">{inr(p.price_annual)}/year</div>
                </CardHeader>
                <CardContent>
                  <ul className="space-y-2 text-sm">
                    {(p.features || []).slice(0, 6).map((x: string) => (
                      <li key={x} className="flex gap-2"><Check className="h-4 w-4 text-emerald-600 shrink-0" />{x}</li>
                    ))}
                  </ul>
                  <Button className="w-full mt-6" variant={p.is_popular ? "default" : "outline"}
                    onClick={() => navigate(`/signup?plan=${String(p.name).toLowerCase()}`)}>
                    Start free trial
                  </Button>
                </CardContent>
              </Card>
            ))}
          </div>
        </section>
      </main>
    </Shell>
  );
}

export function SignupPage() {
  const [, navigate] = useLocation();
  const { toast } = useToast();
  const { refetch } = useAuth();
  const [form, setForm] = useState({ gymName: "", ownerName: "", mobile: "", email: "", city: "", password: "" });
  const [busy, setBusy] = useState(false);
  const plan = new URLSearchParams(window.location.search).get("plan") || "basic";
  const set = (k: string) => (e: any) => setForm({ ...form, [k]: e.target.value });
  const submit = async (e: React.FormEvent) => {
    e.preventDefault(); setBusy(true);
    try {
      const res = await fetch("/api/public/signup", {
        method: "POST", headers: { "Content-Type": "application/json" }, credentials: "include",
        body: JSON.stringify({ ...form, plan }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.message || "Signup failed");
      toast({ title: "Welcome to Fitro360", description: "Your 14-day free trial has started." });
      await refetch();
      navigate("/dashboard");
    } catch (err: any) {
      toast({ title: "Could not sign up", description: err.message, variant: "destructive" });
    } finally { setBusy(false); }
  };
  return (
    <Shell>
      <main className="mx-auto max-w-md px-4 py-10">
        <Card><CardHeader>
          <CardTitle className="text-2xl">Start your free trial</CardTitle>
          <p className="text-sm text-muted-foreground">14 days free · {plan} plan · No card required</p>
        </CardHeader><CardContent>
          <form onSubmit={submit} className="space-y-4">
            <div><Label>Gym name</Label><Input required value={form.gymName} onChange={set("gymName")} placeholder="e.g. Iron Temple Fitness" /></div>
            <div><Label>Owner name</Label><Input required value={form.ownerName} onChange={set("ownerName")} /></div>
            <div><Label>Mobile (WhatsApp)</Label><Input required inputMode="numeric" value={form.mobile} onChange={set("mobile")} placeholder="10-digit mobile" /></div>
            <div><Label>Email (your login)</Label><Input required type="email" value={form.email} onChange={set("email")} /></div>
            <div><Label>City</Label><Input value={form.city} onChange={set("city")} placeholder="e.g. Dindigul" /></div>
            <div><Label>Password</Label><Input required type="password" minLength={8} value={form.password} onChange={set("password")} placeholder="At least 8 characters" /></div>
            <Button className="w-full" size="lg" disabled={busy}>{busy ? "Creating your gym…" : "Create my gym — free"}</Button>
            <p className="text-sm text-center text-muted-foreground">
              Already have an account? <button type="button" className="underline" onClick={() => navigate("/login")}>Sign in</button>
            </p>
          </form>
        </CardContent></Card>
      </main>
    </Shell>
  );
}

export function ForgotPasswordPage() {
  const [, navigate] = useLocation();
  const { toast } = useToast();
  const [identifier, setIdentifier] = useState("");
  const [done, setDone] = useState<string | null>(null);
  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    const res = await fetch("/api/public/forgot-password", {
      method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ identifier }),
    });
    const data = await res.json();
    if (!res.ok) { toast({ title: "Error", description: data.message, variant: "destructive" }); return; }
    setDone(data.message);
  };
  return (
    <Shell>
      <main className="mx-auto max-w-md px-4 py-10">
        <Card><CardHeader><CardTitle className="text-2xl">Forgot password</CardTitle></CardHeader>
        <CardContent>
          {done ? (
            <div className="space-y-4"><p className="text-sm">{done}</p>
              <Button className="w-full" onClick={() => navigate("/login")}>Back to sign in</Button></div>
          ) : (
            <form onSubmit={submit} className="space-y-4">
              <div><Label>Email, mobile or username</Label>
                <Input required value={identifier} onChange={(e) => setIdentifier(e.target.value)} /></div>
              <Button className="w-full" size="lg">Request password reset</Button>
            </form>
          )}
        </CardContent></Card>
      </main>
    </Shell>
  );
}

export function ResetPasswordPage() {
  const [, navigate] = useLocation();
  const { toast } = useToast();
  const [password, setPassword] = useState("");
  const token = new URLSearchParams(window.location.search).get("token") || "";
  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    const res = await fetch("/api/public/reset-password", {
      method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ token, password }),
    });
    const data = await res.json();
    if (!res.ok) { toast({ title: "Error", description: data.message, variant: "destructive" }); return; }
    toast({ title: data.message }); navigate("/login");
  };
  return (
    <Shell><main className="mx-auto max-w-md px-4 py-10">
      <Card><CardHeader><CardTitle className="text-2xl">Set new password</CardTitle></CardHeader>
      <CardContent><form onSubmit={submit} className="space-y-4">
        <div><Label>New password</Label><Input required type="password" minLength={8} value={password} onChange={(e) => setPassword(e.target.value)} /></div>
        <Button className="w-full" size="lg">Update password</Button>
      </form></CardContent></Card>
    </main></Shell>
  );
}

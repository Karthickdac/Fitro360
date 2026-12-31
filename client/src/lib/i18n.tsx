import { createContext, useContext, useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import { Languages } from "lucide-react";

export type Lang = "en" | "ta";

// Meaningful native Tamil (not literal translation). Untranslated keys fall back to English.
const ta: Record<string, string> = {
  "Dashboard": "முகப்பு", "Executive Dashboard": "முகப்பு", "Members": "உறுப்பினர்கள்",
  "Member": "உறுப்பினர்", "Membership Plans": "உறுப்பினர் திட்டங்கள்", "Check-in": "வருகை பதிவு",
  "Trainers": "பயிற்சியாளர்கள்", "Schedule": "அட்டவணை", "Branches": "கிளைகள்",
  "Devices": "சாதனங்கள்", "Enrol Member": "உறுப்பினர் சேர்க்கை", "Access Log": "நுழைவு பதிவு",
  "Block Rules": "தடை விதிகள்", "Analytics": "பகுப்பாய்வு", "Reports": "அறிக்கைகள்",
  "Activity": "செயல்பாடுகள்", "Activity Log": "செயல்பாட்டு பதிவு", "Notifications": "அறிவிப்புகள்",
  "Settings": "அமைப்புகள்", "Inventory": "சரக்கு", "Maintenance": "பராமரிப்பு",
  "Fixed Assets": "நிலையான சொத்துகள்", "Suppliers": "வழங்குநர்கள்", "Supplier Bills": "வழங்குநர் பில்கள்",
  "Invoices": "பில்கள்", "Payments": "கட்டணங்கள்", "Coupons": "சலுகை குறியீடுகள்",
  "Referrals": "பரிந்துரைகள்", "Billing": "கட்டண மேலாண்மை", "Tax Settings": "வரி அமைப்புகள்",
  "VAT Returns": "VAT அறிக்கை", "Corporate Tax": "நிறுவன வரி", "Member Transfers": "உறுப்பினர் மாற்றம்",
  "Trainer Management": "பயிற்சியாளர் மேலாண்மை", "Retention & GDPR": "தரவு பாதுகாப்பு",
  "My Gym": "என் ஜிம்", "My Schedule": "என் அட்டவணை", "My Progress": "என் முன்னேற்றம்",
  "My Profile": "என் விவரம்", "My Portal": "என் பக்கம்", "My Fitro": "என் Fitro",
  "Leads": "விசாரணைகள்", "Renewals & Dues": "புதுப்பிப்பு & நிலுவை",
  "Diet & Workout": "உணவு & பயிற்சி திட்டம்", "Overview": "மேலோட்டம்",
  "Membership": "உறுப்பினர்", "Staff": "பணியாளர்கள்", "Finance": "நிதி", "Growth": "வளர்ச்சி",
  "Operations": "செயல்பாடுகள்", "Access Control": "நுழைவு கட்டுப்பாடு",
  "Procurement": "கொள்முதல்", "Tax & Compliance": "வரி & இணக்கம்", "System": "அமைப்பு",
  "Gym Management": "ஜிம் மேலாண்மை", "My Workspace": "என் பணியிடம்",
  "Platform": "தளம்", "Tenants": "ஜிம்கள்", "Plans": "திட்டங்கள்", "Monitoring": "கண்காணிப்பு",
  "Tenant Billing": "ஜிம் கட்டணம்", "Stripe Settings": "Stripe அமைப்புகள்",
  "Sign in": "உள்நுழைய", "Sign out": "வெளியேறு", "Username": "பயனர் பெயர்",
  "Password": "கடவுச்சொல்", "Forgot password?": "கடவுச்சொல் மறந்துவிட்டீர்களா?",
  "Start free trial": "இலவச சோதனையை தொடங்கு", "Add": "சேர்", "Save": "சேமி",
  "Cancel": "ரத்து செய்", "Search": "தேடு", "Name": "பெயர்", "Mobile": "கைபேசி எண்",
  "Email": "மின்னஞ்சல்", "Status": "நிலை", "Amount": "தொகை", "Balance due": "நிலுவைத் தொகை",
  "Pay now": "இப்போது செலுத்து", "Renew": "புதுப்பி", "Days left": "மீதமுள்ள நாட்கள்",
  "Expired": "காலாவதியானது", "Expiring soon": "விரைவில் காலாவதி", "Attendance": "வருகை",
  "Payment history": "கட்டண வரலாறு", "Book class": "வகுப்பு முன்பதிவு",
  "Freeze membership": "உறுப்பினரை இடைநிறுத்து", "Follow-up due": "பின்தொடர வேண்டியவை",
  "Add lead": "விசாரணை சேர்", "Convert to member": "உறுப்பினராக மாற்று",
  "Trial class": "சோதனை வகுப்பு", "Collect payment": "கட்டணம் வசூலி",
  "Welcome back": "மீண்டும் வருக", "Gym Owner": "ஜிம் உரிமையாளர்",
  "Manager": "மேலாளர்", "Trainer": "பயிற்சியாளர்", "Sales Executive": "விற்பனை நிர்வாகி",
  "Platform Admin": "தள நிர்வாகி", "Enterprise Suite": "நிறுவன தொகுப்பு",
  "Platform Console": "தள கட்டுப்பாட்டு மையம்",
};

type Ctx = { lang: Lang; setLang: (l: Lang) => void; t: (key: string) => string };
const I18nContext = createContext<Ctx>({ lang: "en", setLang: () => {}, t: (k) => k });

export function I18nProvider({ children }: { children: React.ReactNode }) {
  const [lang, setLangState] = useState<Lang>(() =>
    (typeof window !== "undefined" && window.localStorage.getItem("fitro360.lang") === "ta") ? "ta" : "en");
  const setLang = (l: Lang) => {
    setLangState(l);
    try { window.localStorage.setItem("fitro360.lang", l); } catch {}
  };
  useEffect(() => { document.documentElement.lang = lang === "ta" ? "ta" : "en"; }, [lang]);
  const t = (key: string) => (lang === "ta" ? (ta[key] ?? key) : key);
  return <I18nContext.Provider value={{ lang, setLang, t }}>{children}</I18nContext.Provider>;
}

export function useI18n() { return useContext(I18nContext); }

export function LanguageToggle({ className = "" }: { className?: string }) {
  const { lang, setLang } = useI18n();
  return (
    <Button type="button" variant="outline" size="sm" className={className}
      onClick={() => setLang(lang === "en" ? "ta" : "en")}
      aria-label="Switch language / மொழியை மாற்று" data-testid="button-language-toggle">
      <Languages className="h-4 w-4 mr-1.5" />
      {lang === "en" ? "தமிழ்" : "English"}
    </Button>
  );
}

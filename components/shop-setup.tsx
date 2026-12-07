"use client";

import { useEffect, useRef, useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { ArrowLeft, ArrowRight, Check, CheckCircle2, Eye, ImagePlus, Loader2, Pencil, Store } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { useLanguage } from "@/components/language";
import { saveShopProfile } from "@/actions/shop-profile-actions";
import { validateShopProfile, type ShopProfile } from "@/lib/shop-profile";

const DRAFT_KEY = "kirana-shop-setup-draft-v1";

export function ShopSetup({ initial, firstRun = false, onComplete }: { initial: ShopProfile; firstRun?: boolean; onComplete?: () => void }) {
  const { lang, setLang, t } = useLanguage();
  const router = useRouter();
  const [profile, setProfile] = useState(initial);
  const [step, setStep] = useState(0);
  const [saving, setSaving] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [error, setError] = useState("");
  const [done, setDone] = useState(false);
  const [saved, setSaved] = useState(false);
  const [draftReady, setDraftReady] = useState(false);
  const [draftRestored, setDraftRestored] = useState(false);
  const heading = useRef<HTMLHeadingElement>(null);
  const upload = useRef<HTMLInputElement>(null);
  const steps = [t("Your shop", "तपाईंको पसल"), t("Receipt details", "बिलको विवरण"), t("Ready to go", "सुरु गर्न तयार")];

  useEffect(() => {
    if (firstRun) {
      try {
        const raw = localStorage.getItem(DRAFT_KEY);
        if (raw) {
          const saved = JSON.parse(raw);
          // Accept drafts from the original setup as well as step-aware drafts.
          const draft = saved?.profile ?? saved;
          if (draft && typeof draft.name === "string" && !validateShopProfile({ ...draft, name: draft.name || "Draft" })) {
            setProfile(draft);
            if (draft.name.trim() && Number.isInteger(saved.step) && saved.step >= 0 && saved.step <= 2) setStep(saved.step);
            setDraftRestored(Boolean(draft.name || draft.logo || draft.address || draft.phone || draft.pan));
          }
        }
      } catch { /* Drafts are optional when storage is unavailable. */ }
    }
    setDraftReady(true);
  }, [firstRun]);

  useEffect(() => {
    if (firstRun && draftReady && !done) {
      try { localStorage.setItem(DRAFT_KEY, JSON.stringify({ profile, step })); } catch { /* Keep editing without a draft. */ }
    }
  }, [profile, step, firstRun, draftReady, done]);

  useEffect(() => { heading.current?.focus(); }, [step, done]);

  function update<K extends keyof ShopProfile>(key: K, value: ShopProfile[K]) {
    setProfile((current) => ({ ...current, [key]: value }));
    setSaved(false);
    setError("");
  }

  function goToStep(nextStep: number) {
    setError("");
    setStep(nextStep);
  }

  async function chooseLogo(file?: File) {
    if (!file || uploading) return;
    // Clear immediately so choosing the same file again also retries failed uploads.
    if (upload.current) upload.current.value = "";
    setError("");
    if (!["image/png", "image/jpeg", "image/webp"].includes(file.type) || file.size > 5 * 1024 * 1024) {
      setError(t("Choose a PNG, JPG, or WebP image under 5 MB.", "५ MB भन्दा सानो PNG, JPG वा WebP छान्नुहोस्।"));
      return;
    }
    setUploading(true);
    const url = URL.createObjectURL(file);
    try {
      const image = new Image();
      image.src = url;
      await image.decode();
      const scale = Math.min(1, 480 / Math.max(image.width, image.height));
      const canvas = document.createElement("canvas");
      canvas.width = Math.max(1, Math.round(image.width * scale));
      canvas.height = Math.max(1, Math.round(image.height * scale));
      const ctx = canvas.getContext("2d");
      if (!ctx) throw new Error("Canvas unavailable");
      ctx.drawImage(image, 0, 0, canvas.width, canvas.height);
      const logo = canvas.toDataURL("image/webp", 0.85);
      const issue = validateShopProfile({ ...profile, name: profile.name || "Draft", logo });
      if (issue) throw new Error(issue);
      update("logo", logo);
    } catch {
      setError(t("This image could not be opened. Try a smaller PNG or JPG.", "यो फोटो खोल्न सकिएन। सानो PNG वा JPG प्रयास गर्नुहोस्।"));
    } finally {
      URL.revokeObjectURL(url);
      setUploading(false);
      if (upload.current) upload.current.value = "";
    }
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (saving || uploading) return;
    if (!profile.name.trim()) {
      setError(t("Enter your company or shop name to continue.", "अगाडि बढ्न कम्पनी वा पसलको नाम राख्नुहोस्।"));
      setStep(0);
      return;
    }
    if (firstRun && step < 2) { goToStep(step + 1); return; }
    const issue = validateShopProfile(profile);
    if (issue) { setError(issue); return; }
    setSaving(true);
    setError("");
    try {
      const result = await saveShopProfile(profile);
      if (!result.ok) { setError(result.error); return; }
      try { localStorage.removeItem(DRAFT_KEY); } catch { /* Optional storage. */ }
      if (firstRun) setDone(true);
      else { setSaved(true); router.refresh(); }
    } catch {
      setError(t("Could not save. Your details are still here; please try again.", "सुरक्षित गर्न सकिएन। विवरण यहीँ छ; फेरि प्रयास गर्नुहोस्।"));
    } finally { setSaving(false); }
  }

  if (done) return (
    <section className="mx-auto flex min-h-[65dvh] max-w-xl flex-col items-center justify-center gap-5 px-5 py-12 text-center">
      <span className="grid size-20 place-items-center rounded-full bg-brand-soft text-brand-ink"><CheckCircle2 size={40} /></span>
      <h1 ref={heading} tabIndex={-1} className="text-3xl font-bold outline-none">{firstRun ? t("Your shop is ready!", "तपाईंको पसल तयार छ!") : t("Shop details saved", "पसलको विवरण सुरक्षित भयो")}</h1>
      <p className="text-ink-muted">{profile.name} · {t("You can change these details anytime in Shop settings.", "यी विवरण पसलको सेटिङमा पछि पनि बदल्न सकिन्छ।")}</p>
      <div className="flex flex-wrap justify-center gap-3">
        <Button size="lg" onClick={() => { onComplete?.(); router.push("/inventory/overview"); router.refresh(); }}>{t("Open stock overview", "स्टक अवस्था खोल्नुहोस्")} <ArrowRight /></Button>
        <Button variant="outline" size="lg" onClick={() => { onComplete?.(); router.push("/"); router.refresh(); }}>{t("Open counter", "काउन्टर खोल्नुहोस्")}</Button>
        <Button variant="outline" size="lg" onClick={() => { onComplete?.(); router.push("/inventory"); router.refresh(); }}>{t("Add my products", "सामान थप्नुहोस्")}</Button>
      </div>
    </section>
  );

  return (
    <section className={firstRun ? "min-h-dvh bg-canvas px-4 py-6 sm:px-8 sm:py-10" : "py-2"} aria-label={t("Shop setup", "पसल सेटअप")}>
      <div className="mx-auto max-w-5xl">
        {firstRun && <div className="mb-5 flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-3"><span className="grid size-11 place-items-center rounded-2xl bg-brand-soft text-brand-ink"><Store size={21} /></span><div><p className="font-bold">Kirana</p></div></div>
          <div className="flex gap-1 rounded-full border border-border bg-surface p-1" aria-label={t("Language", "भाषा")}>
            {(["en", "ne"] as const).map((value) => <Button key={value} type="button" size="sm" variant={lang === value ? "default" : "ghost"} aria-pressed={lang === value} disabled={saving} onClick={() => setLang(value)}>{value === "en" ? "English" : "नेपाली"}</Button>)}
          </div>
        </div>}
        {firstRun && <ol aria-label={t("Setup progress", "सेटअप प्रगति")} className="mb-5 grid grid-cols-3 gap-2 sm:gap-5">
          {steps.map((label, index) => <li key={index} aria-current={step === index ? "step" : undefined} className={`min-w-0 border-b-2 pb-3 text-xs sm:text-sm ${step >= index ? "border-brand font-semibold text-ink" : "border-border text-ink-muted"}`}>
            <button type="button" disabled={index >= step || saving || uploading} onClick={() => goToStep(index)} aria-label={index < step ? t(`Edit step ${index + 1}: ${label}`, `चरण ${index + 1} बदल्नुहोस्: ${label}`) : undefined} className="flex min-h-11 w-full items-center gap-2 rounded-lg text-left outline-none enabled:cursor-pointer enabled:hover:bg-brand-soft focus-visible:ring-2 focus-visible:ring-ring">
              <span className={`grid size-6 shrink-0 place-items-center rounded-full ${step >= index ? "bg-brand text-brand-foreground" : "bg-surface-muted"}`}>{step > index ? <Check size={14} /> : index + 1}</span><span className="min-w-0 break-words">{label}</span>
            </button>
          </li>)}
        </ol>}
        <div className="grid items-start gap-5 lg:grid-cols-[1.2fr_0.8fr] lg:gap-6">
          <form onSubmit={submit} aria-busy={saving || uploading} className="surface-card min-w-0 space-y-5 p-4 sm:p-6">
            {draftRestored && <p role="status" className="rounded-xl border border-border bg-brand-soft p-3 text-sm text-brand-ink">{t("Welcome back. Your unfinished setup has been restored.", "फेरि स्वागत छ। अधुरो सेटअप पुनः ल्याइएको छ।")}</p>}
            <div><h1 ref={heading} tabIndex={-1} className="text-2xl font-semibold tracking-tight outline-none">{[t("Shop details", "तपाईंको पसलको परिचय।"), t("Receipt details", "हरेक बिलमा आफ्नो परिचय।"), t("Review setup", "सबै ठीक छ। सुरु गरौँ?")][step]}</h1><p className="mt-3 text-sm leading-relaxed text-ink-muted">{[t("Start with your company name. Everything else is optional, and you can edit it later.", "कम्पनीको नाम राख्नुहोस्। अरू विवरण ऐच्छिक हुन् र पछि बदल्न सकिन्छ।"), t("Add the details customers should see on their receipt.", "ग्राहकको बिलमा देखिने विवरण राख्नुहोस्।"), t("Check your preview, then open your counter. Your details are saved on the shop computer.", "पूर्वावलोकन जाँचेर काउन्टर खोल्नुहोस्। विवरण यस पसलको कम्प्युटरमा सुरक्षित हुन्छ।")][step]}</p></div>
            {(!firstRun || step === 0) && <>
              <label className="block space-y-2 text-sm font-semibold" htmlFor="shop-name">{t("Company / shop name", "कम्पनी / पसलको नाम")} <span aria-hidden="true">*</span><Input id="shop-name" name="organization" autoComplete="organization" required maxLength={100} value={profile.name} onChange={(e) => update("name", e.target.value)} onBlur={() => update("name", profile.name.trim())} placeholder={t("e.g. Himalayan Mart", "जस्तै: हिमालयन मार्ट")} /></label>
              <div className="border-t border-border pt-4"><p className="text-sm font-semibold">{t("Shop logo", "पसलको लोगो")} <span className="font-normal text-ink-muted">{t("(optional)", "(ऐच्छिक)")}</span></p><p className="mb-4 mt-1 text-xs text-ink-muted">{t("PNG, JPG or WebP · up to 5 MB. We’ll resize it for you.", "PNG, JPG वा WebP · ५ MB सम्म। आकार स्वतः मिल्छ।")}</p><input ref={upload} id="shop-logo" type="file" accept="image/png,image/jpeg,image/webp" className="sr-only" tabIndex={-1} onChange={(e) => void chooseLogo(e.target.files?.[0])} /><div className="flex flex-wrap items-center gap-3">{profile.logo && <img src={profile.logo} alt={t("Selected shop logo", "छानिएको लोगो")} className="size-10 rounded-md border border-border object-contain" />}<Button type="button" variant="outline" disabled={uploading} onClick={() => upload.current?.click()}>{uploading ? <Loader2 className="animate-spin" /> : <ImagePlus />} {profile.logo ? t("Change logo", "लोगो बदल्नुहोस्") : t("Choose logo", "लोगो छान्नुहोस्")}</Button>{profile.logo && <Button type="button" variant="ghost" disabled={uploading} onClick={() => update("logo", "")}>{t("Remove", "हटाउनुहोस्")}</Button>}</div></div>
            </>}
            {(!firstRun || step === 1) && <>
              <label htmlFor="shop-address" className="block space-y-2 text-sm font-semibold">{t("Shop address (optional)", "पसलको ठेगाना (ऐच्छिक)")}<Input id="shop-address" autoComplete="street-address" maxLength={200} value={profile.address} onChange={(e) => update("address", e.target.value)} placeholder={t("Street, city", "टोल, सहर")} /></label>
              <div className="grid gap-5 sm:grid-cols-2"><label htmlFor="shop-phone" className="block space-y-2 text-sm font-semibold">{t("Phone (optional)", "फोन (ऐच्छिक)")}<Input id="shop-phone" type="tel" autoComplete="tel" maxLength={40} value={profile.phone} onChange={(e) => update("phone", e.target.value)} /></label><label htmlFor="shop-pan" className="block space-y-2 text-sm font-semibold">{t("PAN number (optional)", "PAN नम्बर (ऐच्छिक)")}<Input id="shop-pan" inputMode="numeric" maxLength={9} value={profile.pan} onChange={(e) => update("pan", e.target.value)} /></label></div>
              <fieldset><legend className="mb-2 text-sm font-semibold">{t("Receipt paper size", "बिलको कागजको आकार")}</legend><div className="flex flex-wrap gap-3">{[58, 76, 80].map((width) => <label key={width} className={`flex cursor-pointer items-center gap-2 rounded-xl border px-4 py-3 text-sm ${profile.receiptWidth === width ? "border-brand bg-brand-soft" : "border-border"}`}><input type="radio" name="receipt-width" value={width} checked={profile.receiptWidth === width} onChange={() => update("receiptWidth", width)} />{width} mm</label>)}</div><p className="mt-2 text-xs text-ink-muted">{t("Not sure? Keep 76 mm. You can change it before printing.", "थाहा छैन? ७६ mm राख्नुहोस्। छाप्नुअघि बदल्न सकिन्छ।")}</p></fieldset>
            </>}
            {firstRun && step === 2 && <div className="space-y-4">
              <div className="rounded-2xl border border-border bg-surface p-5">
                <div className="mb-4 flex items-center justify-between gap-3"><h2 className="text-sm font-semibold">{t("Shop identity", "पसलको परिचय")}</h2><Button type="button" variant="ghost" size="sm" disabled={saving} onClick={() => goToStep(0)} aria-label={t("Edit shop identity", "पसलको परिचय बदल्नुहोस्")}><Pencil size={14} />{t("Edit", "बदल्नुहोस्")}</Button></div>
                <div className="flex items-center gap-4">
                  {profile.logo ? <img src={profile.logo} alt="" className="size-14 shrink-0 rounded-xl border border-border bg-surface-elevated object-contain p-1" /> : <span className="grid size-14 shrink-0 place-items-center rounded-xl bg-brand-soft text-brand-ink"><Store /></span>}
                  <div className="min-w-0"><p className="break-words font-semibold">{profile.name}</p><p className="mt-1 text-xs text-ink-muted">{profile.logo ? t("Logo added", "लोगो थपियो") : t("No logo · you can add one later", "लोगो छैन · पछि थप्न सकिन्छ")}</p></div>
                </div>
              </div>
              <div className="rounded-2xl border border-border bg-surface p-5">
                <div className="mb-4 flex items-center justify-between gap-3"><h2 className="text-sm font-semibold">{t("Receipt details", "बिलको विवरण")}</h2><Button type="button" variant="ghost" size="sm" disabled={saving} onClick={() => goToStep(1)} aria-label={t("Edit receipt details", "बिलको विवरण बदल्नुहोस्")}><Pencil size={14} />{t("Edit", "बदल्नुहोस्")}</Button></div>
                <dl className="space-y-3 text-sm">
                  {[
                    [t("Address", "ठेगाना"), profile.address],
                    [t("Phone", "फोन"), profile.phone],
                    [t("PAN", "PAN"), profile.pan],
                    [t("Paper size", "कागजको आकार"), `${profile.receiptWidth} mm`],
                  ].map(([label, value]) => <div key={label} className="grid grid-cols-[minmax(0,1fr)_minmax(0,1.5fr)] gap-3"><dt className="text-ink-muted">{label}</dt><dd className="break-words text-right">{value.trim() || <span className="text-ink-muted">{t("Not added", "राखिएको छैन")}</span>}</dd></div>)}
                </dl>
              </div>
              <p className="flex items-start gap-2 text-sm text-ink-muted"><CheckCircle2 className="mt-0.5 size-4 shrink-0 text-brand-ink" />{t("You can update these details anytime in Settings → Shop details.", "यी विवरण सेटिङ → पसलको विवरणमा जुनसुकै बेला बदल्न सकिन्छ।")}</p>
            </div>}
            <div className="lg:hidden">
              <Dialog>
                <DialogTrigger render={<Button type="button" variant="outline" className="w-full" />}><Eye />{t("Preview my receipt", "मेरो बिल हेर्नुहोस्")}</DialogTrigger>
                <DialogContent className="sm:max-w-md">
                  <DialogHeader><DialogTitle>{t("Receipt preview", "बिलको पूर्वावलोकन")}</DialogTitle><DialogDescription>{t("This is a sample of your bill. Close it to keep editing.", "यो तपाईंको बिलको नमुना हो। विवरण बदल्न यसलाई बन्द गर्नुहोस्।")}</DialogDescription></DialogHeader>
                  <ShopReceiptPreview profile={profile} />
                </DialogContent>
              </Dialog>
            </div>
            {saved && <p role="status" className="text-sm font-medium text-brand-ink">{t("Shop details saved", "पसलको विवरण सुरक्षित भयो")}</p>}
            {error && <p role="alert" className="rounded-xl bg-status-danger-bg p-3 text-sm text-status-danger-text">{error}</p>}
            <div className="flex flex-wrap items-center justify-between gap-3 border-t border-border pt-5">{firstRun && step > 0 && <Button type="button" variant="ghost" disabled={saving || uploading} onClick={() => goToStep(step - 1)}><ArrowLeft />{t("Back", "पछाडि")}</Button>}<Button type="submit" size="lg" className="ml-auto" disabled={saving || uploading || !profile.name.trim()}>{saving ? <Loader2 className="animate-spin" /> : null}{firstRun && step < 2 ? t("Continue", "अगाडि") : saving ? t("Saving…", "सुरक्षित हुँदै…") : firstRun ? t("Finish setup", "सेटअप पूरा गर्नुहोस्") : t("Save shop details", "विवरण सुरक्षित गर्नुहोस्")}{!saving && <ArrowRight />}</Button></div>
          </form>
          <aside className="hidden rounded-2xl border border-border bg-surface-muted p-6 lg:sticky lg:top-6 lg:block" aria-label={t("Live receipt preview", "बिलको पूर्वावलोकन")}>
            <p className="mb-4 text-sm font-medium text-ink-muted">{t("Receipt preview", "तपाईंको बिल · पूर्वावलोकन")}</p>
            <ShopReceiptPreview profile={profile} />
          </aside>
        </div>
        {!firstRun && <Link href="/settings" className="mt-6 inline-block text-sm text-ink-muted underline">{t("Back to settings", "सेटिङमा फर्कनुहोस्")}</Link>}
      </div>
    </section>
  );
}

function ShopReceiptPreview({ profile }: { profile: ShopProfile }) {
  const { t } = useLanguage();
  return <div className="min-w-0">
            <div className="mx-auto max-w-xs rounded-xl bg-paper p-6 text-center text-paper-ink shadow-sm" style={{ maxWidth: `${profile.receiptWidth * 3.5}px` }}>
              {profile.logo ? <img src={profile.logo} alt={t("Shop logo preview", "पसलको लोगो")} className="mx-auto mb-3 h-16 max-w-32 object-contain" /> : <Store className="mx-auto mb-3 size-10 text-paper-ink/40" />}
              <p className="break-words text-lg font-bold">{profile.name || t("Your shop name", "तपाईंको पसलको नाम")}</p>
              {profile.address && <p className="mt-1 break-words text-xs">{profile.address}</p>}{profile.phone && <p className="mt-1 break-words text-xs">{profile.phone}</p>}{profile.pan && <p className="mt-1 break-words text-xs">PAN: {profile.pan}</p>}
              <p className="my-4 border-y border-dashed border-paper-ink/20 py-2 text-xs">{t("SAMPLE RECEIPT", "नमुना बिल")} #001</p><div className="space-y-3 text-xs"><div className="flex justify-between"><span>{t("Sample item", "नमुना सामान")} × 1</span><span>Rs. 100.00</span></div><div className="flex justify-between border-t border-dashed border-paper-ink/20 pt-3 font-bold"><span>{t("TOTAL", "जम्मा")}</span><span>Rs. 100.00</span></div></div><p className="mt-6 text-xs">{t("Thank you. Visit again!", "धन्यवाद! पुनः पाल्नुहोला।")}</p>
            </div><p className="mt-5 text-center text-xs text-ink-muted">{t("Preview only · no sale is created", "पूर्वावलोकन मात्र · बिक्री भएको छैन")}</p>
  </div>;
}

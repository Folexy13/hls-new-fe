import { useCallback, useEffect, useState } from "react";
import {
  AlertTriangle,
  BadgeCheck,
  CheckCircle2,
  ClipboardCheck,
  ExternalLink,
  FilePlus2,
  Send,
  ShieldAlert,
  Sparkles,
  Trash2,
} from "lucide-react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { Textarea } from "@/components/ui/textarea";
import { useToast } from "@/components/ui/use-toast";
import { getApiErrorMessage } from "@/utils/apiError";
import {
  AiApprovalEligibility,
  AiDraftPack,
  AiOutsideGallerySuggestion,
  AiProviderCatalog,
  AiProviderChoice,
  OutsideGalleryRequestItem,
  ResearcherAiSession,
  researcherService,
} from "@/services/researcherService";

const formatNaira = (kobo: number | null | undefined) => {
  if (kobo === null || kobo === undefined) return "Not set";
  return new Intl.NumberFormat("en-NG", { style: "currency", currency: "NGN", maximumFractionDigits: 0 }).format(kobo / 100);
};

const randomKey = () => (typeof crypto !== "undefined" && crypto.randomUUID ? crypto.randomUUID() : `${Date.now()}-${Math.random()}`);

const statusBadgeStyle = (status: string) => {
  switch (status) {
    case "dispatched": return "bg-emerald-100 text-emerald-900 border-emerald-200";
    case "approved": return "bg-blue-100 text-blue-900 border-blue-200";
    case "awaiting_review": return "bg-amber-100 text-amber-900 border-amber-200";
    case "needs_information": return "bg-orange-100 text-orange-900 border-orange-200";
    default: return "bg-slate-100 text-slate-800 border-slate-200";
  }
};

interface Props {
  verifiedCode: string;
  onPacksDispatched?: () => void;
}

export function ResearcherAiWorkspace({ verifiedCode, onPacksDispatched }: Props) {
  const { toast } = useToast();
  const [eligibility, setEligibility] = useState<AiApprovalEligibility | null>(null);
  const [providerCatalog, setProviderCatalog] = useState<AiProviderCatalog | null>(null);
  const [selectedProvider, setSelectedProvider] = useState<AiProviderChoice>("auto");
  const [sessions, setSessions] = useState<ResearcherAiSession[]>([]);
  const [activeSession, setActiveSession] = useState<ResearcherAiSession | null>(null);
  const [editablePacks, setEditablePacks] = useState<AiDraftPack[]>([]);
  const [outsideRequests, setOutsideRequests] = useState<OutsideGalleryRequestItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [busyAction, setBusyAction] = useState<string | null>(null);
  const [approvalNotes, setApprovalNotes] = useState("");
  const [hasUnsavedEdits, setHasUnsavedEdits] = useState(false);

  // Pharmacist credential submission form
  const [credForm, setCredForm] = useState({ licenseNumber: "", issuingBody: "PCN", expiresAt: "" });
  const [showCredForm, setShowCredForm] = useState(false);

  // Inline supplement label profile verification form
  const [profileTarget, setProfileTarget] = useState<{ supplementId: number; name: string } | null>(null);
  const [profileForm, setProfileForm] = useState({
    servingSize: "1 capsule",
    packSize: "60",
    dosageForm: "Capsule",
    ingredientName: "",
    ingredientAmount: "",
    ingredientUnit: "mg",
    allergens: "",
    labelSource: "Manufacturer label",
    verifyNow: false,
  });

  const loadWorkspace = useCallback(async () => {
    if (!verifiedCode) return;
    setLoading(true);
    try {
      const [elig, providers, sessionList, outsideList] = await Promise.all([
        researcherService.getAiEligibility(),
        researcherService.getAiProviders().catch(() => null),
        researcherService.listAiSessions(verifiedCode),
        researcherService.listOutsideGalleryRequests(verifiedCode),
      ]);
      setEligibility(elig);
      setProviderCatalog(providers);
      setSessions(sessionList);
      setOutsideRequests(outsideList);
      const latest = sessionList[0] || null;
      setActiveSession(latest);
      setEditablePacks(latest?.draftPacks || []);
      setHasUnsavedEdits(false);
    } catch (err) {
      toast({
        title: "Could not load AI workspace",
        description: getApiErrorMessage(err, "Check researcher permissions and try again."),
        variant: "destructive",
      });
    } finally {
      setLoading(false);
    }
  }, [toast, verifiedCode]);

  useEffect(() => {
    void loadWorkspace();
  }, [loadWorkspace]);

  const applySessionUpdate = (updated: ResearcherAiSession) => {
    setActiveSession(updated);
    setEditablePacks(updated.draftPacks);
    setHasUnsavedEdits(false);
    setSessions((prev) => [updated, ...prev.filter((s) => s.id !== updated.id)]);
  };

  const handleGenerateDraft = async () => {
    setBusyAction("generate");
    try {
      const created = await researcherService.generateAiDraft(verifiedCode, randomKey(), selectedProvider);
      applySessionUpdate(created);
      toast({
        title: "Clinical draft generated",
        description: `Draft v${created.version} created via ${created.provider} (${created.modelName}). Review safety checks before approval.`,
      });
    } catch (err) {
      toast({
        title: "Draft generation failed",
        description: getApiErrorMessage(err, "Could not generate AI draft."),
        variant: "destructive",
      });
    } finally {
      setBusyAction(null);
    }
  };

  const updateItemField = (
    packId: AiDraftPack["packId"],
    supplementId: number,
    patch: Partial<AiDraftPack["items"][number]>,
  ) => {
    setEditablePacks((prev) =>
      prev.map((pack) => {
        if (pack.packId !== packId) return pack;
        const nextItems = pack.items.map((item) => {
          if (item.supplementId !== supplementId) return item;
          const next = { ...item, ...patch };
          next.lineTotalKobo = next.unitPriceKobo * Math.max(1, next.quantity);
          return next;
        });
        const computedTotalKobo = nextItems.reduce((sum, item) => sum + item.lineTotalKobo, 0);
        return {
          ...pack,
          items: nextItems,
          computedTotalKobo,
          withinBudget: pack.budgetMaxKobo ? computedTotalKobo <= pack.budgetMaxKobo : true,
        };
      }),
    );
    setHasUnsavedEdits(true);
  };

  const removeItem = (packId: AiDraftPack["packId"], supplementId: number) => {
    setEditablePacks((prev) =>
      prev.map((pack) => {
        if (pack.packId !== packId) return pack;
        const nextItems = pack.items.filter((item) => item.supplementId !== supplementId);
        const computedTotalKobo = nextItems.reduce((sum, item) => sum + item.lineTotalKobo, 0);
        return {
          ...pack,
          items: nextItems,
          computedTotalKobo,
          withinBudget: pack.budgetMaxKobo ? computedTotalKobo <= pack.budgetMaxKobo : true,
        };
      }),
    );
    setHasUnsavedEdits(true);
  };

  const updateBudgetOverride = (packId: AiDraftPack["packId"], reason: string) => {
    setEditablePacks((prev) =>
      prev.map((pack) => (pack.packId === packId ? { ...pack, budgetOverrideReason: reason } : pack)),
    );
    setHasUnsavedEdits(true);
  };

  const handleSaveEdits = async () => {
    if (!activeSession) return;
    setBusyAction("save");
    try {
      const updated = await researcherService.updateAiDraft(activeSession.id, editablePacks);
      applySessionUpdate(updated);
      toast({
        title: "Draft saved & re-checked",
        description:
          updated.status === "awaiting_review" && activeSession.status === "approved"
            ? "Material changes invalidated prior clinical approval. Re-approve before dispatch."
            : `Saved draft version ${updated.version} and re-evaluated clinical safety.`,
      });
    } catch (err) {
      toast({ title: "Save failed", description: getApiErrorMessage(err, "Could not save edits."), variant: "destructive" });
    } finally {
      setBusyAction(null);
    }
  };

  const handleSubmitForReview = async () => {
    if (!activeSession) return;
    setBusyAction("review");
    try {
      const updated = await researcherService.submitAiDraftForReview(activeSession.id);
      applySessionUpdate(updated);
      toast({ title: "Submitted for clinical review", description: "Ready for verified researcher-pharmacist approval." });
    } catch (err) {
      toast({ title: "Submission failed", description: getApiErrorMessage(err, "Could not submit for review."), variant: "destructive" });
    } finally {
      setBusyAction(null);
    }
  };

  const handleApprove = async () => {
    if (!activeSession) return;
    setBusyAction("approve");
    try {
      const updated = await researcherService.approveAiDraft(activeSession.id, approvalNotes);
      applySessionUpdate(updated);
      setApprovalNotes("");
      toast({
        title: "Clinically approved",
        description: "Snapshot locked. Use Dispatch Approved Packs when ready to notify the Benfek.",
      });
    } catch (err) {
      toast({ title: "Approval blocked", description: getApiErrorMessage(err, "Could not approve draft."), variant: "destructive" });
    } finally {
      setBusyAction(null);
    }
  };

  const handleDispatch = async () => {
    if (!activeSession) return;
    setBusyAction("dispatch");
    try {
      const updated = await researcherService.dispatchApprovedAiDraft(activeSession.id);
      applySessionUpdate(updated);
      toast({
        title: "Approved packs dispatched",
        description: "Packs saved with structured dosing schedules and Benfek notifications queued.",
      });
      onPacksDispatched?.();
    } catch (err) {
      toast({ title: "Dispatch blocked", description: getApiErrorMessage(err, "Could not dispatch packs."), variant: "destructive" });
      await loadWorkspace();
    } finally {
      setBusyAction(null);
    }
  };

  const handleSubmitCredential = async (event: React.FormEvent) => {
    event.preventDefault();
    setBusyAction("credential");
    try {
      await researcherService.submitPharmacistCredential({
        licenseNumber: credForm.licenseNumber.trim(),
        issuingBody: credForm.issuingBody.trim() || "PCN",
        expiresAt: credForm.expiresAt ? new Date(credForm.expiresAt).toISOString() : null,
      });
      toast({ title: "Credential submitted", description: "An administrator must verify your PCN license before you can clinically approve drafts." });
      setShowCredForm(false);
      await loadWorkspace();
    } catch (err) {
      toast({ title: "Could not submit credential", description: getApiErrorMessage(err, "Check license details."), variant: "destructive" });
    } finally {
      setBusyAction(null);
    }
  };

  const handleRequestOutsideProduct = async (suggestion: AiOutsideGallerySuggestion) => {
    if (!activeSession) return;
    setBusyAction(`outside-${suggestion.productName}`);
    try {
      const created = await researcherService.createOutsideGalleryRequest({
        sessionId: activeSession.id,
        quizCode: verifiedCode,
        productName: suggestion.productName,
        activeIngredient: suggestion.activeIngredient,
        suggestedDose: suggestion.suggestedDose,
        rationale: suggestion.rationale,
        estimatedPriceNaira: suggestion.estimatedPriceNaira,
      });
      setOutsideRequests((prev) => [created, ...prev]);
      toast({ title: "Verification request logged", description: `${suggestion.productName} queued for gallery verification.` });
    } catch (err) {
      toast({ title: "Request failed", description: getApiErrorMessage(err, "Could not create request."), variant: "destructive" });
    } finally {
      setBusyAction(null);
    }
  };

  const handleSaveClinicalProfile = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!profileTarget) return;
    setBusyAction("profile");
    try {
      const ingredients = profileForm.ingredientName.trim() && Number(profileForm.ingredientAmount) > 0
        ? [{ name: profileForm.ingredientName.trim(), amount: Number(profileForm.ingredientAmount), unit: profileForm.ingredientUnit.trim() || "mg" }]
        : undefined;
      const allergens = profileForm.allergens.split(",").map((s) => s.trim()).filter(Boolean);
      await researcherService.upsertClinicalProfile(profileTarget.supplementId, {
        servingSize: profileForm.servingSize.trim() || null,
        packSize: Number.parseInt(profileForm.packSize, 10) || null,
        dosageForm: profileForm.dosageForm.trim() || null,
        activeIngredients: ingredients,
        allergens,
        labelSource: profileForm.labelSource.trim() || null,
        verifiedStatus: profileForm.verifyNow && eligibility?.canClinicallyApprove ? "verified" : "unverified",
      });
      toast({ title: "Clinical label profile saved", description: `Updated structured label data for ${profileTarget.name}.` });
      setProfileTarget(null);
      if (activeSession) {
        const refreshed = await researcherService.updateAiDraft(activeSession.id, editablePacks);
        applySessionUpdate(refreshed);
      }
    } catch (err) {
      toast({ title: "Profile update failed", description: getApiErrorMessage(err, "Could not save clinical profile."), variant: "destructive" });
    } finally {
      setBusyAction(null);
    }
  };

  if (loading) {
    return (
      <div className="py-12 text-center text-sm text-muted-foreground" role="status">
        Loading Researcher AI Clinical Workspace...
      </div>
    );
  }

  return (
    <div className="space-y-6 py-4">
      <Card className="border-amber-200 bg-amber-50/70">
        <CardContent className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-start gap-3">
            <ShieldAlert className="h-5 w-5 text-amber-800 shrink-0 mt-0.5" />
            <div className="text-xs sm:text-sm text-amber-950">
              <p className="font-semibold">Clinical Decision Support Only — Draft Mode</p>
              <p className="mt-0.5">
                AI drafts never diagnose deficiencies, never self-approve, and never notify Benfeks. Clinical approval requires a verified Researcher-Pharmacist credential and separate dispatch.
              </p>
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <select
              aria-label="Select AI provider"
              value={selectedProvider}
              onChange={(e) => setSelectedProvider(e.target.value as AiProviderChoice)}
              className="h-10 rounded-md border border-amber-300 bg-white px-2.5 text-xs text-gray-800"
            >
              <option value="auto">
                Auto ({providerCatalog?.defaultOrder?.join(" → ") || "gemini → openai → anthropic → rules"})
              </option>
              {(providerCatalog?.providers || []).map((p) => (
                <option key={p.id} value={p.id} disabled={!p.configured}>
                  {p.label} ({p.configured ? p.model : "not configured"})
                </option>
              ))}
            </select>
            <Button onClick={() => void handleGenerateDraft()} disabled={busyAction !== null} className="bg-researcher-primary text-white">
              <Sparkles className="h-4 w-4 mr-2" />
              {busyAction === "generate" ? "Generating..." : "Generate AI Drafts"}
            </Button>
          </div>
        </CardContent>
      </Card>

      <Card>
        <CardHeader className="pb-3">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
            <CardTitle className="text-base flex items-center gap-2">
              <BadgeCheck className="h-5 w-5 text-emerald-700" />
              Clinical Approval Credential Status
            </CardTitle>
            {eligibility?.canClinicallyApprove ? (
              <Badge className="bg-emerald-100 text-emerald-900 border-emerald-200">
                Verified Researcher-Pharmacist ({eligibility.credential?.licenseNumber})
              </Badge>
            ) : (
              <div className="flex items-center gap-2">
                <Badge variant="outline" className="text-amber-800 border-amber-300">
                  {eligibility?.credential?.status === "pending"
                    ? `Verification pending (${eligibility.credential.licenseNumber})`
                    : "Draft-only — pharmacist verification required to approve"}
                </Badge>
                <Button size="sm" variant="outline" onClick={() => setShowCredForm((v) => !v)}>
                  {showCredForm ? "Cancel" : "Submit PCN License"}
                </Button>
              </div>
            )}
          </div>
        </CardHeader>
        {showCredForm && (
          <CardContent className="pt-0">
            <form onSubmit={handleSubmitCredential} className="grid grid-cols-1 sm:grid-cols-4 gap-3 border-t pt-4">
              <Input
                required
                placeholder="PCN License Number"
                value={credForm.licenseNumber}
                onChange={(e) => setCredForm({ ...credForm, licenseNumber: e.target.value })}
              />
              <Input
                placeholder="Issuing Body (PCN)"
                value={credForm.issuingBody}
                onChange={(e) => setCredForm({ ...credForm, issuingBody: e.target.value })}
              />
              <Input
                type="date"
                value={credForm.expiresAt}
                onChange={(e) => setCredForm({ ...credForm, expiresAt: e.target.value })}
              />
              <Button type="submit" disabled={busyAction !== null}>Submit for Verification</Button>
            </form>
          </CardContent>
        )}
      </Card>

      {!activeSession ? (
        <Card>
          <CardContent className="p-8 text-center space-y-2">
            <p className="font-medium text-gray-900">No AI draft generated yet for code {verifiedCode}.</p>
            <p className="text-sm text-muted-foreground">
              Click <strong>Generate AI Drafts</strong> to build de-identified Economic, Doctor's Choice, and Premium Offer regimens with safety checks and evidence citations.
            </p>
          </CardContent>
        </Card>
      ) : (
        <>
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-2">
              <Badge className={statusBadgeStyle(activeSession.status)}>
                Status: {activeSession.status.replace(/_/g, " ")}
              </Badge>
              <Badge variant="outline">Draft v{activeSession.version}</Badge>
              <Badge variant="outline">Engine: {activeSession.provider} ({activeSession.modelName})</Badge>
              {activeSession.status === "approved" && !activeSession.approvalValid && (
                <Badge variant="destructive">Approval invalidated — live product data changed</Badge>
              )}
            </div>
            {sessions.length > 1 && (
              <select
                aria-label="Select AI draft session"
                value={activeSession.id}
                onChange={(e) => {
                  const found = sessions.find((s) => s.id === Number(e.target.value));
                  if (found) applySessionUpdate(found);
                }}
                className="rounded-md border px-2.5 py-1.5 text-xs bg-white"
              >
                {sessions.map((s) => (
                  <option key={s.id} value={s.id}>
                    Session #{s.id} · v{s.version} · {s.status}
                  </option>
                ))}
              </select>
            )}
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            <Card>
              <CardHeader className="pb-2">
                <CardTitle className="text-base">De-Identified Clinical Assessment (PII Stripped)</CardTitle>
              </CardHeader>
              <CardContent className="text-xs sm:text-sm space-y-1.5">
                <p><strong>Age / Gender:</strong> {activeSession.piiStrippedInput.age ?? "Not provided"} / {activeSession.piiStrippedInput.gender || "Not provided"}</p>
                <p><strong>Budget Range:</strong> {activeSession.piiStrippedInput.budgetMaxNaira ? `₦${(activeSession.piiStrippedInput.budgetMinNaira || 0).toLocaleString()} – ₦${activeSession.piiStrippedInput.budgetMaxNaira.toLocaleString()}` : "Not set"}</p>
                <p><strong>Preferred Dosage Form:</strong> {activeSession.piiStrippedInput.preferredDrugForm || "Any"}</p>
                <p><strong>Current Medications:</strong> {activeSession.piiStrippedInput.medications.join(", ") || "None recorded"}</p>
                <p><strong>Allergies:</strong> {activeSession.piiStrippedInput.allergies.join(", ") || "None recorded"}</p>
                <p><strong>Conditions / Scares:</strong> {[...activeSession.piiStrippedInput.currentConditions, ...activeSession.piiStrippedInput.scares].join(", ") || "None recorded"}</p>
                {activeSession.missingInfoQuestions.length > 0 && (
                  <div className="mt-3 rounded-md bg-orange-50 border border-orange-200 p-3 space-y-1">
                    <p className="font-semibold text-orange-900 text-xs">Missing / Clarifying Information</p>
                    <ul className="list-disc pl-4 text-xs text-orange-900 space-y-0.5">
                      {activeSession.missingInfoQuestions.map((q) => <li key={q}>{q}</li>)}
                    </ul>
                  </div>
                )}
              </CardContent>
            </Card>

            <Card>
              <CardHeader className="pb-2">
                <CardTitle className="text-base flex items-center gap-2">
                  <AlertTriangle className="h-4 w-4 text-amber-600" />
                  Clinical Safety, Interactions & Label Alerts ({activeSession.safetyFlags.length})
                </CardTitle>
              </CardHeader>
              <CardContent className="space-y-2 max-h-72 overflow-y-auto">
                {activeSession.safetyFlags.length === 0 ? (
                  <p className="text-sm text-emerald-700">No safety blockers or interaction alerts detected.</p>
                ) : (
                  activeSession.safetyFlags.map((flag, index) => (
                    <div
                      key={`${flag.code}-${index}`}
                      className={`rounded-md border p-2.5 text-xs ${
                        flag.severity === "high"
                          ? "bg-red-50 border-red-200 text-red-900"
                          : flag.severity === "moderate"
                            ? "bg-amber-50 border-amber-200 text-amber-950"
                            : "bg-slate-50 border-slate-200 text-slate-800"
                      }`}
                    >
                      <span className="font-semibold uppercase mr-1.5">[{flag.severity}]</span>
                      {flag.message}
                    </div>
                  ))
                )}
              </CardContent>
            </Card>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
            {editablePacks.map((pack) => (
              <Card key={pack.packId} className="flex flex-col">
                <CardHeader className="pb-3 border-b">
                  <div className="flex items-center justify-between gap-2">
                    <CardTitle className="text-base">{pack.packName}</CardTitle>
                    <Badge variant={pack.withinBudget ? "outline" : "destructive"}>
                      {pack.withinBudget ? "Within budget" : "Over budget"}
                    </Badge>
                  </div>
                  <p className="text-xs text-muted-foreground mt-1">
                    Total: <strong>{formatNaira(pack.computedTotalKobo)}</strong> · Tier cap: {formatNaira(pack.budgetMaxKobo)}
                  </p>
                  <p className="text-xs text-gray-600 mt-1">{pack.rationale}</p>
                </CardHeader>
                <CardContent className="p-4 space-y-3 flex-1">
                  {pack.items.length === 0 ? (
                    <p className="text-xs text-muted-foreground py-4 text-center">No items in this tier.</p>
                  ) : (
                    pack.items.map((item) => (
                      <div key={item.supplementId} className="rounded-md border p-3 space-y-2 text-xs">
                        <div className="flex items-start justify-between gap-2">
                          <div>
                            <p className="font-semibold text-sm text-gray-900">{item.name}</p>
                            <p className="text-muted-foreground">
                              {formatNaira(item.unitPriceKobo)} × {item.quantity} = <strong>{formatNaira(item.lineTotalKobo)}</strong>
                            </p>
                          </div>
                          <div className="flex items-center gap-1">
                            <button
                              type="button"
                              onClick={() => setProfileTarget({ supplementId: item.supplementId, name: item.name })}
                              className={`rounded px-1.5 py-0.5 text-[10px] font-medium border ${
                                item.verifiedStatus === "verified"
                                  ? "bg-emerald-50 text-emerald-800 border-emerald-200"
                                  : "bg-amber-50 text-amber-800 border-amber-200"
                              }`}
                            >
                              {item.verifiedStatus === "verified" ? "Verified label" : "Verify label"}
                            </button>
                            {activeSession.status !== "dispatched" && (
                              <button
                                type="button"
                                aria-label={`Remove ${item.name}`}
                                onClick={() => removeItem(pack.packId, item.supplementId)}
                                className="p-1 text-red-600 hover:bg-red-50 rounded"
                              >
                                <Trash2 className="h-3.5 w-3.5" />
                              </button>
                            )}
                          </div>
                        </div>

                        <div className="grid grid-cols-2 gap-1.5">
                          <label className="space-y-0.5">
                            <span className="text-[10px] text-gray-500">Qty</span>
                            <Input
                              type="number"
                              min={1}
                              max={24}
                              disabled={activeSession.status === "dispatched"}
                              value={item.quantity}
                              onChange={(e) => updateItemField(pack.packId, item.supplementId, { quantity: Math.max(1, Number(e.target.value) || 1) })}
                              className="h-7 text-xs"
                            />
                          </label>
                          <label className="space-y-0.5">
                            <span className="text-[10px] text-gray-500">Days</span>
                            <Input
                              type="number"
                              min={1}
                              max={365}
                              disabled={activeSession.status === "dispatched"}
                              value={item.durationDays}
                              onChange={(e) => updateItemField(pack.packId, item.supplementId, { durationDays: Math.max(1, Number(e.target.value) || 30) })}
                              className="h-7 text-xs"
                            />
                          </label>
                          <label className="space-y-0.5">
                            <span className="text-[10px] text-gray-500">Dose</span>
                            <Input
                              disabled={activeSession.status === "dispatched"}
                              value={item.doseAmount}
                              onChange={(e) => updateItemField(pack.packId, item.supplementId, { doseAmount: e.target.value })}
                              className="h-7 text-xs"
                            />
                          </label>
                          <label className="space-y-0.5">
                            <span className="text-[10px] text-gray-500">Frequency</span>
                            <Input
                              disabled={activeSession.status === "dispatched"}
                              value={item.doseFrequency}
                              onChange={(e) => updateItemField(pack.packId, item.supplementId, { doseFrequency: e.target.value })}
                              className="h-7 text-xs"
                            />
                          </label>
                        </div>
                        <label className="block space-y-0.5">
                          <span className="text-[10px] text-gray-500">Timing</span>
                          <Input
                            disabled={activeSession.status === "dispatched"}
                            value={item.doseTiming}
                            onChange={(e) => updateItemField(pack.packId, item.supplementId, { doseTiming: e.target.value })}
                            className="h-7 text-xs"
                          />
                        </label>
                        <p className="text-[11px] text-gray-600">{item.rationale}</p>
                        {item.evidenceRefs?.length > 0 && (
                          <div className="flex flex-wrap gap-1.5 pt-1">
                            {item.evidenceRefs.map((ref) => (
                              <a
                                key={ref.id}
                                href={ref.url}
                                target="_blank"
                                rel="noreferrer"
                                className="inline-flex items-center gap-1 text-[10px] text-blue-700 underline"
                              >
                                {ref.source}: {ref.id} <ExternalLink className="h-2.5 w-2.5" />
                              </a>
                            ))}
                          </div>
                        )}
                      </div>
                    ))
                  )}

                  {!pack.withinBudget && (
                    <div className="pt-2 border-t space-y-1">
                      <label className="text-xs font-medium text-red-800">Clinical budget override reason</label>
                      <Input
                        disabled={activeSession.status === "dispatched"}
                        placeholder="Required if intentionally approving above budget ceiling"
                        value={pack.budgetOverrideReason || ""}
                        onChange={(e) => updateBudgetOverride(pack.packId, e.target.value)}
                        className="h-8 text-xs"
                      />
                    </div>
                  )}

                  {pack.nutrientTotals?.length > 0 && (
                    <div className="pt-2 border-t space-y-1">
                      <p className="text-[11px] font-semibold text-gray-700">Daily active ingredient totals</p>
                      {pack.nutrientTotals.map((nt) => (
                        <div key={`${nt.ingredient}-${nt.unit}`} className="flex justify-between text-[11px]">
                          <span>{nt.ingredient}</span>
                          <span className={nt.exceedsUl ? "text-red-700 font-semibold" : "text-gray-600"}>
                            {nt.totalDailyAmount} {nt.unit} {nt.upperLimit ? `/ UL ${nt.upperLimit}` : ""}
                          </span>
                        </div>
                      ))}
                    </div>
                  )}
                </CardContent>
              </Card>
            ))}
          </div>

          {profileTarget && (
            <Card className="border-blue-200 bg-blue-50/40">
              <CardHeader className="pb-2">
                <CardTitle className="text-sm">Structured Clinical Label Profile — {profileTarget.name}</CardTitle>
              </CardHeader>
              <CardContent>
                <form onSubmit={handleSaveClinicalProfile} className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
                  <Input placeholder="Serving size (e.g. 1 capsule)" value={profileForm.servingSize} onChange={(e) => setProfileForm({ ...profileForm, servingSize: e.target.value })} />
                  <Input type="number" placeholder="Pack size (units)" value={profileForm.packSize} onChange={(e) => setProfileForm({ ...profileForm, packSize: e.target.value })} />
                  <Input placeholder="Dosage form" value={profileForm.dosageForm} onChange={(e) => setProfileForm({ ...profileForm, dosageForm: e.target.value })} />
                  <Input placeholder="Primary active ingredient (e.g. Vitamin D3)" value={profileForm.ingredientName} onChange={(e) => setProfileForm({ ...profileForm, ingredientName: e.target.value })} />
                  <Input type="number" placeholder="Amount per serving (e.g. 1000)" value={profileForm.ingredientAmount} onChange={(e) => setProfileForm({ ...profileForm, ingredientAmount: e.target.value })} />
                  <Input placeholder="Unit (mg / mcg / IU)" value={profileForm.ingredientUnit} onChange={(e) => setProfileForm({ ...profileForm, ingredientUnit: e.target.value })} />
                  <Input placeholder="Allergens (comma separated)" value={profileForm.allergens} onChange={(e) => setProfileForm({ ...profileForm, allergens: e.target.value })} />
                  <Input placeholder="Label source (e.g. NAFDAC pack photo)" value={profileForm.labelSource} onChange={(e) => setProfileForm({ ...profileForm, labelSource: e.target.value })} />
                  <label className="flex items-center gap-2">
                    <input
                      type="checkbox"
                      disabled={!eligibility?.canClinicallyApprove}
                      checked={profileForm.verifyNow}
                      onChange={(e) => setProfileForm({ ...profileForm, verifyNow: e.target.checked })}
                    />
                    Mark verified (pharmacist-researcher only)
                  </label>
                  <div className="sm:col-span-3 flex gap-2 justify-end">
                    <Button type="button" size="sm" variant="outline" onClick={() => setProfileTarget(null)}>Cancel</Button>
                    <Button type="submit" size="sm" disabled={busyAction !== null}>Save Clinical Profile</Button>
                  </div>
                </form>
              </CardContent>
            </Card>
          )}

          {(activeSession.outsideGallerySuggestions.length > 0 || outsideRequests.length > 0) && (
            <Card>
              <CardHeader className="pb-2">
                <CardTitle className="text-base flex items-center gap-2">
                  <FilePlus2 className="h-4 w-4 text-blue-700" />
                  Outside-Gallery Suggestions & Verification Requests
                </CardTitle>
              </CardHeader>
              <CardContent className="space-y-3 text-xs sm:text-sm">
                {activeSession.outsideGallerySuggestions.map((suggestion) => (
                  <div key={suggestion.productName} className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 rounded-md border p-3">
                    <div>
                      <p className="font-semibold">{suggestion.productName}</p>
                      <p className="text-xs text-gray-600">{suggestion.activeIngredient} · {suggestion.suggestedDose}</p>
                      <p className="text-xs text-muted-foreground mt-0.5">{suggestion.rationale}</p>
                    </div>
                    <Button
                      size="sm"
                      variant="outline"
                      disabled={busyAction !== null}
                      onClick={() => void handleRequestOutsideProduct(suggestion)}
                    >
                      Request Verification
                    </Button>
                  </div>
                ))}
                {outsideRequests.length > 0 && (
                  <div className="border-t pt-3 space-y-1.5">
                    <p className="text-xs font-semibold text-gray-500">Tracked requests for {verifiedCode}</p>
                    {outsideRequests.map((req) => (
                      <div key={req.id} className="flex items-center justify-between text-xs bg-slate-50 rounded px-3 py-2">
                        <span><strong>{req.productName}</strong> ({req.activeIngredient})</span>
                        <Badge variant="outline">{req.status.replace(/_/g, " ")}</Badge>
                      </div>
                    ))}
                  </div>
                )}
              </CardContent>
            </Card>
          )}

          <Card>
            <CardHeader className="pb-2">
              <CardTitle className="text-base flex items-center gap-2">
                <ClipboardCheck className="h-5 w-5 text-emerald-700" />
                Clinical Approval & Separate Dispatch Workspace
              </CardTitle>
            </CardHeader>
            <CardContent className="space-y-4">
              {activeSession.status !== "dispatched" && (
                <div className="space-y-3">
                  <Textarea
                    placeholder="Clinical review / approval notes (recorded in audit trail)..."
                    value={approvalNotes}
                    onChange={(e) => setApprovalNotes(e.target.value)}
                    rows={2}
                  />
                  <div className="flex flex-wrap gap-2">
                    <Button
                      variant="outline"
                      disabled={busyAction !== null || !hasUnsavedEdits}
                      onClick={() => void handleSaveEdits()}
                    >
                      {busyAction === "save" ? "Saving..." : "Save Draft Edits"}
                    </Button>
                    <Button
                      variant="outline"
                      disabled={busyAction !== null || hasUnsavedEdits || activeSession.status === "approved"}
                      onClick={() => void handleSubmitForReview()}
                    >
                      Submit for Clinical Review
                    </Button>
                    <Button
                      disabled={busyAction !== null || hasUnsavedEdits || !eligibility?.canClinicallyApprove}
                      onClick={() => void handleApprove()}
                      className="bg-blue-700 hover:bg-blue-800 text-white"
                    >
                      <CheckCircle2 className="h-4 w-4 mr-1.5" />
                      {busyAction === "approve" ? "Approving..." : "Clinically Approve Draft"}
                    </Button>
                    <Button
                      disabled={busyAction !== null || hasUnsavedEdits || activeSession.status !== "approved" || !activeSession.approvalValid}
                      onClick={() => void handleDispatch()}
                      className="bg-emerald-700 hover:bg-emerald-800 text-white"
                    >
                      <Send className="h-4 w-4 mr-1.5" />
                      {busyAction === "dispatch" ? "Dispatching..." : "Dispatch Approved Packs"}
                    </Button>
                  </div>
                </div>
              )}

              {activeSession.auditEvents.length > 0 && (
                <div className="border-t pt-3 space-y-1.5">
                  <p className="text-xs font-semibold text-gray-600">Audit Trail</p>
                  <div className="space-y-1 max-h-48 overflow-y-auto">
                    {activeSession.auditEvents.map((ev) => (
                      <div key={ev.id} className="flex items-center justify-between text-xs text-gray-600 bg-slate-50 rounded px-3 py-1.5">
                        <span>
                          <strong className="text-gray-900">{ev.action.replace(/_/g, " ")}</strong>
                          {ev.actor ? ` · ${ev.actor.firstName} ${ev.actor.lastName}` : ""}
                        </span>
                        <span className="text-gray-400">{new Date(ev.createdAt).toLocaleString("en-GB")}</span>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </CardContent>
          </Card>
        </>
      )}
    </div>
  );
}

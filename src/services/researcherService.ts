import { apiClient } from "@/config/axios";

export type ResearcherSupplementPayload = {
  name: string;
  description: string;
  rating?: number | string | null;
  price: number;
  stock?: number;
  imageUrl?: string | null;
  sourceImageSupplementId?: number | null;
  category?: string | null;
  manufacturer?: string | null;
  strength?: string | null;
  dosageForm?: string | null;
  budgetRange?: string | null;
  expiryDate?: string | null;
  tags?: Record<string, string[]>;
  wholesalers?: Array<{ name: string; price: number; contact: string; address: string }>;
  status?: string;
  type?: string;
  code?: string;
};

export interface AiClinicalReference {
  id: string;
  title: string;
  source: string;
  url: string;
}

export interface AiSafetyFlag {
  severity: "high" | "moderate" | "info";
  code: string;
  packId?: "economic" | "doctors_choice" | "premium_offer";
  supplementId?: number;
  message: string;
  referenceId?: string;
}

export interface AiDraftPackItem {
  supplementId: number;
  name: string;
  quantity: number;
  unitPriceKobo: number;
  lineTotalKobo: number;
  dosageForm: string | null;
  verifiedStatus: string;
  doseAmount: string;
  doseFrequency: string;
  doseTiming: string;
  durationDays: number;
  dosingNotes: string | null;
  rationale: string;
  evidenceRefs: AiClinicalReference[];
}

export interface AiDraftPack {
  packId: "economic" | "doctors_choice" | "premium_offer";
  packName: string;
  rationale: string;
  budgetMinKobo: number | null;
  budgetMaxKobo: number | null;
  computedTotalKobo: number;
  withinBudget: boolean;
  budgetStatus: "within_budget" | "below_budget" | "over_budget" | "no_budget_set";
  budgetOverrideReason?: string | null;
  items: AiDraftPackItem[];
  nutrientTotals: Array<{
    ingredient: string;
    totalDailyAmount: number;
    unit: string;
    upperLimit: number | null;
    exceedsUl: boolean;
  }>;
}

export interface AiOutsideGallerySuggestion {
  productName: string;
  activeIngredient: string;
  suggestedDose: string;
  rationale: string;
  estimatedPriceNaira: number | null;
  evidenceRefs: AiClinicalReference[];
}

export interface ResearcherAiSession {
  id: number;
  quizCode: string;
  provider: string;
  modelName: string;
  status: "draft" | "needs_information" | "awaiting_review" | "approved" | "dispatched";
  version: number;
  piiStrippedInput: {
    age: number | null;
    gender: string | null;
    allergies: string[];
    currentConditions: string[];
    familyConditions: string[];
    scares: string[];
    medications: string[];
    lifestyleHabits: string[];
    lifestyleDesires: string[];
    lifestylePriority: string | null;
    preferredDrugForm: string | null;
    budgetMinNaira: number | null;
    budgetMaxNaira: number | null;
  };
  missingInfoQuestions: string[];
  safetyFlags: AiSafetyFlag[];
  draftPacks: AiDraftPack[];
  outsideGallerySuggestions: AiOutsideGallerySuggestion[];
  approvedBy: { id: number; firstName: string; lastName: string; email: string } | null;
  approvedAt: string | null;
  approvalNotes: string | null;
  approvalValid: boolean;
  dispatchedAt: string | null;
  auditEvents: Array<{
    id: number;
    action: string;
    details: Record<string, unknown> | null;
    createdAt: string;
    actor?: { id: number; firstName: string; lastName: string };
  }>;
  createdAt: string;
  updatedAt: string;
}

export interface AiApprovalEligibility {
  isResearcher: boolean;
  hasVerifiedPharmacistCredential: boolean;
  canClinicallyApprove: boolean;
  credential: {
    id: number;
    licenseNumber: string;
    issuingBody: string;
    status: string;
    verifiedAt: string | null;
    expiresAt: string | null;
    notes: string | null;
  } | null;
}

export type AiProviderChoice = "auto" | "gemini" | "openai" | "anthropic" | "deterministic";

export interface AiProviderCatalog {
  defaultOrder: Array<"gemini" | "openai" | "anthropic" | "deterministic">;
  providers: Array<{
    id: "gemini" | "openai" | "anthropic" | "deterministic";
    label: string;
    model: string;
    configured: boolean;
  }>;
}

export interface OutsideGalleryRequestItem {
  id: number;
  quizCode: string;
  productName: string;
  activeIngredient: string;
  suggestedDose: string | null;
  rationale: string;
  estimatedPriceNaira: number | null;
  status: string;
  createdAt: string;
}

export const researcherService = {
  async verifyBenfekCode(code: string) {
    const response = await apiClient.post("/api/v2/researcher/verify-benfek-code", { code });
    return response.data.data;
  },

  async getSupplements(params?: { page?: number; limit?: number; search?: string; code?: string }) {
    const response = await apiClient.get("/api/v2/researcher/supplements", {
      params: {
        page: params?.page ?? 1,
        limit: params?.limit ?? 100,
        search: params?.search,
        code: params?.code,
      },
    });
    return response.data.data?.supplements || [];
  },

  async createSupplement(payload: ResearcherSupplementPayload) {
    const response = await apiClient.post("/api/v2/researcher/supplements", payload);
    return response.data.data?.supplement;
  },

  async updateSupplement(id: string | number, payload: Partial<ResearcherSupplementPayload>) {
    const response = await apiClient.put(`/api/v2/researcher/supplements/${id}`, payload);
    return response.data.data?.supplement;
  },

  async deleteSupplement(id: string | number) {
    await apiClient.delete(`/api/v2/researcher/supplements/${id}`);
  },

  async dispatchPack(payload: {
    code: string;
    packId: string;
    packName: string;
    rationale?: string | null;
    budgetOverrideReason?: string | null;
    items: Array<{
      id: string | number;
      quantity: number;
      doseAmount?: string | null;
      doseFrequency?: string | null;
      doseTiming?: string | null;
      durationDays?: number | null;
      dosingNotes?: string | null;
      selectedWholesalerName?: string | null;
      selectedWholesalerPrice?: number | null;
      selectedWholesalerContact?: string | null;
      selectedWholesalerAddress?: string | null;
      forceDispatchWithoutWholesaler?: boolean;
      rationale?: string | null;
    }>;
    status?: string;
  }) {
    const response = await apiClient.post("/api/v2/researcher/packs/dispatch", payload);
    return response.data.data;
  },

  async getBenfekPacks(code: string) {
    const response = await apiClient.get(`/api/v2/researcher/packs/${code}`);
    return response.data.data?.packs || [];
  },

  async getAiEligibility(): Promise<AiApprovalEligibility> {
    const response = await apiClient.get("/api/v2/researcher/ai/eligibility");
    return response.data.data;
  },

  async getAiProviders(): Promise<AiProviderCatalog> {
    const response = await apiClient.get("/api/v2/researcher/ai/providers");
    return response.data.data;
  },

  async submitPharmacistCredential(payload: { licenseNumber: string; issuingBody?: string; expiresAt?: string | null; notes?: string }) {
    const response = await apiClient.post("/api/v2/researcher/ai/credentials", payload);
    return response.data.data;
  },

  async generateAiDraft(code: string, idempotencyKey: string, provider?: AiProviderChoice): Promise<ResearcherAiSession> {
    const response = await apiClient.post(
      "/api/v2/researcher/ai/sessions",
      { code, ...(provider ? { provider } : {}) },
      { headers: { "Idempotency-Key": idempotencyKey } },
    );
    return response.data.data;
  },

  async listAiSessions(code: string): Promise<ResearcherAiSession[]> {
    const response = await apiClient.get(`/api/v2/researcher/ai/sessions/by-code/${encodeURIComponent(code)}`);
    return response.data.data?.items || [];
  },

  async updateAiDraft(sessionId: number, draftPacks: AiDraftPack[]): Promise<ResearcherAiSession> {
    const response = await apiClient.patch(`/api/v2/researcher/ai/sessions/${sessionId}`, { draftPacks });
    return response.data.data;
  },

  async submitAiDraftForReview(sessionId: number): Promise<ResearcherAiSession> {
    const response = await apiClient.post(`/api/v2/researcher/ai/sessions/${sessionId}/submit-review`);
    return response.data.data;
  },

  async approveAiDraft(sessionId: number, approvalNotes?: string): Promise<ResearcherAiSession> {
    const response = await apiClient.post(`/api/v2/researcher/ai/sessions/${sessionId}/approve`, { approvalNotes });
    return response.data.data;
  },

  async dispatchApprovedAiDraft(sessionId: number, packIds?: Array<"economic" | "doctors_choice" | "premium_offer">): Promise<ResearcherAiSession> {
    const response = await apiClient.post(`/api/v2/researcher/ai/sessions/${sessionId}/dispatch`, { packIds });
    return response.data.data;
  },

  async upsertClinicalProfile(
    supplementId: number,
    payload: {
      servingSize?: string | null;
      packSize?: number | null;
      dosageForm?: string | null;
      activeIngredients?: Array<{ name: string; amount: number; unit: string }>;
      allergens?: string[];
      warnings?: string[];
      labelSource?: string | null;
      verifiedStatus?: "unverified" | "verified" | "flagged";
    },
  ) {
    const response = await apiClient.put(`/api/v2/researcher/ai/supplements/${supplementId}/clinical-profile`, payload);
    return response.data.data;
  },

  async listOutsideGalleryRequests(code?: string): Promise<OutsideGalleryRequestItem[]> {
    const response = await apiClient.get("/api/v2/researcher/ai/outside-gallery-requests", {
      params: code ? { code } : undefined,
    });
    return response.data.data?.items || [];
  },

  async createOutsideGalleryRequest(payload: {
    sessionId?: number;
    quizCode: string;
    productName: string;
    activeIngredient: string;
    suggestedDose?: string;
    rationale: string;
    estimatedPriceNaira?: number | null;
  }): Promise<OutsideGalleryRequestItem> {
    const response = await apiClient.post("/api/v2/researcher/ai/outside-gallery-requests", payload);
    return response.data.data;
  },
};

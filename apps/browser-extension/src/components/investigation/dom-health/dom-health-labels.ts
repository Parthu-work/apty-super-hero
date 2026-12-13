import type {
  ApplicationDiscoveryMode,
  DomHealthConfidence,
  DomHealthGrade,
  ReadinessDimensions,
  ReadinessGateId,
  ReadinessGateResult,
  ReadinessGrade,
  RunType,
} from "@apty/browser-runtime";
import type { StatusTone } from "@apty/ui/components/ui/badge";
import type { TranslationKey } from "@apty/ui/i18n/types";

/** The six grades (correction 8) and their tones; "Not assessed" is deliberately neutral. */
export const GRADE: Record<
  DomHealthGrade,
  { label: TranslationKey; tone: StatusTone }
> = {
  EXCELLENT: { label: "domHealth.grade.excellent", tone: "success" },
  GOOD: { label: "domHealth.grade.good", tone: "success" },
  FAIR: { label: "domHealth.grade.fair", tone: "warning" },
  NEEDS_ATTENTION: { label: "domHealth.grade.needsAttention", tone: "warning" },
  HIGH_RISK: { label: "domHealth.grade.highRisk", tone: "danger" },
  NOT_ASSESSED: { label: "domHealth.grade.notAssessed", tone: "neutral" },
};

export const CONFIDENCE_LABEL: Record<DomHealthConfidence, TranslationKey> = {
  HIGH: "domHealth.confidence.high",
  MEDIUM: "domHealth.confidence.medium",
  LOW: "domHealth.confidence.low",
};

export const DISCOVERY_MODE_LABEL: Record<
  ApplicationDiscoveryMode,
  TranslationKey
> = {
  page: "domHealth.discoveryMode.page",
  "application-safe": "domHealth.discoveryMode.applicationSafe",
  "application-deep": "domHealth.discoveryMode.applicationDeep",
};

export const DISCOVERY_MODE_DESCRIPTION: Record<
  ApplicationDiscoveryMode,
  TranslationKey
> = {
  page: "domHealth.discoveryModeDescription.page",
  "application-safe": "domHealth.discoveryModeDescription.applicationSafe",
  "application-deep": "domHealth.discoveryModeDescription.applicationDeep",
};

export const LOADING_STAGES: TranslationKey[] = [
  "domHealth.loadingStages.scanning",
  "domHealth.loadingStages.generating",
  "domHealth.loadingStages.uniqueness",
  "domHealth.loadingStages.stability",
  "domHealth.loadingStages.hitTests",
  "domHealth.loadingStages.building",
];

export const READINESS_GRADE: Record<
  ReadinessGrade,
  { label: TranslationKey; tone: StatusTone }
> = {
  Excellent: { label: "domHealth.grade.excellent", tone: "success" },
  Good: { label: "domHealth.grade.good", tone: "success" },
  Fair: { label: "domHealth.grade.fair", tone: "warning" },
  "Needs attention": {
    label: "domHealth.grade.needsAttention",
    tone: "warning",
  },
  "High risk": { label: "domHealth.grade.highRisk", tone: "danger" },
  Blocked: { label: "domHealth.readiness.blocked", tone: "danger" },
  "Not assessed": { label: "domHealth.grade.notAssessed", tone: "neutral" },
};

export const READINESS_DIMENSIONS: {
  id: keyof ReadinessDimensions;
  label: TranslationKey;
}[] = [
  { id: "D1", label: "domHealth.readiness.dimension.D1" },
  { id: "D2", label: "domHealth.readiness.dimension.D2" },
  { id: "D3", label: "domHealth.readiness.dimension.D3" },
  { id: "D4", label: "domHealth.readiness.dimension.D4" },
  { id: "D5", label: "domHealth.readiness.dimension.D5" },
  { id: "D6", label: "domHealth.readiness.dimension.D6" },
];

export const READINESS_GATE: Record<ReadinessGateId, TranslationKey> = {
  G1: "domHealth.readiness.gate.G1",
  G2: "domHealth.readiness.gate.G2",
  G3: "domHealth.readiness.gate.G3",
  G4: "domHealth.readiness.gate.G4",
  G5: "domHealth.readiness.gate.G5",
};

export const READINESS_GATE_STATUS: Record<
  ReadinessGateResult["status"],
  { label: TranslationKey; tone: StatusTone }
> = {
  triggered: {
    label: "domHealth.readiness.gateStatus.triggered",
    tone: "danger",
  },
  clear: { label: "domHealth.readiness.gateStatus.clear", tone: "success" },
  unverified: {
    label: "domHealth.readiness.gateStatus.unverified",
    tone: "neutral",
  },
};

/** The run types in the order the design lists them (section 3). */
export const READINESS_RUN_TYPES: { id: RunType; label: TranslationKey }[] = [
  { id: "initial", label: "domHealth.readiness.runType.initial" },
  { id: "fresh-document", label: "domHealth.readiness.runType.freshDocument" },
  { id: "sibling-record", label: "domHealth.readiness.runType.siblingRecord" },
  { id: "new-session", label: "domHealth.readiness.runType.newSession" },
  { id: "next-build", label: "domHealth.readiness.runType.nextBuild" },
  { id: "second-locale", label: "domHealth.readiness.runType.secondLocale" },
  { id: "repeat", label: "domHealth.readiness.runType.repeat" },
];

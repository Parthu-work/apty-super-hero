interface VerifyLimitDefinition {
  default: number;
  min: number;
  max: number;
  verified: boolean;
  source: string;
}

export const VERIFY_LIMIT_DEFINITIONS = {
  reviewRescueRatio: {
    default: 3,
    min: 1,
    max: 10,
    verified: false,
    source: "design 5.3 step 3: review when rescued ≥ 3 × harmed",
  },
  maxCombinedPasses: {
    default: 2,
    min: 1,
    max: 5,
    verified: false,
    source: "design 5.3 step 4: at most 2 passes",
  },
  maxConfigsPerState: {
    default: 64,
    min: 3,
    max: 256,
    verified: false,
    source: "design 5.3 budget: 64 configs per state",
  },
} as const satisfies Record<string, VerifyLimitDefinition>;

export type VerifyLimitId = keyof typeof VERIFY_LIMIT_DEFINITIONS;
export type VerifyLimits = Record<VerifyLimitId, number>;

export const DEFAULT_VERIFY_LIMITS: Readonly<VerifyLimits> = {
  reviewRescueRatio: VERIFY_LIMIT_DEFINITIONS.reviewRescueRatio.default,
  maxCombinedPasses: VERIFY_LIMIT_DEFINITIONS.maxCombinedPasses.default,
  maxConfigsPerState: VERIFY_LIMIT_DEFINITIONS.maxConfigsPerState.default,
};

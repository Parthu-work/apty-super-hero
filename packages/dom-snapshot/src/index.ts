export * from "./apty-engine/config-compiler.js";
export * from "./apty-engine/dom-config-schema.js";
export * from "./apty-engine/merge.js";
export {
  type AptySelection,
  type AptySelectorFacts,
  type BrokenHostCause,
  captureSelection,
  captureSelector,
  playSelection,
} from "./apty-selector.js";
export {
  type CaptureFacts,
  type CaptureReach,
  type CaptureRequest,
  captureFacts,
  PICKER_HIGHLIGHT_Z_INDEX,
} from "./capture-facts.js";
export { collectDomSnapshot, collectDomSnapshotInPage } from "./collector.js";
export {
  type ComposedElement,
  type ComposedWalkStats,
  closestComposed,
  composedParentElement,
  composedText,
  composedTreeElements,
  isRenderedInComposedTree,
  lightTreeElements,
  querySelectorAllDeep,
  querySelectorDeep,
  walkComposedTree,
} from "./composed-tree.js";
export type { ElementPath } from "./des-engine.js";
export {
  armBehaviorProbe,
  type BehaviorProbeHandle,
  type BehaviorProbeOptions,
  DEFAULT_PROBE_WINDOW_MS,
  PROBE_BURST_GAP_MS,
} from "./dom-config-probe.js";
export {
  collectDomProfile,
  DOM_PROFILE_LIMITS,
  type DomProfileCollectorOptions,
  EXTENSION_ICON_Z_INDEX,
  profileEntry,
  profileMap,
} from "./dom-profile-collector.js";
export type {
  BehaviorProbe,
  BurstSpan,
  DomProfile,
  DomProfileFrame,
  DomProfileNode,
  DomProfileV2,
  ElementFingerprintRecord,
  FrameRecord,
  FrameUnreadableReason,
  MutationBurst,
  MutationSource,
  ProfileMeta,
  ShadowHostRecord,
  ZIndexSource,
} from "./dom-profile-types.js";
export {
  type AccessibleNameFacts,
  type AncestorSummary,
  type ClickListenerProbe,
  type CollectElementRecordsOptions,
  type CorrelationKey,
  type CorrelationKeyParts,
  collectElementRecords,
  ELEMENT_EVIDENCE_LIMITS,
  type ElementAttribute,
  type ElementGroup,
  type ElementImportance,
  type ElementRecord,
  type ElementRecordsResult,
  hashWithSalt,
  isIdentifierShaped,
  isInteractiveElement,
  isPresent,
  minimiseValue,
  type NameQuality,
  normaliseName,
  presenceIndex,
  type ReachFacts,
  shapeToken,
  type ValueShapeClass,
  valueShapeClass,
} from "./element-evidence.js";
export {
  collectElementRecordsWithElements,
  type LiveElementIndex,
  type LiveElementRecord,
  type LiveElementRecordsResult,
  liveElementIndex,
} from "./element-evidence-live.js";
export {
  buildElementRef,
  describeElementRef,
  ELEMENT_REF_VERSION,
  type ElementRef,
  type ElementRefHop,
  type ElementRefResolution,
  refDesConfig,
  resolveElementRef,
  resolveHostChain,
  SHADOW_BOUNDARY,
  type StoredSelection,
  shadowHostChain,
  toElementRef,
} from "./element-ref.js";
export {
  DEFAULT_DES_CONFIG,
  DEFAULT_IGNORE,
  DEFAULT_PRIORITY,
  isValueDynamic,
} from "./health-attribute-classification.js";
export {
  APTY_DEFAULT_DES_CONFIG,
  AUDIT_DES_CONFIG,
  AUDIT_PROFILE_NAME,
  DEFAULT_SELECTION_PROFILE,
  desConfigForProfile,
  isUnstableAttributeName,
  LEGACY_SELECTION_PROFILE,
  normalizeAttributeName,
  type SelectionProfile,
  stableClassTokens,
} from "./health-audit-profile.js";
export {
  __resetDomHealthRegistryForTests,
  collectDomHealthSnapshot,
  DEFAULT_COLLECTOR_BUDGET,
} from "./health-collector.js";
export {
  classifyUnstableClass,
  extractStablePrefix,
  extractStableSuffix,
  looksDynamic,
  type UnstableClassKind,
} from "./health-dynamic.js";
export { hitTestElement } from "./health-hit-testing.js";
export {
  buildComposedDomPath,
  type CollectDiscoverableLinksOptions,
  collectDiscoverableLinks,
  collectSafeNavigationCandidates,
  computeTargetId,
  type DiscoverableLink,
  type DomPathLocation,
  discoverableLinkFor,
  isSafeNavigationCandidate,
  isSafeToDiscover,
  locateDomPath,
  resolveDomPath,
  type SafeNavigationCandidate,
  safeNavigationCandidateFor,
  type TargetIdOptions,
} from "./health-links.js";
export { isIdReferenceAttribute, maskIdReference } from "./health-privacy.js";
export {
  collectFrameOwners,
  collectRouteProbeFrameSignals,
  findActiveNavItemDeep,
  findFirstHeadingDeep,
  frameOwnerOf,
  type RouteProbeFrameOwner,
  type RouteProbeFrameSignals,
} from "./health-route-probe.js";
export {
  type ComposedElementResolution,
  type CrossStateVerdict,
  type CrossStateVerification,
  computeComposedFingerprint,
  computeElementFingerprint,
  type ElementPathReplayResult,
  type ElementPathReplaySampleInput,
  type ElementResolution,
  extractElementAttributes,
  hasAccessibleName,
  type ReplayVerdict,
  type ResolveElementOptions,
  replayElementRefs,
  resolveElement,
  resolveInComposedTree,
  testSelector,
  verifyStoredElementPath,
  verifyStoredSelection,
} from "./health-selector-engine.js";
export {
  collectNavTrailDeep,
  computeFrameStateSignature,
  computeStructureHash,
  type FrameStateSignature,
  findPrimaryHeadingDeep,
  fnv1a,
} from "./health-state-signature.js";
export * from "./health-types.js";
export {
  DEFAULT_VIRTUALIZATION_THRESHOLDS,
  detectVirtualizedLists,
  mergeVirtualizedLists,
  NO_VIRTUALIZED_LISTS,
  SCROLL_HEIGHT_EXCESS_PX,
  SCROLL_HEIGHT_RATIO,
  SPACER_MIN_PX,
  type VirtualizationSignal,
  type VirtualizationThresholds,
  type VirtualizedContainer,
  type VirtualizedListSummary,
} from "./health-virtualized.js";
export {
  BROWSER_EXTENSION,
  DEFAULT_IGNORED_ROOTS,
  describeMatcher,
  type ExcludedRootSummary,
  findIgnoredRoots,
  type IgnoredRootMatcher,
  type IgnoredRootRecorder,
  type IgnoredRootTarget,
  ignoredRootPolicy,
  ignoredRootRecorder,
  matchIgnoredRoot,
  matchIgnoredRootTarget,
  mergeExcludedRoots,
  type NoiseSource,
  noiseSourceOf,
  PASSWORD_MANAGER,
  parseIgnoredRootMatcher,
} from "./ignored-roots.js";
export { buildTextSnapshot, formatSnapshot } from "./manager.js";
export {
  type NavigationFacts,
  type NavigationType,
  readNavigationFacts,
} from "./navigation-facts.js";
export { searchAndFormat, searchSnapshotText } from "./query.js";
export {
  type CanvasFacts,
  captureReadinessFrame,
  countClosedShadowTargets,
  elementFacts,
  type HitTestFacts,
  READINESS_FRAME_LIMITS,
  type ReadinessCaptureCounters,
  type ReadinessCaptureOptions,
  type ReadinessCaptureResult,
  type ReadinessElementFacts,
  type ReadinessFrameConfig,
  type ReadinessFrameFacts,
  type ReadinessFrameFactsOptions,
  type ReadinessReplayResult,
  readReadinessFrameFacts,
  replayReadinessFrame,
  toDomConfigSchema,
  toReadinessFrameConfigs,
} from "./readiness-frame.js";
export { shadowRootOf } from "./shadow-roots.js";
export {
  type AncestorAsk,
  type ElementAttributesFact,
  type StoredElementTarget,
  type StoredElementTest,
  testStoredElement,
} from "./stored-element-test.js";
export * from "./types.js";
export * from "./value-dynamics.js";
export {
  applyUrlPolicy,
  applyValuePolicy,
  isEditableRole,
  MASKED_VALUE,
  type PolicyNode,
  prepareNodeForPolicy,
  urlOrigin,
  type ValuePolicy,
} from "./value-policy.js";
export {
  isSafeLiteral,
  type PiiShape,
  piiShapeOf,
  queryParams,
  toUrlShape,
} from "./value-shapes.js";
export {
  type CapturedElementSelections,
  type CaptureSelectionsOptions,
  type CaptureSelectionsResult,
  captureSelections,
  classifyPlayback,
  type ReplayedElementSelections,
  type ReplayedSelection,
  type ReplaySelectionsOptions,
  type ReplaySelectionsResult,
  replaySelections,
  ruleCanAffect,
  selectionShape,
  VERIFY_LIMITS,
  type VerifyConfig,
  type VerifyPartialKind,
  type VerifySelection,
  type VerifySelectionShape,
  type VerifyVerdict,
} from "./verify-in-frame.js";

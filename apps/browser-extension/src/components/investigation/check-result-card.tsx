/**
 * The result of a check pack (an item not visible, the widget itself, the
 * logs, an item's element or the page's element selection),
 * from `run_diagnosis` or from a turn the agent answered without the model:
 * the verdict, each cause with its evidence, fix and KB card, the next check,
 * the checks in the card's order, and what the files cannot decide. Rule
 * names and file facts only; no raw conditions or URLs.
 */

import {
  type KbAptyVersion,
  kbCardUrl,
  type VersionNote,
  whoFixes,
} from "@apty/agent-core";
import type {
  Cause,
  DiagnosisResult,
  GateResult,
  GateStatus,
  RuleId,
  VerdictStatus,
} from "@apty/browser-runtime";
import { ASK_DAPTY_RETRY_PACK } from "@apty/browser-runtime/apty/ask-dapty/case";
import {
  caseSupportText,
  checklistSupportText,
  supportClean,
} from "@apty/browser-runtime/apty/case-run/support-copy";
import { recordDaptyChat } from "@apty/browser-runtime/apty/dapty-page-capture";
import type {
  DaptyRow,
  DaptySummary,
  ItemRule,
} from "@apty/browser-runtime/apty/diagnosis/types";
import {
  kbVersionForHost,
  kbVersionFromEvidence,
} from "@apty/browser-runtime/kb/kb-version";
import { IssueMark, type MarkIssue } from "@apty/ui/components/case-run";
import {
  ChatContext,
  DefaultToolDisplay,
  useTurn,
} from "@apty/ui/components/chatbot";
import { StatusBadge, type StatusTone } from "@apty/ui/components/ui/badge";
import { Button } from "@apty/ui/components/ui/button";
import { useTranslation } from "@apty/ui/i18n/context";
import type { TranslationKey } from "@apty/ui/i18n/types";
import { cn } from "@apty/ui/lib/utils";
import type { ToolDisplaySlotProps } from "@apty/ui/types";
import {
  CircleCheckIcon,
  CircleHelpIcon,
  CircleXIcon,
  ExternalLinkIcon,
  InfoIcon,
  type LucideIcon,
} from "lucide-react";
import { useContext, useState } from "react";
import { caseRecorder } from "../../services/cases";
import { SupportBundleButton } from "../cases/support-bundle-button";
import { AnswerFooter, CopyAnswerMenu } from "./answer-footer";
import { CaseRunSection } from "./case-run-section";
import { ClientVersionAccess } from "./client-version-access";
import { DaptyEvidenceExport } from "./dapty-evidence-export";
import { GetEvidence } from "./get-evidence";
import { AlsoHandoff } from "./guide-display";
import { useActiveSiteHost, useKbVersionsTick } from "./kb-version-control";
import { useMarkIssue } from "./use-mark-issue";
import { VerdictFeedback, verdictKeysOf } from "./verdict-feedback";

const PACKS = new Set([
  "content-not-visible",
  "widget-not-visible",
  "logs-and-errors",
  "element-not-found",
  "page-readiness",
  "dapty-conversation",
]);

export function isDiagnosisResult(value: unknown): value is DiagnosisResult {
  const candidate = value as Partial<DiagnosisResult> | null;
  return (
    typeof candidate === "object" &&
    candidate !== null &&
    PACKS.has(String(candidate.packId)) &&
    Array.isArray(candidate.gates) &&
    typeof candidate.verdict?.status === "string"
  );
}

const VERDICT_TONE: Record<VerdictStatus, StatusTone> = {
  cause_found: "danger",
  candidates: "warning",
  no_cause_in_data: "neutral",
  no_data: "warning",
  out_of_scope: "neutral",
};

const GATE_ICON: Record<GateStatus, { Icon: LucideIcon; className: string }> = {
  pass: { Icon: CircleCheckIcon, className: "text-success" },
  fail: { Icon: CircleXIcon, className: "text-destructive" },
  unknown: { Icon: CircleHelpIcon, className: "text-warning" },
  info: { Icon: InfoIcon, className: "text-muted-foreground" },
};

interface CauseKeys {
  summary: TranslationKey;
  fix: TranslationKey;
  /** Other wording for the same rule, chosen by the cause's `variant` param. */
  variants?: Record<string, { summary: TranslationKey; fix: TranslationKey }>;
}

const CAUSE_TEXT: Partial<Record<RuleId, CauseKeys>> = {
  "W4X-01": {
    summary: "checkPack.rule.W4X-01.summary",
    fix: "checkPack.rule.W4X-01.fix",
    variants: {
      empty: {
        summary: "checkPack.rule.W4X-01-empty.summary",
        fix: "checkPack.rule.W4X-01-empty.fix",
      },
    },
  },
  "W4X-02": {
    summary: "checkPack.rule.W4X-02.summary",
    fix: "checkPack.rule.W4X-02.fix",
  },
  "W4X-03": {
    summary: "checkPack.rule.W4X-03.summary",
    fix: "checkPack.rule.W4X-03.fix",
  },
  "W4X-04": {
    summary: "checkPack.rule.W4X-04.summary",
    fix: "checkPack.rule.W4X-04.fix",
    variants: {
      pulse: {
        summary: "checkPack.rule.W4X-04-pulse.summary",
        fix: "checkPack.rule.W4X-04-pulse.fix",
      },
    },
  },
  "W4X-05": {
    summary: "checkPack.rule.W4X-05-nobody.summary",
    fix: "checkPack.rule.W4X-05-nobody.fix",
    variants: {
      display: {
        summary: "checkPack.rule.W4X-05-display.summary",
        fix: "checkPack.rule.W4X-05-display.fix",
      },
    },
  },
  "W4X-06": {
    summary: "checkPack.rule.W4X-06.summary",
    fix: "checkPack.rule.W4X-06.fix",
  },
  "C4X-01": {
    summary: "checkPack.rule.C4X-01.summary",
    fix: "checkPack.rule.C4X-01.fix",
  },
  "C4X-02": {
    summary: "checkPack.rule.C4X-02.summary",
    fix: "checkPack.rule.C4X-02.fix",
  },
  "C4X-03": {
    summary: "checkPack.rule.C4X-03.summary",
    fix: "checkPack.rule.C4X-03.fix",
  },
  "C4X-06": {
    summary: "checkPack.rule.C4X-06.summary",
    fix: "checkPack.rule.C4X-06.fix",
    variants: {
      notList: {
        summary: "checkPack.rule.C4X-06-notList.summary",
        fix: "checkPack.rule.C4X-06-notList.fix",
      },
    },
  },
  "CNV-02": {
    summary: "checkPack.rule.CNV-02.summary",
    fix: "checkPack.rule.CNV-02.fix",
    variants: {
      none: {
        summary: "checkPack.rule.CNV-02-none.summary",
        fix: "checkPack.rule.CNV-02-none.fix",
      },
    },
  },
  "CNV-03": {
    summary: "checkPack.rule.CNV-03.summary",
    fix: "checkPack.rule.CNV-03.fix",
  },
  "CNV-04": {
    summary: "checkPack.rule.CNV-04.summary",
    fix: "checkPack.rule.CNV-04.fix",
  },
  "CNV-05": {
    summary: "checkPack.rule.CNV-05.summary",
    fix: "checkPack.rule.CNV-05.fix",
  },
  "CNV-09": {
    summary: "checkPack.rule.CNV-09.summary",
    fix: "checkPack.rule.CNV-09.fix",
  },
  "CNV-12": {
    summary: "checkPack.rule.CNV-12.summary",
    fix: "checkPack.rule.CNV-12.fix",
    variants: {
      missing: {
        summary: "checkPack.rule.CNV-12-missing.summary",
        fix: "checkPack.rule.CNV-12-missing.fix",
      },
      hide: {
        summary: "checkPack.rule.CNV-12-hide.summary",
        fix: "checkPack.rule.CNV-12-hide.fix",
      },
    },
  },
  "WNV-00": {
    summary: "checkPack.rule.WNV-00.summary",
    fix: "checkPack.rule.WNV-00.fix",
  },
  "WNV-06": {
    summary: "checkPack.rule.WNV-06.summary",
    fix: "checkPack.rule.WNV-06.fix",
  },
  "SCH-01": {
    summary: "checkPack.rule.SCH-01.summary",
    fix: "checkPack.rule.SCH-01.fix",
  },
  "SCH-02": {
    summary: "checkPack.rule.SCH-02.summary",
    fix: "checkPack.rule.SCH-02.fix",
  },
  "SCH-03": {
    summary: "checkPack.rule.SCH-03.summary",
    fix: "checkPack.rule.SCH-03.fix",
  },
  "SCH-04": {
    summary: "checkPack.rule.SCH-04.summary",
    fix: "checkPack.rule.SCH-04.fix",
  },
  "ST5-01": {
    summary: "checkPack.rule.ST5-01.summary",
    fix: "checkPack.rule.ST5-01.fix",
  },
  "ST5-02": {
    summary: "checkPack.rule.ST5-02.summary",
    fix: "checkPack.rule.ST5-02.fix",
    variants: {
      missing: {
        summary: "checkPack.rule.ST5-02-missing.summary",
        fix: "checkPack.rule.ST5-02-missing.fix",
      },
    },
  },
  "LC5-01": {
    summary: "checkPack.rule.LC5-01.summary",
    fix: "checkPack.rule.LC5-01.fix",
    variants: {
      rulesFalse: {
        summary: "checkPack.rule.LC5-01-rulesFalse.summary",
        fix: "checkPack.rule.LC5-01-rulesFalse.fix",
      },
    },
  },
  "LC5-02": {
    summary: "checkPack.rule.LC5-02.summary",
    fix: "checkPack.rule.LC5-02.fix",
    variants: {
      notWorkflow: {
        summary: "checkPack.rule.LC5-02-notWorkflow.summary",
        fix: "checkPack.rule.LC5-02-notWorkflow.fix",
      },
    },
  },
  "AT5-02": {
    summary: "checkPack.rule.AT5-02.summary",
    fix: "checkPack.rule.AT5-02.fix",
  },
  "AT5-03": {
    summary: "checkPack.rule.AT5-03.summary",
    fix: "checkPack.rule.AT5-03.fix",
  },
  "ST5-09": {
    summary: "checkPack.rule.ST5-09.summary",
    fix: "checkPack.rule.ST5-09.fix",
  },
  "ST5-10": {
    summary: "checkPack.rule.ST5-10.summary",
    fix: "checkPack.rule.ST5-10.fix",
  },
  "LI5-01": {
    summary: "checkPack.rule.LI5-01.summary",
    fix: "checkPack.rule.LI5-01.fix",
  },
  "LD5-01": {
    summary: "checkPack.rule.LD5-01.summary",
    fix: "checkPack.rule.LD5-01.fix",
  },
  "LD5-03": {
    summary: "checkPack.rule.LD5-03.summary",
    fix: "checkPack.rule.LD5-03.fix",
    variants: {
      missing: {
        summary: "checkPack.rule.LD5-03-missing.summary",
        fix: "checkPack.rule.LD5-03-missing.fix",
      },
      strings: {
        summary: "checkPack.rule.LD5-03-strings.summary",
        fix: "checkPack.rule.LD5-03-strings.fix",
      },
    },
  },
  "LD5-C-8": {
    summary: "checkPack.rule.LD5-C-8.summary",
    fix: "checkPack.rule.LD5-C-8.fix",
    variants: {
      two: {
        summary: "checkPack.rule.LD5-C-8-two.summary",
        fix: "checkPack.rule.LD5-C-8-two.fix",
      },
      twoInjected: {
        summary: "checkPack.rule.LD5-C-8-twoInjected.summary",
        fix: "checkPack.rule.LD5-C-8-twoInjected.fix",
      },
      notListed: {
        summary: "checkPack.rule.LD5-C-8-notListed.summary",
        fix: "checkPack.rule.LD5-C-8-notListed.fix",
      },
    },
  },
  "LD5-C-9": {
    summary: "checkPack.rule.LD5-C-9.summary",
    fix: "checkPack.rule.LD5-C-9.fix",
  },
  "LD5-C-1": {
    summary: "checkPack.rule.LD5-C-1.summary",
    fix: "checkPack.rule.LD5-C-1.fix",
  },
  "LD5-02": {
    summary: "checkPack.rule.LD5-02.summary",
    fix: "checkPack.rule.LD5-02.fix",
  },
  "AT5-01": {
    summary: "checkPack.rule.AT5-01.summary",
    fix: "checkPack.rule.AT5-01.fix",
    variants: {
      unused: {
        summary: "checkPack.rule.AT5-01-unused.summary",
        fix: "checkPack.rule.AT5-01-unused.fix",
      },
    },
  },
  "CNV-07": {
    summary: "checkPack.rule.CNV-07.summary",
    fix: "checkPack.rule.CNV-07.fix",
  },
  "CNV-08": {
    summary: "checkPack.rule.CNV-08.summary",
    fix: "checkPack.rule.CNV-08.fix",
  },
  "CNV-13": {
    summary: "checkPack.rule.CNV-13.summary",
    fix: "checkPack.rule.CNV-13.fix",
  },
  "WNV-01": {
    summary: "checkPack.rule.WNV-01.summary",
    fix: "checkPack.rule.WNV-01.fix",
  },
  "WNV-02": {
    summary: "checkPack.rule.WNV-02.summary",
    fix: "checkPack.rule.WNV-02.fix",
  },
  "WNV-03": {
    summary: "checkPack.rule.WNV-03.summary",
    fix: "checkPack.rule.WNV-03.fix",
  },
  "WNV-07": {
    summary: "checkPack.rule.WNV-07.summary",
    fix: "checkPack.rule.WNV-07.fix",
    variants: {
      noneChosen: {
        summary: "checkPack.rule.WNV-07-noneChosen.summary",
        fix: "checkPack.rule.WNV-07-noneChosen.fix",
      },
      displayNone: {
        summary: "checkPack.rule.WNV-07-displayNone.summary",
        fix: "checkPack.rule.WNV-07-displayNone.fix",
      },
      envDisplayNone: {
        summary: "checkPack.rule.WNV-07-envDisplayNone.summary",
        fix: "checkPack.rule.WNV-07-envDisplayNone.fix",
      },
      envNoneChosen: {
        summary: "checkPack.rule.WNV-07-envNoneChosen.summary",
        fix: "checkPack.rule.WNV-07-envNoneChosen.fix",
      },
      envNoActiveSegment: {
        summary: "checkPack.rule.WNV-07-envNoActiveSegment.summary",
        fix: "checkPack.rule.WNV-07-envNoActiveSegment.fix",
      },
      envNoSetting: {
        summary: "checkPack.rule.WNV-07-envNoSetting.summary",
        fix: "checkPack.rule.WNV-07-envNoSetting.fix",
      },
    },
  },
  "LOG-01": {
    summary: "checkPack.rule.LOG-01.summary",
    fix: "checkPack.rule.LOG-01.fix",
  },
  "LOG-02": {
    summary: "checkPack.rule.LOG-02.summary",
    fix: "checkPack.rule.LOG-02.fix",
  },
  "LOG-03a": {
    summary: "checkPack.rule.LOG-03a.summary",
    fix: "checkPack.rule.LOG-03a.fix",
  },
  "LOG-03b": {
    summary: "checkPack.rule.LOG-03b.summary",
    fix: "checkPack.rule.LOG-03b.fix",
  },
  "LOG-04": {
    summary: "checkPack.rule.LOG-04.summary",
    fix: "checkPack.rule.LOG-04.fix",
    variants: {
      "4x": {
        summary: "checkPack.rule.LOG-04-4x.summary",
        fix: "checkPack.rule.LOG-04-4x.fix",
      },
    },
  },
  "LOG-05": {
    summary: "checkPack.rule.LOG-05.summary",
    fix: "checkPack.rule.LOG-05.fix",
  },
  "LOG-06": {
    summary: "checkPack.rule.LOG-06.summary",
    fix: "checkPack.rule.LOG-06.fix",
  },
  "LOG-08": {
    summary: "checkPack.rule.LOG-08.summary",
    fix: "checkPack.rule.LOG-08.fix",
  },
  "LOG-09": {
    summary: "checkPack.rule.LOG-09.summary",
    fix: "checkPack.rule.LOG-09.fix",
  },
  "LOG-10": {
    summary: "checkPack.rule.LOG-10.summary",
    fix: "checkPack.rule.LOG-10.fix",
  },
  "LOG-11": {
    summary: "checkPack.rule.LOG-11.summary",
    fix: "checkPack.rule.LOG-11.fix",
  },
  "LOG-12": {
    summary: "checkPack.rule.LOG-12.summary",
    fix: "checkPack.rule.LOG-12.fix",
  },
  "LOG-13": {
    summary: "checkPack.rule.LOG-13.summary",
    fix: "checkPack.rule.LOG-13.fix",
  },
  "LOG-14": {
    summary: "checkPack.rule.LOG-14.summary",
    fix: "checkPack.rule.LOG-14.fix",
  },
  "LOG-15": {
    summary: "checkPack.rule.LOG-15.summary",
    fix: "checkPack.rule.LOG-15.fix",
  },
  "LOG-16": {
    summary: "checkPack.rule.LOG-16.summary",
    fix: "checkPack.rule.LOG-16.fix",
  },
  "LOG-17": {
    summary: "checkPack.rule.LOG-17.summary",
    fix: "checkPack.rule.LOG-17.fix",
  },
  "LOG-18": {
    summary: "checkPack.rule.LOG-18.summary",
    fix: "checkPack.rule.LOG-18.fix",
  },
  "LOG-19": {
    summary: "checkPack.rule.LOG-19.summary",
    fix: "checkPack.rule.LOG-19.fix",
  },
  "LOG-20": {
    summary: "checkPack.rule.LOG-20.summary",
    fix: "checkPack.rule.LOG-20.fix",
  },
  "LOG-21": {
    summary: "checkPack.rule.LOG-21.summary",
    fix: "checkPack.rule.LOG-21.fix",
  },
  "SEL-02": {
    summary: "checkPack.rule.SEL-02.summary",
    fix: "checkPack.rule.SEL-02.fix",
  },
  "SEL-04": {
    summary: "checkPack.rule.SEL-04.summary",
    fix: "checkPack.rule.SEL-04.fix",
  },
  "SEL-05": {
    summary: "checkPack.rule.SEL-05.summary",
    fix: "checkPack.rule.SEL-05.fix",
  },
  "SEL-06": {
    summary: "checkPack.rule.SEL-06.summary",
    fix: "checkPack.rule.SEL-06.fix",
    variants: {
      hostChain: {
        summary: "checkPack.rule.SEL-06-hostChain.summary",
        fix: "checkPack.rule.SEL-06-hostChain.fix",
      },
    },
  },
  "SEL-07": {
    summary: "checkPack.rule.SEL-07.summary",
    fix: "checkPack.rule.SEL-07.fix",
  },
  "SEL-08": {
    summary: "checkPack.rule.SEL-08.summary",
    fix: "checkPack.rule.SEL-08.fix",
  },
  "SEL-09": {
    summary: "checkPack.rule.SEL-09.summary",
    fix: "checkPack.rule.SEL-09.fix",
  },
  "SEL-10": {
    summary: "checkPack.rule.SEL-10.summary",
    fix: "checkPack.rule.SEL-10.fix",
    variants: {
      autoScrollOff: {
        summary: "checkPack.rule.SEL-10-autoScrollOff.summary",
        fix: "checkPack.rule.SEL-10-autoScrollOff.fix",
      },
    },
  },
  "SEL-11": {
    summary: "checkPack.rule.SEL-11.summary",
    fix: "checkPack.rule.SEL-11.fix",
  },
  "SEL-12": {
    summary: "checkPack.rule.SEL-12.summary",
    fix: "checkPack.rule.SEL-12.fix",
    variants: {
      otherFrame: {
        summary: "checkPack.rule.SEL-12-otherFrame.summary",
        fix: "checkPack.rule.SEL-12-otherFrame.fix",
      },
    },
  },
  "SEL-13": {
    summary: "checkPack.rule.SEL-13.summary",
    fix: "checkPack.rule.SEL-13.fix",
    variants: {
      renamed: {
        summary: "checkPack.rule.SEL-13-renamed.summary",
        fix: "checkPack.rule.SEL-13-renamed.fix",
      },
    },
  },
  "SEL-15": {
    summary: "checkPack.rule.SEL-15.summary",
    fix: "checkPack.rule.SEL-15.fix",
    variants: {
      behindClosed: {
        summary: "checkPack.rule.SEL-15-behindClosed.summary",
        fix: "checkPack.rule.SEL-15-behindClosed.fix",
      },
    },
  },
  "SEL-16": {
    summary: "checkPack.rule.SEL-16.summary",
    fix: "checkPack.rule.SEL-16.fix",
  },
  "SEL-17": {
    summary: "checkPack.rule.SEL-17.summary",
    fix: "checkPack.rule.SEL-17.fix",
    variants: {
      workflow: {
        summary: "checkPack.rule.SEL-17-workflow.summary",
        fix: "checkPack.rule.SEL-17-workflow.fix",
      },
    },
  },
  "SEL-18": {
    summary: "checkPack.rule.SEL-18.summary",
    fix: "checkPack.rule.SEL-18.fix",
  },
  "DOM-01": {
    summary: "checkPack.rule.DOM-01.summary",
    fix: "checkPack.rule.DOM-01.fix",
  },
  "DOM-03": {
    summary: "checkPack.rule.DOM-03.summary",
    fix: "checkPack.rule.DOM-03.fix",
  },
  "DOM-04": {
    summary: "checkPack.rule.DOM-04.summary",
    fix: "checkPack.rule.DOM-04.fix",
  },
  "DOM-05": {
    summary: "checkPack.rule.DOM-05.summary",
    fix: "checkPack.rule.DOM-05.fix",
  },
  "DOM-06": {
    summary: "checkPack.rule.DOM-06.summary",
    fix: "checkPack.rule.DOM-06.fix",
    variants: {
      ambiguous: {
        summary: "checkPack.rule.DOM-06-ambiguous.summary",
        fix: "checkPack.rule.DOM-06-ambiguous.fix",
      },
    },
  },
  "DOM-07": {
    summary: "checkPack.rule.DOM-07.summary",
    fix: "checkPack.rule.DOM-07.fix",
  },
  "DAP-01": {
    summary: "checkPack.rule.DAP-01.summary",
    fix: "checkPack.rule.DAP-01.fix",
    variants: {
      selfHosted: {
        summary: "checkPack.rule.DAP-01-selfHosted.summary",
        fix: "checkPack.rule.DAP-01-selfHosted.fix",
      },
    },
  },
  "DAP-02": {
    summary: "checkPack.rule.DAP-02.summary",
    fix: "checkPack.rule.DAP-02.fix",
  },
  "DAP-03": {
    summary: "checkPack.rule.DAP-03.summary",
    fix: "checkPack.rule.DAP-03.fix",
    variants: {
      panel: {
        summary: "checkPack.rule.DAP-03-panel.summary",
        fix: "checkPack.rule.DAP-03-panel.fix",
      },
      genericError: {
        summary: "checkPack.rule.DAP-03-genericError.summary",
        fix: "checkPack.rule.DAP-03-genericError.fix",
      },
    },
  },
  "DAP-04": {
    summary: "checkPack.rule.DAP-04.summary",
    fix: "checkPack.rule.DAP-04.fix",
    variants: {
      noScheme: {
        summary: "checkPack.rule.DAP-04-noScheme.summary",
        fix: "checkPack.rule.DAP-04.fix",
      },
    },
  },
  "DAP-05": {
    summary: "checkPack.rule.DAP-05.summary",
    fix: "checkPack.rule.DAP-05.fix",
  },
  "DAP-06": {
    summary: "checkPack.rule.DAP-06.summary",
    fix: "checkPack.rule.DAP-06.fix",
  },
};

type Translate = ReturnType<typeof useTranslation>["t"];

/** `t` that names a language by its code, in the reader's language. */
function useCheckText(): Translate {
  const { t, language } = useTranslation();
  return (key, rawParams) => {
    // Why something could not be read: English keeps the Client's own
    // words, another language names the failure by its code.
    const params =
      typeof rawParams?.failure === "string"
        ? {
            ...rawParams,
            failureText:
              language === "en" && typeof rawParams.message === "string"
                ? rawParams.message
                : t(
                    FAILURE_KEY[rawParams.failure] ?? "checkPack.failure.other",
                  ),
          }
        : rawParams;
    if (typeof params?.code !== "string") return t(key, params);
    let name: string | undefined;
    try {
      name = new Intl.DisplayNames([language], { type: "language" }).of(
        params.code,
      );
    } catch {
      name = undefined;
    }
    return t(key, name ? { ...params, language: name } : params);
  };
}

const PART_KEY: Record<string, TranslationKey> = {
  own: "checkPack.part.own",
  disabled: "checkPack.part.disabled",
  step: "checkPack.part.step",
  start: "checkPack.part.start",
};

/** Which reader a log line came from, by the logs check's `source` param. */
const SOURCE_KEY: Record<string, TranslationKey> = {
  client: "checkPack.where.client",
  page: "checkPack.where.page",
};

/** Why something could not be read, by its failure code, so no English message reaches another language. */
const FAILURE_KEY: Record<string, TranslationKey> = {
  not_configured: "checkPack.failure.not_configured",
  no_receiver: "checkPack.failure.no_receiver",
  no_response: "checkPack.failure.no_response",
  timeout: "checkPack.failure.timeout",
  send_failed: "checkPack.failure.send_failed",
  malformed_response: "checkPack.failure.malformed_response",
  unreachable: "checkPack.failure.unreachable",
  no_page: "checkPack.failure.no_page",
  audit_error: "checkPack.failure.audit_error",
  no_frame_answered: "checkPack.failure.no_frame_answered",
  no_tab: "checkPack.failure.no_tab",
  no_apty_on_page: "checkPack.failure.no_apty_on_page",
  page_restricted: "checkPack.failure.page_restricted",
  page_blocked: "checkPack.failure.page_blocked",
  page_error: "checkPack.failure.page_error",
  page_unreadable: "checkPack.failure.page_unreadable",
  content_host_not_allowed: "checkPack.failure.content_host_not_allowed",
  apty_files_unread: "checkPack.failure.apty_files_unread",
};

/**
 * Names where on the item an element sits ("Step 2") or which reader a line
 * came from, for the strings that start with it.
 */
function withWhere(t: Translate, params: GateResult["params"]) {
  const part = PART_KEY[String(params.part)];
  const source = SOURCE_KEY[String(params.source)];
  return {
    ...params,
    ...(part
      ? { where: t(part, { n: params.n ?? 1 }) }
      : source
        ? { where: t(source) }
        : {}),
  };
}

/** The selector check's evidence lines start with where the element sits, in English (`element-not-found.ts` `where`). */
const EVIDENCE_WHERE =
  /^(Its element|Disabled element (\d+)|Step (\d+)|The start step \(step (\d+)\)):/;

function evidenceLine(t: Translate, line: string): string {
  const match = EVIDENCE_WHERE.exec(line);
  if (!match) return line;
  const [, label, disabled, step, start] = match;
  const key = disabled
    ? PART_KEY.disabled
    : step
      ? PART_KEY.step
      : start
        ? PART_KEY.start
        : PART_KEY.own;
  if (!key || !label) return line;
  return `${t(key, { n: Number(disabled ?? step ?? start ?? 1) })}:${line.slice(label.length + 1)}`;
}

function gateText(t: Translate, gate: GateResult): string {
  return t(`checkPack.reason.${gate.reason}`, withWhere(t, gate.params));
}

function headline(t: Translate, result: DiagnosisResult, kind: string) {
  const { verdict, gates, scan } = result;
  const first = verdict.causes[0];
  if (first) return causeText(t, first, kind).summary;
  if (result.rulesAsked && result.itemRules) {
    return t("checkPack.summary.rulesListed");
  }
  if (scan) {
    return t(
      scan.segmentsUnread
        ? "checkPack.scanSummaryNoSegments"
        : "checkPack.scanSummary",
      {
        blocked: scan.rows.filter((r) => r.blockers.length > 0).length,
        total: scan.total,
      },
    );
  }
  const several = gates.find((g) => g.reason === "severalMatch");
  if (several) return gateText(t, several);
  const paused = gates.find((g) => g.reason === "rulePaused");
  if (paused && verdict.status !== "candidates") return gateText(t, paused);
  if (verdict.status === "candidates") return t("checkPack.summary.candidates");
  if (verdict.status === "no_cause_in_data") {
    return t("checkPack.summary.no_cause_in_data");
  }
  const failed = gates.find((g) => g.status === "fail");
  if (verdict.status === "no_data") {
    return failed
      ? t("checkPack.summary.no_data", { reason: gateText(t, failed) })
      : t("checkPack.summary.noDataBare");
  }
  return failed ? gateText(t, failed) : t("checkPack.summary.out_of_scope");
}

function causeText(t: Translate, cause: Cause, kind: string) {
  const ruleKeys = cause.asWritten ? undefined : CAUSE_TEXT[cause.ruleId];
  const variant = cause.params.variant;
  const keys =
    (typeof variant === "string" ? ruleKeys?.variants?.[variant] : undefined) ??
    ruleKeys;
  const params = { ...withWhere(t, cause.params), kind };
  return keys
    ? { summary: t(keys.summary, params), fix: t(keys.fix, params) }
    : { summary: cause.summary, fix: cause.fix };
}

/**
 * K29, D4: a verdict's source line and action row, as a KB answer's: "From
 * a check · 5.x", its (i) holding where the rules come from and the
 * version the check's files showed, and the ⋯ menu with Prepare support
 * bundle and the card.
 */
function VerdictFooter({
  result,
  copyBody,
  sessionId,
}: {
  result: DiagnosisResult;
  copyBody: string;
  sessionId: string | null;
}) {
  const t = useCheckText();
  const host = useActiveSiteHost();
  useKbVersionsTick();
  const url = kbCardUrl(result.cardPageId ?? "", {
    aptyVersion: result.aptyVersion,
  });
  const turnVersion = useTurn()?.decision?.version;
  // A case knows its version even when its pack (logs, page) sets none.
  const caseVersion = result.caseRun?.version;
  const version =
    result.aptyVersion ??
    (caseVersion && caseVersion !== "unknown" ? caseVersion : undefined) ??
    (turnVersion && turnVersion !== "unknown"
      ? turnVersion
      : kbVersionForHost(host));
  const provenance = result.cardPageId
    ? t(
        result.verdict.status === "no_cause_in_data"
          ? "checkPack.provenanceNoCause"
          : "checkPack.provenance",
        { source: result.verifiedOn },
      )
    : t("checkPack.provenanceDapty");
  return (
    <AnswerFooter
      copyBody={copyBody}
      whyRoute="check"
      source={[
        t("checkPack.fromCheck"),
        ...(version && version !== "unknown" ? [version] : []),
      ].join(" · ")}
      about={[
        provenance,
        ...(result.cardPageId
          ? [`${t("checkPack.card")} ${result.cardPageId}`]
          : []),
        ...(kbVersionFromEvidence(host)
          ? [
              t("answerFooter.versionFromCheck", {
                version: kbVersionForHost(host),
              }),
            ]
          : []),
      ]}
      {...(result.cardPageId ? { openUrl: url } : {})}
      bundle={{
        result,
        loadRecord: async () =>
          sessionId
            ? caseRecorder().current(sessionId, result.siteKey)
            : undefined,
      }}
    />
  );
}

function KbCardLink({
  pageId,
  aptyVersion,
}: {
  pageId: string;
  aptyVersion?: KbAptyVersion;
}) {
  const { t } = useTranslation();
  return (
    <a
      href={kbCardUrl(pageId, { aptyVersion })}
      target="_blank"
      rel="noopener noreferrer"
      className="inline-flex items-center gap-1 text-xs text-primary underline-offset-2 hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
    >
      {t("checkPack.card")} {pageId}
      <ExternalLinkIcon aria-hidden="true" className="size-3" />
    </a>
  );
}

function CauseItem({
  cause,
  kind,
  aptyVersion,
  onMark,
}: {
  cause: Cause;
  kind: string;
  aptyVersion?: KbAptyVersion;
  /** WP13: only a found cause takes "Was this right?". */
  onMark?: MarkIssue;
}) {
  const t = useCheckText();
  const text = causeText(t, cause, kind);
  const who = whoFixes(cause.fix);
  return (
    <li className="space-y-1.5 rounded-md border border-border bg-card p-2.5">
      <p className="text-sm font-medium text-foreground">{text.summary}</p>
      <p className="text-sm text-foreground">
        <span className="font-medium">{t("checkPack.fix")}: </span>
        {text.fix}
      </p>
      {who && (
        <p className="text-xs text-muted-foreground">
          {t("caseResult.who", { who: t(`caseResult.fixer.${who}`) })}
        </p>
      )}
      {cause.evidence.length > 0 && (
        <div>
          <p className="text-xs text-muted-foreground">
            {t("checkPack.evidence")}
          </p>
          <ul className="space-y-0.5">
            {cause.evidence.map((line) => (
              <li
                key={line}
                className="break-all font-mono text-xs text-foreground"
              >
                {evidenceLine(t, line)}
              </li>
            ))}
          </ul>
        </div>
      )}
      <p className="flex flex-wrap items-center gap-x-2 text-xs text-muted-foreground">
        <span>{t("checkPack.ruleLabel", { ruleId: cause.ruleId })}</span>
        {cause.cardPageId && (
          <KbCardLink pageId={cause.cardPageId} aptyVersion={aptyVersion} />
        )}
      </p>
      {onMark && <IssueMark ruleId={cause.ruleId} onMark={onMark} />}
    </li>
  );
}

function GateRow({ gate }: { gate: GateResult }) {
  const t = useCheckText();
  const { Icon, className } = GATE_ICON[gate.status];
  return (
    <li className="flex items-start gap-2 py-1">
      <Icon aria-hidden="true" className={cn("mt-0.5 size-4", className)} />
      <span className="min-w-0 break-words text-sm">
        <span className="font-medium text-foreground">
          {t(`checkPack.gate.${gate.id}`)}
        </span>
        <span className="sr-only">
          {" "}
          ({t(`checkPack.gateStatus.${gate.status}`)})
        </span>
        <span className="text-muted-foreground"> {gateText(t, gate)}</span>
        {gate.source && (
          <span className="text-xs text-muted-foreground">
            {" "}
            ({t(`checkPack.source.${gate.source}`)})
          </span>
        )}
      </span>
    </li>
  );
}

const ROW_TONE: Record<DaptyRow["status"], string> = {
  launches: "text-success",
  rule: "text-warning",
  missing: "text-destructive",
  ambiguous: "text-warning",
  unchecked: "text-muted-foreground",
};

/** How long a recording of the page's Ask Dapty chat runs: one question and its answer. */
const RECORD_MS = 120_000;

/**
 * In Injected mode the page's chat request is captured all the time, but
 * its answer only while the tab is recorded (with the debugger), so the SE
 * records the next chat and asks again.
 */
function RecordDaptyChat() {
  const t = useCheckText();
  const [state, setState] = useState<"idle" | "recording" | "failed">("idle");
  const record = async () => {
    try {
      const [tab] = await chrome.tabs.query({
        active: true,
        currentWindow: true,
      });
      if (typeof tab?.id !== "number") throw new Error("no tab");
      const started = await recordDaptyChat(tab.id, { maxMs: RECORD_MS });
      setState(started.ok ? "recording" : "failed");
    } catch {
      setState("failed");
    }
  };
  return (
    <div className="space-y-1" aria-live="polite">
      <Button
        variant="secondary"
        size="sm"
        disabled={state === "recording"}
        onClick={() => void record()}
      >
        {t("checkPack.daptyRecord")}
      </Button>
      {state !== "idle" && (
        <p className="text-xs text-muted-foreground">
          {t(
            state === "recording"
              ? "checkPack.daptyRecording"
              : "checkPack.daptyRecordFailed",
          )}
        </p>
      )}
    </div>
  );
}

/**
 * A widget or content check that read no file: the page's capture or a HAR
 * can supply them (K15), also when Apty's content CDN was tried and gave
 * none (K27, E8).
 */
function needsFiles(result: DiagnosisResult): boolean {
  const next = result.verdict.nextCheck;
  if (next === "evidence4x" || next === "flagsUnread4x") return true;
  return (
    (result.packId === "widget-not-visible" ||
      result.packId === "content-not-visible") &&
    result.verdict.status === "no_data" &&
    !result.filesFromCapture &&
    !(result.filesFromCdn && result.files.some((f) => f.status === "ok"))
  );
}

/** The Ask Dapty conversation: what each suggestion would do on a click, and the user's last question. */
function DaptySection({
  dapty,
  canRecord,
}: {
  dapty: DaptySummary;
  canRecord: boolean;
}) {
  const t = useCheckText();
  return (
    <div className="space-y-2">
      {canRecord && <RecordDaptyChat />}
      <p className="text-xs text-muted-foreground">
        {t(`checkPack.daptySource.${dapty.source}`, { turns: dapty.turns })}
      </p>
      {dapty.lastQuestion && (
        <details className="rounded-md border border-border px-2.5 py-1.5">
          <summary className="cursor-pointer text-sm font-medium text-foreground">
            {t("checkPack.daptyQuestion")}
          </summary>
          <p className="mt-1 whitespace-pre-wrap break-words text-sm text-foreground">
            {dapty.lastQuestion}
          </p>
        </details>
      )}
      {dapty.suggestions.length > 0 && (
        <div className="space-y-1">
          <h4 className="text-xs font-medium text-muted-foreground">
            {t("checkPack.daptySuggestions")}
          </h4>
          <ul className="divide-y divide-border rounded-md border border-border">
            {dapty.suggestions.map((row, index) => (
              <li
                // Two suggestions can share a name; the order is the reply's.
                key={`${row.sourceId ?? row.name}-${index}`}
                className="flex flex-wrap justify-between gap-x-3 px-2.5 py-1.5 text-sm"
              >
                <span className="font-medium text-foreground">{row.name}</span>
                <span className={ROW_TONE[row.status]}>
                  {t(`checkPack.daptyRow.${row.status}`, {
                    rule: row.rule ?? "",
                  })}
                  {row.listHidden && (
                    <span className="text-muted-foreground">
                      {" "}
                      {t("checkPack.daptyListHidden")}
                    </span>
                  )}
                </span>
              </li>
            ))}
          </ul>
          {dapty.namesOnly && (
            <p className="text-xs text-muted-foreground">
              {t("checkPack.daptyNamesOnly")}
            </p>
          )}
        </div>
      )}
      {dapty.storedChatUnread && (
        <p className="text-xs text-muted-foreground">
          {t(`checkPack.daptyStoredChatUnread.${dapty.storedChatUnread}`)}
        </p>
      )}
    </div>
  );
}

/**
 * Ask Dapty's guidance (SE flow WP11 item 6): beside the result, never in
 * the issues list. Plain text: links and images in the reply are not rendered.
 */
export function AskDaptyGuidancePanel({
  askDapty,
  question,
}: {
  askDapty: NonNullable<DiagnosisResult["askDapty"]>;
  /** The case's question, which Retry asks again (owner A4). */
  question?: string | undefined;
}) {
  const t = useCheckText();
  const chat = useContext(ChatContext);
  const { guidance } = askDapty;
  if (!guidance) {
    const busy = chat?.status !== "idle" && chat?.status !== "error";
    return (
      <div className="flex flex-wrap items-center gap-2">
        <p
          className="text-xs text-muted-foreground"
          data-testid="ask-dapty-row"
        >
          {askDapty.label}
        </p>
        {askDapty.retry && chat && question && (
          <Button
            type="button"
            size="sm"
            variant="outline"
            disabled={busy}
            aria-label={t("checkPack.askDaptyRetry")}
            data-testid="ask-dapty-retry"
            onClick={() => {
              void chat.sendMessage(question, undefined, undefined, {
                runCheck: { packId: ASK_DAPTY_RETRY_PACK },
              });
            }}
          >
            {t("checkPack.askDaptyRetry")}
          </Button>
        )}
      </div>
    );
  }
  return (
    <section
      aria-label={t(
        askDapty.kind === "kb_answer"
          ? "checkPack.askDaptyGuidanceKb"
          : "checkPack.askDaptyGuidanceWeb",
      )}
      className="space-y-1 rounded-md border border-border px-2.5 py-1.5"
      data-testid="ask-dapty-guidance"
    >
      <h4 className="text-xs font-medium text-muted-foreground">
        {t(
          askDapty.kind === "kb_answer"
            ? "checkPack.askDaptyGuidanceKb"
            : "checkPack.askDaptyGuidanceWeb",
        )}
      </h4>
      <p className="whitespace-pre-wrap break-words text-sm text-foreground">
        {guidance.text}
      </p>
    </section>
  );
}

const EXCESS_TITLE = {
  shown: "checkPack.titleItemTooWide",
  often: "checkPack.titleItemTooOften",
  script: "checkPack.titleScriptAgain",
} as const;

/** The card's title names the symptom the SE reported, not always "not visible" (A-2). */
function workflowSymptomTitle(
  symptoms: readonly string[] | undefined,
  packId: string,
):
  | "checkPack.titleItemPlay"
  | "checkPack.titleItemStep"
  | "checkPack.titleItemLaunch"
  | "checkPack.titleItemAuto"
  | "checkPack.titleItemValidation"
  | (typeof PHASE3_TITLE)[number][1]["named"]
  | undefined {
  if (!symptoms) return undefined;
  const has = (s: string) => symptoms.includes(s);
  if (has("S-LAUNCH") && has("S-AUTO")) return "checkPack.titleItemPlay";
  if (has("S-STEP")) return "checkPack.titleItemStep";
  if (has("S-LAUNCH")) return "checkPack.titleItemLaunch";
  if (has("S-AUTO")) return "checkPack.titleItemAuto";
  // The element check's own title already names what it looked for.
  if (has("S-VALIDATION") && packId !== "element-not-found") {
    return "checkPack.titleItemValidation";
  }
  return PHASE3_TITLE.find(([s]) => has(s))?.[1].named;
}

/** Phase 3 symptoms whose item is not "not visible": a link, Saved, a reminder, the language, an onboarding task. */
const PHASE3_TITLE: ReadonlyArray<
  [
    string,
    {
      named:
        | "checkPack.titleItemLink"
        | "checkPack.titleItemSave"
        | "checkPack.titleItemRemind"
        | "checkPack.titleItemLocale"
        | "checkPack.titleItemOnboard"
        | "checkPack.titleLook"
        | "checkPack.titleLayer"
        | "checkPack.titleAdmin";
      unnamed:
        | "checkPack.titleLink"
        | "checkPack.titleSave"
        | "checkPack.titleRemind"
        | "checkPack.titleLocale"
        | "checkPack.titleOnboard"
        | "checkPack.titleLook"
        | "checkPack.titleLayer"
        | "checkPack.titleAdmin";
    },
  ]
> = [
  [
    "S-LINK",
    { named: "checkPack.titleItemLink", unnamed: "checkPack.titleLink" },
  ],
  [
    "S-SAVE",
    { named: "checkPack.titleItemSave", unnamed: "checkPack.titleSave" },
  ],
  [
    "S-REMIND",
    { named: "checkPack.titleItemRemind", unnamed: "checkPack.titleRemind" },
  ],
  [
    "S-LOCALE",
    { named: "checkPack.titleItemLocale", unnamed: "checkPack.titleLocale" },
  ],
  [
    "S-ONBOARD",
    { named: "checkPack.titleItemOnboard", unnamed: "checkPack.titleOnboard" },
  ],
  ["S-LOOK", { named: "checkPack.titleLook", unnamed: "checkPack.titleLook" }],
  [
    "S-LAYER",
    { named: "checkPack.titleLayer", unnamed: "checkPack.titleLayer" },
  ],
  [
    "S-ADMIN",
    { named: "checkPack.titleAdmin", unnamed: "checkPack.titleAdmin" },
  ],
];

/** The title of a case that names no item, for a Phase 3 symptom that is not "not visible". */
function unnamedSymptomTitle(symptoms: readonly string[] | undefined) {
  return PHASE3_TITLE.find(([s]) => symptoms?.includes(s))?.[1].unnamed;
}

/**
 * Owner C15 step 4: the feature asked about is not in this version. No
 * check ran, so the card holds no verdict, only what the version lacks and
 * the closest feature, which is NOT VERIFIED as the same.
 */
const RESULT_KEY = (result: ItemRule["result"]) =>
  result === true ? "true" : result === false ? "false" : "unknown";

/** A rule question's answer: each rule as published, each condition, and its result on this page. */
function ItemRulesSection({ itemRules }: { itemRules: readonly ItemRule[] }) {
  const { t } = useTranslation();
  return (
    <div className="space-y-1.5" data-testid="item-rules">
      <h4 className="text-xs font-medium text-muted-foreground">
        {t("checkPack.itemRules.title")}
      </h4>
      {itemRules.length === 0 ? (
        <p className="text-sm text-foreground">
          {t("checkPack.itemRules.none")}
        </p>
      ) : (
        <ul className="space-y-2">
          {itemRules.map((rule, index) => (
            <li
              key={`${rule.role}-${rule.name}-${index}`}
              className="space-y-1 text-sm text-foreground"
            >
              <p>
                <span className="font-medium">
                  {`${t(`checkPack.itemRules.role.${rule.role}`)} ${JSON.stringify(rule.name)}: `}
                </span>
                {t(`checkPack.itemRules.result.${RESULT_KEY(rule.result)}`)}
              </p>
              {rule.why && (
                <p className="text-xs text-muted-foreground">
                  {t("checkPack.itemRules.why", { why: rule.why })}
                </p>
              )}
              {rule.conditions.length > 0 && (
                <ul className="list-disc space-y-0.5 pl-5 text-xs">
                  {rule.conditions.map((condition, at) => (
                    <li key={`${condition.type}-${at}`}>
                      <code>
                        {[condition.type, condition.operator, condition.value]
                          .filter(Boolean)
                          .join(" ")}
                      </code>
                      {`: ${t(`checkPack.itemRules.result.${RESULT_KEY(condition.result)}`)}`}
                      {condition.why ? ` (${condition.why})` : ""}
                    </li>
                  ))}
                </ul>
              )}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

function NotInVersionCard({
  note,
  query,
}: {
  note: VersionNote;
  query?: string;
}) {
  const t = useCheckText();
  const values = {
    version: note.version,
    feature: t(`versionFeature.${note.feature}`),
    featureTitle: t(`versionFeatureTitle.${note.feature}`),
  };
  const title = t("checkPack.notInVersion.title", values);
  const sentence = t(
    note.feature === "widgetAiChat"
      ? "checkPack.notInVersion.bodyWidgetAiChat"
      : "checkPack.notInVersion.body",
    values,
  );
  const close = note.closest ?? [];
  return (
    <section
      aria-label={title}
      className="space-y-2 rounded-lg border border-border p-3"
    >
      <div className="flex flex-wrap items-start justify-between gap-2">
        <h3 className="min-w-0 break-words text-sm font-medium text-foreground">
          {title}
        </h3>
        <StatusBadge tone="neutral">
          {t("checkPack.notInVersion.status", values)}
        </StatusBadge>
      </div>
      <p className="text-sm text-foreground">{sentence}</p>
      {close.length > 0 && (
        <div className="space-y-1 text-sm text-muted-foreground">
          <p>{t("checkPack.notInVersion.closestList", values)}</p>
          <ol className="list-decimal pl-5">
            {close.map((feature) => (
              <li key={feature}>{t(`versionFeature.${feature}`)}</li>
            ))}
          </ol>
        </div>
      )}
      {note.suggest === "S-AUTO" && (
        <p className="text-sm text-muted-foreground">
          {query
            ? t("checkPack.notInVersion.suggestAuto", { name: query })
            : t("checkPack.notInVersion.suggestAutoGeneric")}
        </p>
      )}
      <CopyAnswerMenu
        copyBody={`${supportClean(title)}\n${supportClean(sentence)}`}
      />
    </section>
  );
}

export function CheckResultCard(props: ToolDisplaySlotProps) {
  // Outside the chat (a test, a stored card) there is no session and no case.
  const sessionId = useContext(ChatContext)?.sessionId ?? null;
  const t = useCheckText();
  const result = props.tool.output;
  const markIssue = useMarkIssue(
    isDiagnosisResult(result) ? result.siteKey : undefined,
  );
  if (!isDiagnosisResult(result)) return <DefaultToolDisplay {...props} />;
  if (result.notInVersion)
    return (
      <>
        <NotInVersionCard
          note={result.notInVersion}
          {...(result.subject.query ? { query: result.subject.query } : {})}
        />
        <VerdictFeedback
          keys={verdictKeysOf(result)}
          answerId={props.tool.toolCallId}
        />
      </>
    );

  const { verdict, subject, scan } = result;
  const kind = t(`checkPack.kind.${subject.kind}`);
  const symptomTitle = subject.query
    ? result.excess
      ? EXCESS_TITLE[result.excess]
      : workflowSymptomTitle(result.caseRun?.symptoms, result.packId)
    : undefined;
  const unnamedTitle =
    result.excess === "script"
      ? EXCESS_TITLE.script
      : subject.query || result.packId !== "content-not-visible"
        ? undefined
        : unnamedSymptomTitle(result.caseRun?.symptoms);
  const title =
    result.rulesAsked && !result.excess
      ? t("checkPack.titleItemRules", {
          name: subject.name ?? subject.query ?? "",
        })
      : symptomTitle
        ? t(symptomTitle, { name: subject.name ?? subject.query ?? "" })
        : unnamedTitle
          ? t(unnamedTitle)
          : result.packId === "dapty-conversation"
            ? t("checkPack.titleDapty")
            : result.packId === "page-readiness"
              ? t("checkPack.titlePage")
              : result.packId === "element-not-found"
                ? subject.query
                  ? t("checkPack.titleElement", {
                      name: subject.name ?? subject.query ?? "",
                    })
                  : t("checkPack.titleElementGeneric")
                : subject.kind === "logs"
                  ? t("checkPack.titleLogs")
                  : subject.kind === "widget"
                    ? t("checkPack.titleWidget")
                    : scan
                      ? t("checkPack.titleScan", { kind })
                      : subject.query
                        ? t("checkPack.titleItem", {
                            name: subject.name ?? subject.query ?? "",
                          })
                        : t("checkPack.titleGeneric");
  const blockedRows = scan?.rows.filter((r) => r.blockers.length > 0) ?? [];
  // Where the case above names the causes, the item's own check adds nothing.
  const ledByCase =
    verdict.causes.length === 0 &&
    result.caseRun !== undefined &&
    ((verdict.status === "cause_found" && result.caseRun.issues.length > 0) ||
      (verdict.status === "candidates" &&
        result.caseRun.status === "candidates"));
  const summary = ledByCase ? undefined : headline(t, result, kind);
  // Recording the chat is what to do when it was not observed or not answered.
  const canRecord =
    result.dapty !== undefined &&
    result.dapty.source !== "har" &&
    result.gates.some(
      (g) => g.reason === "daptyNotObserved" || g.reason === "daptyNoAnswer",
    );
  const several = subject.matched.length > 1;

  const leadsWithCause = verdict.causes.length > 0;
  const caseSection = result.caseRun && (
    <CaseRunSection
      caseRun={result.caseRun}
      packId={result.packId}
      kind={subject.kind}
      shownCauses={verdict.causes}
      {...(result.siteKey ? { siteKey: result.siteKey } : {})}
      {...(result.askDapty ? { askDapty: { kind: result.askDapty.kind } } : {})}
    />
  );
  return (
    <section
      aria-label={title}
      className="space-y-3 rounded-lg border border-border p-3"
    >
      <div className="flex flex-wrap items-start justify-between gap-2">
        <h3 className="min-w-0 break-words text-sm font-medium text-foreground">
          {title}
        </h3>
        {!(result.rulesAsked && verdict.causes.length === 0) && (
          <StatusBadge tone={VERDICT_TONE[verdict.status]}>
            {t(`checkPack.status.${verdict.status}`)}
          </StatusBadge>
        )}
      </div>
      {result.namedAs && (
        <p className="text-sm text-foreground" data-testid="named-as">
          {t(
            result.namedAs.nearest
              ? "checkPack.namedAsNearest"
              : "checkPack.namedAs",
            { typed: result.namedAs.typed, name: result.namedAs.name, kind },
          )}
        </p>
      )}
      {result.saidKind && (
        <p className="text-sm text-foreground" data-testid="said-kind">
          {t("checkPack.saidKind", {
            said: t(`checkPack.kind.${result.saidKind}`),
            name: subject.name ?? subject.query ?? "",
            kind,
          })}
        </p>
      )}
      {result.onlyOne && (
        <p className="text-sm text-foreground" data-testid="only-one">
          {t("checkPack.onlyOne", { name: result.onlyOne, kind })}
        </p>
      )}
      {/* The item's own cause leads; the case's other findings follow it. */}
      {!leadsWithCause && caseSection}

      {summary && (
        <p className="text-sm text-foreground" data-testid="verdict-result">
          {summary}
        </p>
      )}
      {result.itemRules && <ItemRulesSection itemRules={result.itemRules} />}

      <div className="space-y-2" data-testid="verdict-what-to-do">
        {!ledByCase && (
          <h4 className="text-xs font-medium text-muted-foreground">
            {t("checkPack.whatToDo")}
          </h4>
        )}
        {verdict.causes.length > 0 && (
          <ul className="space-y-1">
            {verdict.causes.map((cause, index) => (
              <li
                key={`${cause.ruleId}-${index}`}
                className="text-sm text-foreground"
              >
                {`${t("checkPack.fix")}: ${causeText(t, cause, kind).fix}`}
              </li>
            ))}
          </ul>
        )}
        {several && (
          <div className="space-y-1">
            <h5 className="text-xs font-medium text-muted-foreground">
              {t("checkPack.matches")}
            </h5>
            <ul className="list-disc space-y-0.5 pl-5 text-sm text-foreground">
              {subject.matched.map((name) => (
                <li key={name}>{name}</li>
              ))}
            </ul>
          </div>
        )}
        {result.askDapty && (
          <AskDaptyGuidancePanel
            askDapty={result.askDapty}
            question={result.caseRun?.question}
          />
        )}
        {verdict.nextCheck && (
          <p className="text-sm text-foreground">
            <span className="font-medium">{t("checkPack.nextCheck")}: </span>
            {t(
              `checkPack.next.${
                verdict.nextCheck === "sendSupport" && result.caseRun?.leftToDo
                  ? "sendSupportAfter"
                  : verdict.nextCheck
              }`,
            )}
            {verdict.stepWait &&
              ` ${t("checkPack.stepWait", { wait: verdict.stepWait })}`}
          </p>
        )}
        {(verdict.nextCheck === "askPlayerVersion" ||
          result.caseRun?.rows.some((r) => r.needsClientVersion)) && (
          <ClientVersionAccess />
        )}
        {verdict.nextCheck === "sendSupport" && (
          <div className="flex flex-wrap items-center gap-2">
            <SupportBundleButton
              result={result}
              loadRecord={async () =>
                sessionId
                  ? caseRecorder().current(sessionId, result.siteKey)
                  : undefined
              }
            />
          </div>
        )}
        {result.dapty && canRecord && (
          <DaptySection dapty={result.dapty} canRecord />
        )}
        {needsFiles(result) && (
          <GetEvidence
            result={result}
            renderCheck={(again, id) => (
              <CheckResultCard
                tool={{
                  type: "tool",
                  toolName: "run_diagnosis",
                  toolCallId: id,
                  input: {},
                  output: again,
                  state: "completed",
                }}
              />
            )}
          />
        )}
      </div>
      {leadsWithCause && caseSection}

      <details className="group space-y-2" data-testid="verdict-details">
        <summary className="w-fit cursor-pointer rounded-sm text-xs font-medium text-muted-foreground hover:text-foreground focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring">
          {t("checkPack.details")}
        </summary>
        <div className="mt-2 space-y-3">
          {verdict.causes.length > 0 && (
            <div className="space-y-1.5">
              <h4 className="text-xs font-medium text-muted-foreground">
                {t("checkPack.causes")}
              </h4>
              <ul className="space-y-2">
                {verdict.causes.map((cause, index) => (
                  <CauseItem
                    key={`${cause.ruleId}-${index}`}
                    cause={cause}
                    kind={kind}
                    aptyVersion={result.aptyVersion}
                    {...(markIssue && verdict.status === "cause_found"
                      ? { onMark: markIssue }
                      : {})}
                  />
                ))}
              </ul>
            </div>
          )}

          {result.dapty && !canRecord && (
            <DaptySection dapty={result.dapty} canRecord={false} />
          )}

          {blockedRows.length > 0 && (
            <ul className="divide-y divide-border rounded-md border border-border">
              {blockedRows.map((row) => (
                <li
                  key={row.sourceId}
                  className="flex flex-wrap justify-between gap-x-3 px-2.5 py-1.5 text-sm"
                >
                  <span className="font-medium text-foreground">
                    {row.name}
                  </span>
                  <span className="text-muted-foreground">
                    {row.blockers
                      .map((b) => t(`checkPack.blocker.${b}`))
                      .join(", ")}
                  </span>
                </li>
              ))}
            </ul>
          )}

          <div>
            <h4 className="text-xs font-medium text-muted-foreground">
              {t("checkPack.checks")}
            </h4>
            <ul>
              {result.gates.map((gate, index) => (
                <GateRow
                  key={`${gate.id}-${gate.reason}-${index}`}
                  gate={gate}
                />
              ))}
            </ul>
          </div>

          {result.notChecked.length > 0 && (
            <div>
              <h4 className="text-xs font-medium text-muted-foreground">
                {t("checkPack.notChecked.title")}
              </h4>
              <ul className="list-disc pl-5 text-sm text-muted-foreground">
                {result.notChecked.map((item) => (
                  <li key={item}>{t(`checkPack.notChecked.${item}`)}</li>
                ))}
              </ul>
            </div>
          )}

          {result.dapty && <DaptyEvidenceExport result={result} />}

          {result.filesFromCdn && (
            <p className="text-xs text-muted-foreground">
              {t(
                result.filesFromReplay
                  ? "checkPack.filesFromReplay"
                  : "checkPack.filesFromCdn",
              )}
            </p>
          )}
          {result.filesFromCapture && (
            <p className="text-xs text-muted-foreground">
              {t("checkPack.filesFromCapture")}
            </p>
          )}
        </div>
      </details>

      {result.alsoHandoffs?.map((id) => (
        <AlsoHandoff key={id} id={id} />
      ))}

      <VerdictFooter
        result={result}
        sessionId={sessionId}
        copyBody={[
          supportClean(title),
          supportClean(summary ?? verdict.headline),
          ...verdict.causes.map(
            (cause) =>
              `${t("checkPack.fix")}: ${supportClean(causeText(t, cause, kind).fix)}`,
          ),
          ...(result.caseRun
            ? ["", caseSupportText(result.caseRun, result.checklist)]
            : result.checklist?.length
              ? ["", ...checklistSupportText(result.checklist)]
              : []),
        ].join("\n")}
      />
      <VerdictFeedback
        keys={verdictKeysOf(result)}
        answerId={props.tool.toolCallId}
      />
    </section>
  );
}

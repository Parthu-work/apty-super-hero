/**
 * DOM Config as a page: set up and start a capture, follow it, read the
 * proposed settings and the details behind them, export them, or add
 * pages by hand. Everything shown comes from `runDomConfigCapture` and
 * `buildReportFromCapture`; this page computes no rule or setting itself.
 */
import type { DomConfigReport } from "@apty/browser-runtime/apty/dom-config/index";
import { useChatContext } from "@apty/ui/components/chatbot";
import { StatusBadge } from "@apty/ui/components/ui/badge";
import { Button } from "@apty/ui/components/ui/button";
import { Notice } from "@apty/ui/components/ui/notice";
import { useTranslation } from "@apty/ui/i18n/context";
import { type ReactNode, useEffect, useId, useRef } from "react";
import { useDomReadinessV2 } from "../../../hooks/use-dom-readiness-v2";
import { recordDomConfigRun } from "../../../services/cases";
import { chatHandoff } from "../../../state/chat-handoff";
import {
  navigationStore,
  useNavigation,
} from "../../../state/navigation-store";
import { PageAccessNotice } from "../../connections/page-access-notice";
import { ToolPageShell } from "../../shell/tool-page-shell";
import { useCurrentTarget } from "../use-current-target";
import { domConfigHandoff } from "./ask-about-results";
import { CompleteView } from "./complete-view";
import { CoverageView } from "./coverage-view";
import {
  type DomConfigStore,
  domConfigStore,
  holdsAddedPages,
  ruleChoicesOf,
  useDomConfigState,
} from "./dom-config-store";
import { ExportMenu } from "./export-menu";
import { IframesView } from "./iframes-view";
import { ImportPanel } from "./import-panel";
import { ManualCapture } from "./manual-capture";
import { PageList } from "./page-detail";
import { PartialSelectorsView } from "./partial-selectors-view";
import { RecordPathPanel } from "./record-path-panel";
import { AnnouncerProvider } from "./report-parts";
import { RulesView } from "./rules-view";
import { RunningView } from "./running-view";
import { SettingsView } from "./settings-view";
import { ByHandRows, SetupBody, StartFooter } from "./setup-view";
import { useTabLockHolder } from "./tab-lock";
import { usePageSupport } from "./use-page-support";
import { DriftView, VerifyView } from "./verify-view";
import { WarningsView } from "./warnings-view";

/** What the engine could not measure, and the open questions behind the settings. */
function SettingNotes({ report }: { report: DomConfigReport }) {
  const { t } = useTranslation();
  return (
    <div className="mt-4 space-y-2 text-xs">
      <p className="text-foreground">
        {t("domConfig.notMeasured", {
          list: report.notMeasured
            .map((entry) => `${entry.item}: ${entry.text}`)
            .join(" "),
        })}
      </p>
      <details className="rounded-md border px-2 py-1.5">
        <summary className="cursor-pointer font-medium text-foreground">
          {t("domConfig.openQuestions", { count: report.openQuestions.length })}
        </summary>
        <ol className="mt-1 list-decimal space-y-0.5 pl-4 text-foreground">
          {report.openQuestions.map((question) => (
            <li key={question}>{question}</li>
          ))}
        </ol>
      </details>
    </div>
  );
}

async function sha256Hex(text: string): Promise<string> {
  const digest = await crypto.subtle.digest(
    "SHA-256",
    new TextEncoder().encode(text),
  );
  return [...new Uint8Array(digest)]
    .map((byte) => byte.toString(16).padStart(2, "0"))
    .join("");
}

export function DomConfigPage({
  ignoredRoots = [],
  store = domConfigStore,
  v2Enabled: v2Override,
}: {
  /** Settings → Troubleshooting: overlays to leave out, on top of the built-in list. */
  ignoredRoots?: readonly string[];
  store?: DomConfigStore;
  /** Tests set DOM Config v2 directly; otherwise the org policy decides. */
  v2Enabled?: boolean;
}) {
  const { t } = useTranslation();
  const { sessionId } = useChatContext();
  const target = useCurrentTarget(sessionId);
  const state = useDomConfigState(store);
  const support = usePageSupport(target.tabId);
  const holder = useTabLockHolder(target.tabId);
  const { subView } = useNavigation();
  const blockedId = useId();
  useEffect(() => {
    void store.checkKept();
  }, [store]);
  const v2Policy = useDomReadinessV2();
  const v2Enabled = v2Override ?? v2Policy;
  useEffect(() => store.setV2Enabled(v2Enabled), [store, v2Enabled]);
  const choices = ruleChoicesOf(state);
  // K26 (C4): each capture held while a case is open goes into the case, counts only.
  const runIds = useRef(new WeakMap<object, string>());
  const heldReport = state.phase === "report" ? state.report : null;
  useEffect(() => {
    if (!state.capture || !heldReport) return;
    let runId = runIds.current.get(state.capture);
    if (!runId) {
      runId = `dc-${Date.now().toString(36)}`;
      runIds.current.set(state.capture, runId);
    }
    recordDomConfigRun({
      runId,
      at: new Date().toISOString(),
      pages: heldReport.pages.length,
      rules: heldReport.rules.length,
      warnings: heldReport.warnings.length,
    });
  }, [state.capture, heldReport]);
  const running = state.phase === "running" || state.phase === "stopping";
  const report = state.phase === "report" ? state.report : null;

  const startBlocked =
    target.tabId === null
      ? t("domConfig.noTab")
      : support === "restricted"
        ? t("domConfig.restricted")
        : holder === "dom-health"
          ? t("domConfig.lockedByDomHealth")
          : null;
  const captureBlocked =
    target.tabId === null ? t("domConfig.manual.noTab") : startBlocked;
  const replaceCount = holdsAddedPages(state.capture)
    ? (state.capture?.pages.length ?? 0)
    : 0;

  const start = (replace: boolean) => {
    if (target.tabId === null) return;
    if (subView === "setup") navigationStore.back();
    void store.start(target.tabId, ignoredRoots, { replace });
  };

  const shell = (
    title: string,
    children: ReactNode,
    extra: { trailing?: ReactNode; footer?: ReactNode; hint?: string } = {},
  ) => (
    <AnnouncerProvider>
      <ToolPageShell title={title} {...extra}>
        {children}
      </ToolPageShell>
    </AnnouncerProvider>
  );

  const pageBlocked = target.tabId === null || support === "restricted";
  const blockedNotice =
    startBlocked &&
    (pageBlocked ? (
      <PageAccessNotice
        id={blockedId}
        title={t(target.tabId === null ? "shell.noPage" : "shell.cantInspect")}
      >
        {startBlocked}
      </PageAccessNotice>
    ) : (
      <Notice id={blockedId} tone="info" className="mb-4">
        {startBlocked}
      </Notice>
    ));

  const setup = (byHand: boolean, before?: ReactNode) => (
    <>
      {before}
      {blockedNotice}
      <SetupBody
        options={state.options}
        onChange={(options) => store.setOptions(options)}
        byHand={
          byHand ? <ByHandRows caption="domConfig.addTitleEmpty" /> : undefined
        }
      />
    </>
  );

  const startFooter = (
    label: "domConfig.page.start" | "domConfig.page.runAgain",
  ) => (
    <StartFooter
      options={state.options}
      startLabel={label}
      disabledReason={startBlocked}
      disabledId={blockedId}
      replaceCount={replaceCount}
      onStart={start}
    />
  );

  if (subView === "capture" && !running) {
    return shell(
      t("domConfig.manual.title"),
      <div className="space-y-3">
        {v2Enabled && (
          <RecordPathPanel
            recording={state.pathRecording}
            disabledReason={captureBlocked}
            onStart={() => {
              if (target.tabId !== null) {
                void store.startRecording(target.tabId, ignoredRoots);
              }
            }}
            onStop={() => void store.stopRecording()}
            onCancel={() => void store.cancelRecording()}
          />
        )}
        <ManualCapture
          state={state}
          disabledReason={captureBlocked}
          onRequestHandled={store.clearCaptureRequest}
          onCapture={(input) => {
            if (target.tabId !== null) {
              void store.captureCurrent(target.tabId, input, ignoredRoots);
            }
          }}
        />
      </div>,
    );
  }

  if (subView === "import" && !running) {
    return shell(
      t("domConfig.page.importRuns"),
      <ImportPanel
        state={state}
        disabled={state.capturing}
        onImport={(input) =>
          store.importPage(input, ignoredRoots, target.hostname ?? undefined)
        }
      />,
    );
  }

  if (subView === "setup" && !running) {
    return shell(t("shell.domConfig"), setup(false), {
      footer: startFooter("domConfig.page.start"),
      hint: t("domConfig.memoryOnly"),
    });
  }

  if (report && state.capture) {
    switch (subView) {
      case "rules":
        return shell(
          t("domConfig.tabs.rules"),
          <RulesView
            report={report}
            choices={choices}
            onChoice={(ruleId, included) =>
              store.setRuleChoice(ruleId, included)
            }
            onIncludeReview={(include) => store.setIncludeReview(include)}
            onIncludeRecordSpecific={(include) =>
              store.setIncludeRecordSpecific(include)
            }
          />,
        );
      case "partial":
        return shell(
          t("domConfig.partial.title"),
          <PartialSelectorsView
            report={report}
            choices={choices}
            onChoice={(ruleId, included) =>
              store.setRuleChoice(ruleId, included)
            }
          />,
        );
      case "proposed":
        return shell(
          t("domConfig.page.proposedSettings"),
          <>
            <SettingsView report={report} />
            <SettingNotes report={report} />
          </>,
        );
      case "pages":
        return shell(
          t("domConfig.pagesTitle"),
          <PageList
            rows={state.rows}
            report={report}
            capture={state.capture}
            paths={{
              disabled:
                target.tabId === null || state.verify.phase === "running",
              onSetStart: async (pageId) =>
                target.tabId === null
                  ? "busy"
                  : store.setPathStart(target.tabId, pageId, ignoredRoots),
              onRemove: (pageId) => store.removePath(pageId),
            }}
          />,
        );
      case "iframes":
        return shell(
          t("domConfig.tabs.iframes"),
          <IframesView report={report} />,
        );
      case "coverage":
        return shell(
          t("domConfig.tabs.coverage"),
          <CoverageView
            report={report}
            onMark={(key, mark) =>
              store.setCoverageMark(key, mark, ignoredRoots)
            }
          />,
        );
      case "verify":
        if (!state.v2Enabled) break;
        return shell(
          t("domConfig.verify.title"),
          <VerifyView
            state={state}
            report={report}
            disabledReason={captureBlocked}
            onVerify={() => {
              if (target.tabId !== null) {
                void store.verify(target.tabId, ignoredRoots);
              }
            }}
            onStop={() => store.stopCheck()}
            onSkip={(skip) => store.setSkipVerification(skip)}
            onTenantConfig={(config) => store.setTenantConfig(config)}
            onApplicationType={(code) =>
              store.setApplicationType(code, ignoredRoots)
            }
          />,
        );
      case "drift":
        if (!state.v2Enabled) break;
        return shell(
          t("domConfig.drift.title"),
          <DriftView
            state={state}
            disabledReason={captureBlocked}
            onCheck={() => {
              if (target.tabId !== null) {
                void store.checkDrift(target.tabId, ignoredRoots);
              }
            }}
            onStop={() => store.stopCheck()}
          />,
        );
      case "warnings":
        return shell(
          t("domConfig.tabs.warnings"),
          <WarningsView
            report={report}
            canCapture={!captureBlocked && !state.capturing}
            onCaptureAnother={(pageLabel) => {
              store.requestCapture(pageLabel);
              navigationStore.openSubView("capture");
            }}
          />,
        );
    }
  }

  if (running) {
    const stopping = state.phase === "stopping";
    return shell(t("shell.domConfig"), <RunningView state={state} />, {
      trailing: (
        <StatusBadge tone="info" indicator="spinner">
          {t(stopping ? "jobs.stopping" : "jobs.running")}
        </StatusBadge>
      ),
      footer: (
        <Button
          variant="danger"
          size="lg"
          className="w-full"
          disabled={stopping}
          onClick={() => store.stop()}
        >
          {t(stopping ? "jobs.stopping" : "domConfig.page.stopCapture")}
        </Button>
      ),
      hint: t("domConfig.page.leaveHint"),
    });
  }

  if (report) {
    return shell(
      t("shell.domConfig"),
      <CompleteView
        state={state}
        report={report}
        onRerun={() => store.rerun(ignoredRoots)}
        onClear={() => store.clear()}
      />,
      {
        trailing: (
          <StatusBadge tone="success">
            {t("domConfig.page.complete")}
          </StatusBadge>
        ),
        footer: (
          <div className="space-y-2">
            <ExportMenu
              report={report}
              choices={choices}
              onExported={(settings) => {
                store.markExported();
                const runId = state.capture
                  ? runIds.current.get(state.capture)
                  : undefined;
                if (settings && runId) {
                  void sha256Hex(settings).then((exportSha256) =>
                    recordDomConfigRun({
                      runId,
                      at: new Date().toISOString(),
                      pages: report.pages.length,
                      rules: report.rules.length,
                      warnings: report.warnings.length,
                      exportSha256,
                      settingsFile: settings,
                    }),
                  );
                }
              }}
            />
            <div className="grid grid-cols-2 gap-2">
              <Button
                variant="secondary"
                onClick={() =>
                  chatHandoff.request(domConfigHandoff(report, choices, t))
                }
              >
                {t("domConfig.page.ask")}
              </Button>
              <Button
                variant="secondary"
                onClick={() => navigationStore.openSubView("setup")}
              >
                {t("domConfig.page.runAgain")}
              </Button>
            </div>
          </div>
        ),
      },
    );
  }

  if (state.phase === "failed") {
    return shell(
      t("shell.domConfig"),
      setup(
        true,
        <Notice tone="error" className="mb-4" title={t("domConfig.failed")}>
          {state.error}
        </Notice>,
      ),
      {
        trailing: (
          <StatusBadge tone="danger">{t("jobs.couldntFinish")}</StatusBadge>
        ),
        footer: startFooter("domConfig.page.runAgain"),
        hint: t("domConfig.memoryOnly"),
      },
    );
  }

  const keptNotice = state.kept && (
    <Notice
      tone="info"
      className="mb-4"
      title={t("domConfig.kept.title")}
      data-testid="dom-config-kept"
    >
      <p>
        {t("domConfig.kept.body", {
          pages: state.kept.pages,
          date: state.kept.savedAt.slice(0, 16).replace("T", " "),
        })}
      </p>
      <div className="mt-2 flex flex-wrap gap-2">
        <Button size="sm" onClick={() => store.resume(ignoredRoots)}>
          {t("domConfig.kept.resume")}
        </Button>
        <Button
          size="sm"
          variant="secondary"
          onClick={() => void store.discardKept()}
        >
          {t("domConfig.kept.discard")}
        </Button>
      </div>
    </Notice>
  );

  return shell(t("shell.domConfig"), setup(true, keptNotice), {
    footer: startFooter("domConfig.page.start"),
    hint: t("domConfig.memoryOnly"),
  });
}

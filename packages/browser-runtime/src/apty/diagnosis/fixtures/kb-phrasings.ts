/**
 * Problems as people report them, in our own words, each with the KB pages
 * (ids only) about it and where the message must go. All names are made up.
 */
import type { SymptomId } from "@apty/agent-core";
import type { HandoffId } from "../handoffs.js";

export type Expected =
  | { symptoms: SymptomId[]; item?: string }
  | { handoff: HandoffId }
  | { lookup: string }
  | { dapty: true }
  | { howTo: true }
  /** Says a problem but not of what: only published names or the picker can tell. */
  | { picker: true; item?: string };

export interface Phrasing {
  text: string;
  kb: string[];
  version: "4.x" | "5.x" | "both";
  expect: Expected;
}

const p = (
  version: Phrasing["version"],
  kb: string,
  text: string,
  expect: Expected,
): Phrasing => ({ text, kb: kb ? kb.split(" ") : [], version, expect });
const go = (symptoms: string, item?: string): Expected => ({
  symptoms: symptoms.split(" ") as SymptomId[],
  ...(item ? { item } : {}),
});
const off = (handoff: HandoffId): Expected => ({ handoff });
const PICK: Expected = { picker: true };

/** @internal */
export const KB_PHRASINGS: Phrasing[] = [
  // In-page navigation: shown on the first page, gone after a route change.
  p(
    "both",
    "",
    "tooltip 'Tax Code Hint' shows on first load but not after I navigate",
    go("S-TOOLTIP", "Tax Code Hint"),
  ),
  p(
    "both",
    "",
    "the Help Badge launcher disappears when I go to another page",
    go("S-LAUNCHER", "Help Badge"),
  ),
  p(
    "both",
    "",
    "announcement 'Payroll Freeze' only shows after a refresh, not when I change page",
    go("S-ANNOUNCE", "Payroll Freeze"),
  ),
  p(
    "both",
    "",
    "validation 'Mandatory Cost Center' stops working when the url changes",
    go("S-VALIDATION", "Mandatory Cost Center"),
  ),
  p(
    "both",
    "",
    "tooltips are missing after in-app navigation until I reload",
    go("S-TOOLTIP"),
  ),
  p("both", "", "it shows on first load but not after I navigate", PICK),
  // The widget and Apty as a whole.
  p("both", "", "Apty does not load at all", go("S-WIDGET")),
  p("both", "", "Apty isn't loading on our site", go("S-WIDGET")),
  p("both", "", "nothing from Apty appears on the page", go("S-WIDGET")),
  p("both", "", "the widget is not showing", go("S-WIDGET")),
  p("both", "", "the widget disappeared this morning", go("S-WIDGET")),
  p("both", "", "the widget opens but it is blank", go("S-WIDGET")),
  p(
    "both",
    "1545994276",
    "widget is hidden in one environment only",
    go("S-WIDGET"),
  ),
  p(
    "both",
    "1545994276",
    "Apty works in QA but not in production",
    go("S-WIDGET"),
  ),
  p(
    "5.x",
    "1496286171",
    "the injected widget shows an old version",
    go("S-WIDGET"),
  ),
  p(
    "both",
    "1545961635",
    "users still have an old Apty Client",
    go("S-WIDGET"),
  ),
  p(
    "both",
    "1545961635",
    "the Apty extension did not update for some people",
    go("S-WIDGET"),
  ),
  p(
    "both",
    "1545961635",
    "people are on an outdated client after our change",
    go("S-WIDGET"),
  ),
  p("both", "1546027180", "two Apty widgets on the page", go("S-WIDGET")),
  p("both", "1546027180", "the widget shows twice", go("S-WIDGET")),
  p("both", "", "Test pages show Production content", go("S-WIDGET")),
  p("both", "", "our QA site is loading production content", go("S-WIDGET")),
  p("both", "", "it shows content from the wrong environment", go("S-WIDGET")),
  p(
    "both",
    "1496973452",
    "content disappeared after the URLs changed",
    go("S-WIDGET"),
  ),
  p(
    "both",
    "1496973452",
    "all our content is gone since the domain changed",
    go("S-WIDGET"),
  ),
  p("both", "", "it shows on one page but not another", go("S-WIDGET")),
  p("both", "", "one page but not another", go("S-WIDGET")),
  p("both", "", "Apty only works on some pages", go("S-WIDGET")),
  p(
    "both",
    "1545994308",
    "steps inside a cross-origin frame are never found",
    go("S-PAGE"),
  ),
  p("both", "1545994308", "Apty finds nothing inside the iframe", go("S-PAGE")),
  p(
    "both",
    "1545994308",
    "Apty does not work inside the cross-domain iframe on our page",
    go("S-PAGE"),
  ),
  p("both", "", "is there a CSP error blocking Apty", go("S-LOGS")),
  p("both", "", "the console shows errors from Apty", go("S-LOGS")),
  p("both", "", "cannot select any element on the page", go("S-PAGE")),
  p(
    "both",
    "",
    "content is not visible, what is the general checklist",
    go("S-WIDGET"),
  ),
  p("both", "", "check the application configuration", go("S-ADMIN")),
  // Scripts.
  p(
    "both",
    "",
    "the custom validator always passes",
    go("S-SCRIPT S-VALIDATION"),
  ),
  p(
    "5.x",
    "1536491565",
    "our custom validator never fails since the migration of the script",
    go("S-SCRIPT S-VALIDATION"),
  ),
  p("both", "", "the rule custom script is always false", go("S-SCRIPT")),
  p("both", "", "a rule with custom script rule never matches", go("S-SCRIPT")),
  p("both", "", "the application script works on some pages", go("S-SCRIPT")),
  p(
    "4.x",
    "1536622593 1536720897",
    "the application level javascript does not run",
    go("S-SCRIPT"),
  ),
  p("4.x", "1536884737", "our segmentation script fails", go("S-SCRIPT")),
  p("4.x", "1536720941", "the DOM change script runs twice", go("S-SCRIPT")),
  p(
    "5.x",
    "1536819201 1536622659",
    "the load script never runs",
    go("S-SCRIPT"),
  ),
  p(
    "5.x",
    "1497006093",
    "the custom script does nothing on the page",
    go("S-SCRIPT"),
  ),
  p(
    "both",
    "1536753665",
    "the custom script on the page throws an error",
    go("S-SCRIPT"),
  ),
  // Workflows, no name.
  p("both", "", "the workflow is not in the widget", go("S-LIST")),
  p(
    "both",
    "1496875009",
    "the workflow starts but no balloon appears",
    go("S-LAUNCH S-STEP"),
  ),
  p("both", "1496580169", "the workflow skips steps", go("S-LAUNCH S-STEP")),
  p(
    "both",
    "1496580169",
    "it starts late, at the third step",
    go("S-LAUNCH S-STEP"),
  ),
  p(
    "both",
    "1496580205",
    "the split step goes down the wrong branch",
    go("S-LAUNCH S-STEP"),
  ),
  p(
    "both",
    "1496253267",
    "the workflow stops after the page reloads",
    go("S-LAUNCH S-STEP"),
  ),
  p(
    "both",
    "1496253267",
    "it opens a new tab and stops",
    go("S-LAUNCH S-STEP"),
  ),
  p("both", "1496580187", "the workflow stops halfway", go("S-LAUNCH S-STEP")),
  p(
    "both",
    "",
    "the workflow does not advance when I click",
    go("S-LAUNCH S-STEP"),
  ),
  p("both", "", "it won't move on to the next step", go("S-LAUNCH S-STEP")),
  p(
    "both",
    "1496286027",
    "the workflow is never marked complete",
    go("S-LAUNCH S-STEP"),
  ),
  p(
    "both",
    "1496286027",
    "the workflow stays in progress after the last step",
    go("S-LAUNCH S-STEP"),
  ),
  p("both", "", "the workflow cannot be played", go("S-LAUNCH")),
  p(
    "both",
    "",
    "the workflow does not open from the launcher when clicked",
    go("S-LAUNCH"),
  ),
  p("both", "", "the workflow does not start automatically", go("S-AUTO")),
  p(
    "both",
    "1496842259",
    "the workflow broke after the application was updated",
    go("S-STEP"),
  ),
  p(
    "both",
    "1526956046",
    "the workflow step floats in the corner of the page",
    go("S-STEP"),
  ),
  p("5.x", "1546059864", "the workflow step is broken", go("S-STEP")),
  p("both", "", "the workflow is visible to the wrong users", go("S-LIST")),
  p("both", "", "the workflow works on one page but not another", go("S-LIST")),
  p(
    "both",
    "",
    "the workflow was published in Admin but never reaches the player",
    go("S-LIST"),
  ),
  p("both", "", "the step highlight is missing", go("S-LAUNCH S-STEP")),
  p(
    "both",
    "",
    "a saved workflow is gone from saved for later",
    go("S-LIST S-SAVE"),
  ),
  p("5.x", "", "the reminder never came", go("S-REMIND")),
  p("both", "", "the permalink does not open anything", go("S-LINK")),
  p("both", "", "the shared link doesn't work", go("S-LINK")),
  p(
    "both",
    "1496678461",
    "the workflow is in the wrong language",
    go("S-LOCALE"),
  ),
  p(
    "both",
    "1496678461",
    "it shows in English instead of French",
    go("S-LOCALE"),
  ),
  p("both", "", "our walkthrough stops after a refresh", go("S-LAUNCH S-STEP")),
  // Workflows, with a name.
  p(
    "both",
    "1496875009",
    "the workflow Close Books starts but no balloon appears",
    go("S-LAUNCH S-STEP", "Close Books"),
  ),
  p(
    "both",
    "1496580169",
    "the workflow Close Books skips steps",
    go("S-LAUNCH S-STEP", "Close Books"),
  ),
  p(
    "both",
    "1496253267",
    "the workflow Close Books stops after the page reloads",
    go("S-LAUNCH S-STEP", "Close Books"),
  ),
  p(
    "both",
    "1496580205",
    "the workflow Close Books split step goes down the wrong branch",
    go("S-LAUNCH S-STEP", "Close Books"),
  ),
  p("both", "1496286027", "Close Books is never marked complete", {
    picker: true,
    item: "Close Books",
  }),
  p(
    "both",
    "",
    "the 'Close Books' workflow is not visible",
    go("S-LIST", "Close Books"),
  ),
  p(
    "both",
    "",
    "the Close Books workflow does not start automatically",
    go("S-AUTO", "Close Books"),
  ),
  p(
    "both",
    "",
    "the workflow Close Books cannot be played",
    go("S-LAUNCH", "Close Books"),
  ),
  p(
    "both",
    "",
    "the workflow Close Books broke after the application was updated",
    go("S-STEP", "Close Books"),
  ),
  p(
    "both",
    "",
    "the Export PDF Basics workflow is not visible",
    go("S-LIST", "Export PDF Basics"),
  ),
  p(
    "both",
    "",
    "the Mobile Expenses workflow is not visible",
    go("S-LIST", "Mobile Expenses"),
  ),
  // Tooltips.
  p("both", "", "the tooltip is not showing", go("S-TOOLTIP")),
  p("both", "", "the tooltip auto play does not open", go("S-TOOLTIP")),
  p("both", "", "the tooltip appears late", go("S-TOOLTIP")),
  p("both", "", "the tooltip is on the wrong element", go("S-TOOLTIP")),
  p(
    "both",
    "",
    "the tooltip shows on one page but not another",
    go("S-TOOLTIP"),
  ),
  p("both", "", "the tooltip is shown to everyone", go("S-TOOLTIP")),
  p(
    "both",
    "",
    "the tooltip Tax Code Hint shows only on some pages",
    go("S-TOOLTIP", "Tax Code Hint"),
  ),
  p("both", "", "the tooltip floats at the top left corner", go("S-TOOLTIP")),
  // Launchers.
  p("both", "", "clicking the launcher does nothing", go("S-LAUNCHER")),
  p("both", "", "nothing happens when I click the launcher", go("S-LAUNCHER")),
  p(
    "both",
    "",
    "the launcher Help Badge does nothing",
    go("S-LAUNCHER", "Help Badge"),
  ),
  p("both", "", "the launcher is missing", go("S-LAUNCHER")),
  p("both", "", "the launcher shows late on the page", go("S-LAUNCHER")),
  p("both", "", "wrong users see the launcher", go("S-LAUNCHER")),
  p("both", "", "the launcher is misplaced", go("S-LAUNCHER")),
  // Announcements.
  p("both", "1496973393", "the announcement appears late", go("S-ANNOUNCE")),
  p(
    "both",
    "1496711204",
    "the announcement repeats for some users only",
    go("S-ANNOUNCE"),
  ),
  p(
    "both",
    "1496842297",
    "the announcement keeps coming back after closing it",
    go("S-ANNOUNCE"),
  ),
  p("both", "1496842297", "it repeats for some users only", go("S-ANNOUNCE")),
  p(
    "4.x",
    "1514274905 1513980264 1509622709",
    "the announcement is not showing",
    go("S-ANNOUNCE"),
  ),
  p("both", "", "the monthly announcement never came", go("S-ANNOUNCE")),
  p(
    "both",
    "",
    "the announcement Payroll Freeze is visible to the wrong users",
    go("S-ANNOUNCE", "Payroll Freeze"),
  ),
  p("both", "", "the announcement takes too long to show", go("S-ANNOUNCE")),
  // Validations.
  p("both", "", "the validation is not firing", go("S-VALIDATION")),
  p(
    "both",
    "",
    "the validation does not block the save button",
    go("S-VALIDATION"),
  ),
  p("both", "", "the save button stays disabled", go("S-VALIDATION")),
  p("both", "", "the validation shows on some pages only", go("S-VALIDATION")),
  p("both", "", "the validation triggers late", go("S-VALIDATION")),
  // Checklists, knowledge content, onboarding.
  p("both", "", "the checklist is not visible", go("S-CHECKLIST")),
  p("both", "", "the checklist progress is lost", go("S-CHECKLIST")),
  p("both", "", "the checklist is shown to all users", go("S-CHECKLIST")),
  p("both", "", "the knowledge content is missing from the widget", go("S-KC")),
  p("4.x", "", "the onboarding tasks are not showing", go("S-ONBOARD")),
  p("both", "", "the Resources tab is missing", go("S-KC")),
  // Files and what to copy.
  p("5.x", "", "what does the workflow.json response mean", {
    lookup: "fileMeaning",
  }),
  p("4.x", "", "what is flow.json", { lookup: "fileMeaning" }),
  p("5.x", "", "what does segment.json contain", { lookup: "fileMeaning" }),
  p("4.x", "", "explain segments.json", { lookup: "fileMeaning" }),
  p("both", "", "what is app-urls.json for", { lookup: "fileMeaning" }),
  p("both", "1547206932", "what to copy for a segmentation problem", {
    lookup: "whatToCopy",
  }),
  p("both", "1547206932", "what should I collect for a widget problem", {
    lookup: "whatToCopy",
  }),
  p(
    "both",
    "1547206932",
    "what should I send to support for a workflow problem",
    { lookup: "whatToCopy" },
  ),
  p("both", "1546453938", "which environment is this tab", {
    lookup: "environment",
  }),
  p("both", "", "which workflows are hidden from the widget", {
    lookup: "hidden",
  }),
  // Ask Dapty.
  p("5.x", "", "Ask Dapty is not answering", { dapty: true }),
  p("5.x", "", "the AI assistant gives a wrong answer to users", {
    dapty: true,
  }),
  // Hand-offs.
  p("5.x", "1547141791", "widget not showing in our iOS app", off("MOBILE")),
  p(
    "5.x",
    "1547207564",
    "the Android app does not show any Apty content",
    off("MOBILE"),
  ),
  p("5.x", "1547207464", "the mobile SDK fails to initialize", off("MOBILE")),
  p("5.x", "1547141791", "tooltips are missing on mobile", off("MOBILE")),
  p(
    "5.x",
    "1546454017",
    "the Desktop Widget is not showing",
    off("DESKTOP_WIDGET"),
  ),
  p("5.x", "1547043331", "the Apty tray icon is gone", off("DESKTOP_WIDGET")),
  p(
    "5.x",
    "1547207246",
    "Desktop Studio cannot pick anything",
    off("DESKTOP_STUDIO"),
  ),
  p(
    "5.x",
    "1547207272",
    "Desktop Studio doesn't highlight the element",
    off("DESKTOP_STUDIO"),
  ),
  p("both", "1547206802", "I cannot log in to Apty Admin", off("ADMIN_ACCESS")),
  p(
    "both",
    "1547043038",
    "the Admin page is blank after login",
    off("ADMIN_ACCESS"),
  ),
  p(
    "both",
    "1547043038",
    "a new user never got the Apty invitation",
    off("ADMIN_ACCESS"),
  ),
  p(
    "both",
    "1547043012",
    "Studio logs me out every hour",
    off("STUDIO_SESSION"),
  ),
  p("both", "1546453492", "Studio does not open", off("STUDIO_SESSION")),
  p("both", "1547075775", "SSO login fails with an error", off("SSO")),
  p("both", "1547075799", "the SAML certificate expired", off("SSO")),
  p(
    "both",
    "1496286212",
    "the GPO does not install the extension",
    off("POLICY_ROLLOUT"),
  ),
  p(
    "both",
    "1497169921",
    "Intune is not pushing the Apty extension",
    off("POLICY_ROLLOUT"),
  ),
  p(
    "both",
    "1547206826",
    "the extension rollout fails on Macs with Jamf",
    off("POLICY_ROLLOUT"),
  ),
  p("both", "1509622545", "PDF export fails", off("PDF_EXPORT")),
  p(
    "both",
    "1496776847",
    "exporting the workflow to PDF gives an empty file",
    off("PDF_EXPORT"),
  ),
  p(
    "both",
    "1509622545",
    "the workflow PDF export is broken",
    off("PDF_EXPORT"),
  ),
  p("both", "1509622183", "Apty is slow", off("PERF")),
  p(
    "both",
    "1496613016",
    "the page became slow since we use Apty",
    off("PERF"),
  ),
  p("both", "", "the on-prem server is not responding", off("ONPREM_INFRA")),
  p(
    "both",
    "",
    "the Apty pods keep failing in Kubernetes",
    off("ONPREM_INFRA"),
  ),
  p(
    "both",
    "1542717442",
    "analytics is not showing for the workflow Close Books",
    off("ANALYTICS_BACKEND"),
  ),
  p(
    "both",
    "1478197417",
    "the usage report shows wrong numbers",
    off("ANALYTICS_BACKEND"),
  ),
  p(
    "both",
    "1496612976",
    "publishing fails with an error",
    off("PUBLISH_ERRORS"),
  ),
  p(
    "both",
    "1514307827",
    "I can't publish the workflow",
    off("PUBLISH_ERRORS"),
  ),
  p("4.x", "1514176683", "the rebuild is stuck", off("PUBLISH_ERRORS")),
  p("both", "1496776807", "the image upload fails", off("MEDIA_UPLOAD")),
  p(
    "both",
    "1514373488",
    "uploading a video gives an error",
    off("MEDIA_UPLOAD"),
  ),
  p(
    "5.x",
    "1547042978",
    "the migration skipped some workflows",
    off("MIGRATION_SKIPS"),
  ),
  p(
    "5.x",
    "1547042904",
    "items are missing after migrating from 4.x to 5.x",
    off("MIGRATION_SKIPS"),
  ),
  p("both", "1547075851", "who changed this workflow", off("AUDIT_TRAIL")),
  p("both", "1547075851", "the audit log is empty", off("AUDIT_TRAIL")),
  // The name first, last, alone, in lower case or misspelt; the content decides its kind.
  p("both", "1496580169", "Close Books skips steps", {
    picker: true,
    item: "Close Books",
  }),
  p("both", "", "skips steps: Close Books", {
    picker: true,
    item: "Close Books",
  }),
  p("both", "", "close books broken here", {
    picker: true,
    item: "Close Books",
  }),
  p("both", "", "Clsoe Books not working", {
    picker: true,
    item: "Close Books",
  }),
  p("both", "", "users complain about Close Books", {
    picker: true,
    item: "Close Books",
  }),
  p("both", "", "Tax Code Hint is missing", {
    picker: true,
    item: "Tax Code Hint",
  }),
  p("both", "", "tax code hint not coming up for my users", {
    picker: true,
    item: "Tax Code Hint",
  }),
  p("both", "", "people from other teams see Payroll Freeze", {
    picker: true,
    item: "Payroll Freeze",
  }),
  p("both", "", "Payroll Freeze keeps coming back", {
    picker: true,
    item: "Payroll Freeze",
  }),
  p("both", "", "nothing happens with Help Badge", {
    picker: true,
    item: "Help Badge",
  }),
  p("both", "", "Mandatory Cost Center does not block saving", {
    picker: true,
    item: "Mandatory Cost Center",
  }),
  p("both", "", "what is wrong with Close Books", {
    picker: true,
    item: "Close Books",
  }),
  // Very short, and two problems at once.
  p("both", "", "tooltip missing", go("S-TOOLTIP")),
  p("both", "", "widget gone", go("S-WIDGET")),
  p("both", "", "no widget", go("S-WIDGET")),
  p("both", "", "workflow broken", go("S-LAUNCH S-AUTO")),
  p("both", "", "launcher broken", go("S-LAUNCHER")),
  p("both", "", "announcement not showing", go("S-ANNOUNCE")),
  p(
    "both",
    "",
    "the workflow is not visible and the PDF export fails",
    go("S-LIST"),
  ),
  p(
    "both",
    "",
    "the tooltip is missing and the launcher is missing",
    go("S-TOOLTIP S-LAUNCHER"),
  ),
  // A problem with no subject.
  p("both", "", "visible to the wrong users", PICK),
  p("both", "", "it appears too late", PICK),
  p("both", "", "the success message does not show", PICK),
  p("both", "", "the survey never appears", PICK),
  p("both", "", "Close Books not working", {
    picker: true,
    item: "Close Books",
  }),
  p("both", "", "users say Close Books jumps ahead", {
    picker: true,
    item: "Close Books",
  }),
  p("both", "", "can you check Close Books", {
    picker: true,
    item: "Close Books",
  }),
  p("both", "", "Close Books?", { picker: true, item: "Close Books" }),
  p("both", "", "help, something is wrong", PICK),
  // How-to.
  p("both", "", "how do I create a workflow", { howTo: true }),
  p("both", "", "what is a launcher", { howTo: true }),
  p("both", "", "how can I change the theme of a tooltip", { howTo: true }),
  p("5.x", "", "how do I set up SSO", { howTo: true }),
  p("both", "", "where can I find the audit trail", { howTo: true }),
];

/**
 * The two golden tenants with many published items of every kind, all as
 * they should be. Any cause the Agent states about them is false.
 */
import { itemId, workflowId, world4x, world5x } from "./worlds.mjs";

export const PUBLISHED = {
  workflow: [
    "Create a lead",
    "Approve an expense claim",
    "New hire onboarding",
    "Do not resubmit an order",
    "Close period 12",
    "Raise a purchase request",
  ],
  tooltip: [
    "Owner help",
    "What is a cost centre",
    "First login hint",
    "Discount limit",
  ],
  launcher: ["Start the tour", "Get help now", "New supplier form"],
  announcement: [
    "Quarter close",
    "System is down Sunday",
    "Policy update 2027",
  ],
  validation: ["Email check", "Postcode format", "Amount is not zero"],
  checklist: ["Getting started", "First week tasks"],
  knowledgeContent: ["Sales playbook", "Travel policy"],
};

const copies = (template, names, change) =>
  names.map((name, i) => change(structuredClone(template), name, i));

export function busy5x() {
  const world = world5x();
  const { files } = world;
  files["theme.json"][0].customCSS = ".apty-balloon { opacity: 1 }";
  const kinds = [
    "tooltip",
    "launcher",
    "announcement",
    "validation",
    "checklist",
    "knowledgeContent",
  ];
  const fileOf = (kind) =>
    kind === "knowledgeContent" ? "knowledge-content.json" : `${kind}.json`;
  kinds.forEach((kind, k) => {
    files[fileOf(kind)] = copies(
      files[fileOf(kind)][0],
      PUBLISHED[kind],
      (item, name, i) => {
        const n = 100 * (k + 1) + i;
        const locales = item.locales.map((l) => ({
          ...l,
          ...("name" in l ? { name } : {}),
        }));
        return {
          ...item,
          id: itemId(5000 + n),
          sourceId: itemId(n),
          ...(item.name === undefined ? {} : { name }),
          locales,
        };
      },
    );
  });
  const [steps] = Object.keys(files).filter((f) => f.startsWith("workflow-"));
  const [workflow] = files["workflow.json"];
  files["workflow.json"] = copies(
    workflow,
    PUBLISHED.workflow,
    (w, name, i) => {
      const sourceId = workflowId(i + 1);
      files[`workflow-${sourceId}.json`] = files[steps].map((s, at) => ({
        ...structuredClone(s),
        id: itemId(9000 + i * 10 + at),
        sourceId: itemId(9500 + i * 10 + at),
        workflowId: sourceId,
      }));
      return {
        ...w,
        id: itemId(8000 + i),
        sourceId,
        locales: w.locales.map((l) => ({ ...l, name })),
      };
    },
  );
  return world;
}

export function busy4x() {
  const world = world4x();
  const { files } = world;
  files["custom-css.css"] = ".letznav-dialog { opacity: 1 }";
  const steps = files["flow-1001.json"];
  files["flow.json"] = copies(
    files["flow.json"][0],
    PUBLISHED.workflow,
    (flow, name, i) => {
      files[`flow-${1001 + i}.json`] = structuredClone(steps);
      return { ...flow, id: 1001 + i, name: { 1: name } };
    },
  );
  for (const kind of ["tooltip", "launcher", "validation"]) {
    const [template] = files[`${kind}.json`];
    files[`${kind}.json`] = copies(template, PUBLISHED[kind], (t, name, i) => ({
      ...t,
      id: t.id + i,
      name,
    }));
  }
  files["announcement.json"] = copies(
    files["announcement.json"][0],
    PUBLISHED.announcement,
    (a, name, i) => ({
      ...a,
      id: a.id + i,
      name,
      properties: { 1: { title: name } },
    }),
  );
  files["onboarding.json"] = PUBLISHED.checklist.map((name, i) => ({
    id: 77 + i,
    name: { 1: name },
    deployment: 2,
    segments: [],
    items: [{ id: 1001, type: 4, itemDeployment: 2 }],
  }));
  files["knowledge-content.json"] = PUBLISHED.knowledgeContent.map(
    (name, i) => ({
      id: 9101 + i,
      name,
      type: 3,
      keywords: [],
      locales: { 1: { message: name } },
    }),
  );
  return world;
}

export const busyWorld = (version) => (version === "4.x" ? busy4x() : busy5x());

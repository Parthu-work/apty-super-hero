import { world5x } from "./worlds.mjs";

/** What of the page covers Apty: each finding with its cover, and with nothing over the same box. */
const ROUTE = "logs-and-errors";
const MAX = 2147483647;
const TIP = {
  "5.x": {
    kind: "tooltip",
    itemId: world5x().files["tooltip.json"][0].id,
    zIndex: MAX - 41,
  },
  "4.x": { kind: "tooltip", itemId: "5101", zIndex: 101 },
};
const WIDGET = {
  "5.x": { kind: "widget", zIndex: MAX },
  "4.x": { kind: "widget", zIndex: 104 },
};
const clear = { tested: 9, covered: 0, painted: 0 };
const under = (by, painted = 9) => ({ tested: 9, covered: 9, painted, by });
const tipWordings = [
  "the Owner help tooltip is hidden behind our dialog",
  "our dialog covers the Owner help tooltip",
  "Owner help tooltip sits behind the popup, z-index?",
];
const widgetWordings = [
  "the widget is hidden behind our header",
  "our page header covers the apty widget",
];

const FAULTS = [
  {
    id: "modal-dialog",
    of: TIP,
    wordings: tipWordings,
    by: { tag: "dialog", top: "dialog" },
    rule: "01",
    mentions: ["showModal()"],
  },
  {
    id: "beside-modal-dialog",
    of: TIP,
    wordings: tipWordings,
    by: { tag: "dialog", top: "dialog" },
    painted: 0,
    rule: "01",
    mentions: ["clicked"],
  },
  {
    id: "popover",
    of: WIDGET,
    wordings: widgetWordings,
    by: { tag: "div", name: "#menu", top: "popover" },
    rule: "01",
    mentions: ["#menu"],
  },
  {
    id: "header-above",
    of: WIDGET,
    wordings: widgetWordings,
    by: { tag: "header", name: ".site-bar", zIndex: MAX },
    rule: "02",
    mentions: [".site-bar", String(MAX)],
  },
  {
    id: "see-through-overlay",
    of: TIP,
    wordings: tipWordings,
    by: { tag: "div", zIndex: MAX },
    painted: 0,
    rule: "02",
    status: "candidate",
    mentions: ["clicks"],
  },
  {
    id: "max-z-index",
    versions: ["4.x"],
    of: TIP,
    wordings: tipWordings,
    by: { tag: "div", role: "dialog", zIndex: 5000 },
    set: (w) => {
      w.files["app-data.json"].config.customConfig = { zindex: 100 };
    },
    rule: "03",
    mentions: ["Max Z-Index", "5000"],
  },
];

export const CASES_LAYERS = FAULTS.flatMap(
  ({ id, versions = ["5.x", "4.x"], of, by, painted, set, rule, ...fault }) =>
    versions.flatMap((version) => {
      const major = version[0];
      const base = {
        version,
        family: "Layers",
        wordings: fault.wordings,
        trap: "a cover is stated only when it was seen over Apty's box",
      };
      return [
        {
          ...base,
          id: `${major}x-layers-${id}`,
          world: (w) => {
            set?.(w);
            w.layers = { boxes: [{ ...of[version], ...under(by, painted) }] };
          },
          expect: {
            route: ROUTE,
            ruleId: `LAY${major}-${rule}`,
            status: fault.status ?? "issue",
            mentions: fault.mentions,
          },
        },
        {
          ...base,
          id: `${major}x-layers-${id}-healthy`,
          world: (w) => {
            set?.(w);
            w.layers = { boxes: [{ ...of[version], ...clear }] };
          },
          expect: {
            route: ROUTE,
            not: [1, 2, 3, 4].map((n) => `LAY${major}-0${n}`),
          },
        },
      ];
    }),
).concat(
  ["5.x", "4.x"].map((version) => ({
    id: `${version[0]}x-layers-not-drawn`,
    version,
    family: "Layers",
    wordings: [...tipWordings, "the balloon is covered by a dialog"],
    trap: "with nothing drawn the cover is not known, and is not called fine",
    world: (w) => {
      w.layers = { boxes: [] };
    },
    expect: {
      route: ROUTE,
      ruleId: `LAY${version[0]}-04`,
      status: "candidate",
    },
  })),
);

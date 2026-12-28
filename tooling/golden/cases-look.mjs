import { APTY_LIGHT, itemId, theme4x, theme5x } from "./worlds.mjs";

/** How Apty looks: each check of the themes and custom CSS, with its fault and without. */
const item = (world, file, index = 0) => world.files[file][index];
const LOGS = "logs-and-errors";
const stated = (status, ruleId, more = {}) => ({
  route: LOGS,
  ruleId,
  status,
  ...more,
});
const own5x = (world) => item(world, "theme.json");
const own4x = (world) => world.files["themes.json"].themes[0];
const NOWHERE = itemId(999);
const colour = [
  "the Owner help tooltip has the wrong colour",
  "wrong theme on the Owner help tooltip",
];
const css = [
  "the custom CSS is not applied to the Owner help tooltip",
  "our custom css has no effect, the css is ignored on Owner help tooltip",
];

const FAULTS_5X = [
  {
    id: "theme-not-published",
    wordings: colour,
    broken: (w) => {
      item(w, "tooltip.json").themeId = NOWHERE;
    },
    healthy: (w) => {
      item(w, "tooltip.json").themeId = own5x(w).id;
    },
    expect: stated("issue", "TH5-01", { mentions: ["Default"] }),
  },
  {
    id: "still-on-apty-light",
    wordings: [
      ...colour,
      "after migrating to 5.x our theme colours are gone on the Owner help tooltip",
    ],
    broken: (w) => {
      item(w, "tooltip.json").themeId = APTY_LIGHT;
    },
    healthy: () => {},
    expect: stated("candidate", "TH5-02", { mentions: ["Apty Light"] }),
  },
  {
    id: "another-theme-changed",
    wordings: [
      "I changed the theme colours but the Owner help tooltip still has the old colours",
      "we updated our theme and the Owner help tooltip keeps the wrong colour",
    ],
    broken: (w) => {
      w.files["theme.json"].push(theme5x(2, "Campaign"));
      item(w, "tooltip.json").themeId = theme5x(2, "").id;
    },
    healthy: (w) => {
      w.files["theme.json"].push(theme5x(2, "Campaign"));
    },
    expect: stated("candidate", "TH5-02", { mentions: ["Campaign"] }),
  },
  {
    id: "font-not-available",
    wordings: [
      "the widget has the wrong font",
      "our brand font is not used, the font is wrong in the balloons",
    ],
    broken: (w) => {
      own5x(w).typography = {
        ...own5x(w).typography,
        fontFamily: "Brand Sans",
      };
    },
    healthy: () => {},
    expect: stated("issue", "TH5-04", { mentions: ["Brand Sans"] }),
  },
  {
    id: "no-custom-css",
    wordings: css,
    broken: () => {},
    healthy: (w) => {
      own5x(w).customCSS = ".apty-balloon { border-width: 3px }";
    },
    expect: stated("issue", "TH5-05"),
  },
  {
    id: "text-colour-replaced",
    wordings: [
      "the text colour is wrong in the balloons",
      "the text in the Owner help tooltip has the wrong colour",
    ],
    broken: (w) => {
      own5x(w).typography = {
        ...own5x(w).typography,
        textPrimaryColor: "#CCCCCC",
      };
    },
    healthy: () => {},
    expect: stated("issue", "TH5-06", { mentions: ["black"] }),
  },
  {
    id: "background-shifted",
    wordings: colour,
    broken: (w) => {
      own5x(w).dialog = { backgroundColor: "#101828" };
    },
    healthy: (w) => {
      own5x(w).dialog = { backgroundColor: "#101828" };
      own5x(w).mode = "DARK";
      own5x(w).typography = {
        ...own5x(w).typography,
        textPrimaryColor: "#FFFFFF",
      };
    },
    expect: stated("candidate", "TH5-06", { mentions: ["90%"] }),
  },
  {
    id: "button-colour",
    wordings: [
      "the button colour is wrong in our workflows",
      "the buttons of the balloons have the wrong colour",
    ],
    broken: (w) => {
      own5x(w).palette = { primary: "#0B5FFF", secondary: "#FF7A00" };
    },
    healthy: () => {},
    expect: stated("candidate", "TH5-07", { mentions: ["#FF7A00"] }),
  },
  {
    id: "no-default-theme",
    wordings: [
      "the Apty widget is missing on our CRM",
      "the widget is not showing",
    ],
    broken: (w) => {
      w.files["app-data.json"].defaultThemeId = NOWHERE;
    },
    healthy: () => {},
    expect: { route: "widget-not-visible", ruleId: "LD5-02", status: "issue" },
  },
];

const FAULTS_4X = [
  {
    id: "theme-not-published",
    wordings: [...colour, "the Owner help tooltip icon is blank"],
    broken: (w) => {
      item(w, "tooltip.json").themeId = 404;
    },
    healthy: (w) => {
      item(w, "tooltip.json").themeId = 71;
    },
    expect: stated("issue", "TH4-01"),
  },
  {
    id: "themes-file-missing",
    wordings: ["our theme colours are gone", "the balloon is unstyled"],
    broken: (w) => {
      w.files["themes.json"] = { $status: "http_error", httpStatus: 404 };
    },
    healthy: () => {},
    expect: stated("candidate", "TH4-07"),
  },
  {
    id: "no-default-theme",
    wordings: ["our theme colours are gone", "the widget has the wrong colour"],
    broken: (w) => {
      own4x(w).isDefault = false;
    },
    healthy: () => {},
    expect: stated("candidate", "TH4-07"),
  },
  {
    id: "still-on-built-in-theme",
    wordings: colour,
    broken: (w) => {
      w.files["themes.json"].themes.push(
        theme4x(72, "Apty Light", { isOTB: true }),
      );
      item(w, "tooltip.json").themeId = 72;
    },
    healthy: (w) => {
      w.files["themes.json"].themes.push(
        theme4x(72, "Apty Light", { isOTB: true }),
      );
    },
    expect: stated("candidate", "TH4-02", { mentions: ["Apty Light"] }),
  },
  {
    id: "no-custom-css",
    wordings: css,
    broken: () => {},
    healthy: (w) => {
      own4x(w).customCSS = ".letznav-dialog { border-width: 3px }";
    },
    expect: stated("issue", "TH4-04"),
  },
  {
    id: "css-on-the-page",
    wordings: [
      "our page looks broken since Apty was added",
      "the Apty css changes the buttons of our page",
    ],
    broken: (w) => {
      w.files["custom-css.css"] =
        "button { border-radius: 0 }\n.letznav-dialog { color: red }";
    },
    healthy: (w) => {
      w.files["custom-css.css"] = ".letznav-dialog { color: red }";
    },
    expect: stated("candidate", "TH4-06", { mentions: ["button"] }),
  },
  {
    id: "css-not-on-validation-icon",
    wordings: [
      "the custom css is not applied to the validation icon",
      "our css is ignored on the validation icons",
    ],
    release: ["4.29.10", "4.29.11"],
    world: (w) => {
      own4x(w).customCSS = ".letznav-badge-indicator { opacity: 0.5 }";
    },
    expect: stated("issue", "TH4-05", { mentions: ["4.29.11"] }),
  },
];

const pairs = (version, faults) =>
  faults.flatMap(({ id, broken, healthy, world, release, expect, ...more }) => {
    const name = `${version[0]}x-look-${id}`;
    const base = { ...more, version, family: "Look" };
    const on = (clientVersion) => (w) => {
      world(w);
      w.page4x.snippet = { selfHosted: null, regExpUrl: null, clientVersion };
    };
    return [
      {
        ...base,
        id: name,
        world: release ? on(release[0]) : broken,
        expect,
      },
      {
        ...base,
        id: `${name}-healthy`,
        trap: "the same question where the check finds nothing wrong",
        world: release ? on(release[1]) : healthy,
        expect: { route: expect.route, not: [expect.ruleId] },
      },
    ];
  });

export const CASES_LOOK = [
  ...pairs("5.x", FAULTS_5X),
  ...pairs("4.x", FAULTS_4X),
  ...["5.x", "4.x"].map((version) => ({
    id: `${version[0]}x-look-page-css`,
    version,
    family: "Look",
    wordings: [
      "the css of our page changes how the balloons look",
      "the host page css overrides the colours of our tooltips",
    ],
    trap: "the page's CSS reaches 4.x content and never 5.x content",
    world: () => {},
    expect:
      version === "4.x"
        ? stated("candidate", "TH4-08")
        : { route: LOGS, not: ["TH5-05", "TH5-01"] },
  })),
  {
    id: "5x-look-page-not-restyled",
    version: "5.x",
    family: "Look",
    wordings: [
      "our page looks broken since Apty was added",
      "the Apty css changes the buttons of our page",
    ],
    trap: "a 5.x theme cannot reach the page, so no theme is to blame",
    world: () => {},
    expect: { route: LOGS, not: ["TH5-01", "TH5-02", "TH5-05", "TH5-06"] },
  },
];

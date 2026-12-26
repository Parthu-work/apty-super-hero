/**
 * Cases whose answers arrive with a later change. The runner reports them as
 * "not yet run", never as a pass. To switch one on, remove `needs` once the
 * change is in, and correct `expect` if its ids turned out different.
 */
const handoff = (handoffId) => ({ route: "handoff", handoffId });
const both = ["4.x", "5.x"];

const HANDOFFS = [
  [
    "MOBILE",
    both,
    ["1547141791", "1547207564"],
    [
      "how do I get Apty running inside our iPhone app?",
      "guides don't show in the Android app",
    ],
  ],
  [
    "DESKTOP_WIDGET",
    ["5.x"],
    ["1546454017", "1547043331"],
    [
      "the desktop widget doesn't open on Windows",
      "Apty is not showing over our desktop application",
    ],
  ],
  [
    "ADMIN_ACCESS",
    ["5.x"],
    ["1547206802", "1547043038"],
    [
      "a colleague can't log in to Apty Admin",
      "an author has lost access to an application in Admin",
    ],
  ],
  [
    "STUDIO_SESSION",
    ["5.x"],
    ["1547043012", "1546453492"],
    [
      "Studio keeps signing me out while I author",
      "Apty Studio won't open on our site",
    ],
  ],
  [
    "SSO",
    ["5.x"],
    ["1547075775", "1547075799"],
    [
      "single sign-on to Apty fails with an error",
      "SAML login loops back to the sign-in page",
    ],
  ],
  [
    "POLICY_ROLLOUT",
    both,
    ["1496286212", "1497169921"],
    [
      "how does IT push the Apty extension to everyone?",
      "the extension isn't installing by group policy",
    ],
  ],
  [
    "PERF",
    both,
    ["1509622183", "1496613016"],
    [
      "our site became slow after Apty was added",
      "Apty is using a lot of memory",
    ],
  ],
  [
    "PDF_EXPORT",
    both,
    ["1509622545", "1496776847"],
    [
      "exporting a workflow to PDF fails",
      "the exported PDF has no screenshots",
    ],
  ],
  [
    "MEDIA_UPLOAD",
    both,
    ["1496776807", "1514373488"],
    ["I can't upload a video to a step", "image upload in Studio fails"],
  ],
  [
    "ANALYTICS_BACKEND",
    both,
    ["1542717442", "1478197417"],
    [
      "the analytics numbers look wrong for last week",
      "no usage data in Apty Insights",
    ],
  ],
  [
    "PUBLISH_ERRORS",
    both,
    ["1496612976", "1514307827"],
    ["publishing fails with an error", "publish to production is stuck"],
  ],
  [
    "MIGRATION_SKIPS",
    ["5.x"],
    ["1547042978", "1547042904"],
    [
      "some workflows were skipped in the 4.x to 5.x migration",
      "the migration left tooltips behind",
    ],
  ],
  [
    "AUDIT_TRAIL",
    ["5.x"],
    ["1547075851"],
    [
      "who changed this workflow last week?",
      "I need the audit log for a deleted tooltip",
    ],
  ],
];

export const CASES_LATER = HANDOFFS.flatMap(
  ([id, versions, pageIds, wordings]) =>
    versions.map((version) => ({
      id: `${version[0]}x-handoff-${id.toLowerCase().replaceAll("_", "-")}`,
      version,
      family: "Hand-offs",
      needs: "PR2",
      wordings,
      expect: handoff(id),
      pageIds,
    })),
);

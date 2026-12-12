/**
 * The `os`, `browser`, `device` and `country` rule sources, which the 5.x
 * player reads with ua-parser-js and a timezone table
 * (rules-engine `browser-context.ts:12-53@3f3adba`). The Agent adds no
 * dependency for them (D-UA): it tells the common families apart, and a
 * value it cannot tell is left out, so a condition on it is "?".
 */

export interface Platform {
  os: Record<string, string>;
  browser: Record<string, string>;
  device: Record<string, string>;
}

const first = (re: RegExp, ua: string) => re.exec(ua)?.[1];

function osOf(ua: string): Record<string, string> {
  const windows = first(/Windows NT ([\d.]+)/, ua);
  // ua-parser-js 2 names NT 10.0 "10" (Windows 11 sends the same token).
  if (windows)
    return {
      name: "Windows",
      ...(windows === "10.0" ? { version: "10" } : {}),
    };
  const android = first(/Android ([\d.]+)/, ua);
  if (android) return { name: "Android", version: android };
  const ios = first(/(?:iPhone|iPad|iPod).*?OS (\d+(?:_\d+)*)/, ua);
  if (ios) return { name: "iOS", version: ios.replace(/_/g, ".") };
  const mac = first(/Mac OS X (\d+(?:[_.]\d+)*)/, ua);
  if (mac) return { name: "macOS", version: mac.replace(/_/g, ".") };
  if (/CrOS/.test(ua)) return { name: "Chrome OS" };
  if (/Linux/.test(ua)) return { name: "Linux" };
  return {};
}

function browserOf(ua: string): Record<string, string> {
  const pick = (name: string, re: RegExp) => {
    const version = first(re, ua);
    return version
      ? { name, version, major: version.split(".")[0] ?? version }
      : undefined;
  };
  return (
    pick("Edge", /Edg\/([\d.]+)/) ??
    pick("Opera", /OPR\/([\d.]+)/) ??
    pick("Firefox", /Firefox\/([\d.]+)/) ??
    pick("Chrome", /Chrome\/([\d.]+)/) ??
    (/Safari\//.test(ua) ? pick("Safari", /Version\/([\d.]+)/) : undefined) ??
    {}
  );
}

function deviceOf(ua: string): Record<string, string> {
  if (/iPad|Tablet/.test(ua)) return { type: "tablet" };
  if (/Mobi|iPhone|Android/.test(ua)) return { type: "mobile" };
  // browser-context.ts:45-48: no type reported means desktop.
  return { type: "desktop" };
}

export function platformOf(userAgent: string): Platform {
  return {
    os: osOf(userAgent),
    browser: browserOf(userAgent),
    device: deviceOf(userAgent),
  };
}

/** The common timezones' countries, as `getCountryForTimezone` names them; other zones are not told. */
const COUNTRY_OF_ZONE: Record<string, string> = {
  "America/New_York": "United States of America",
  "America/Chicago": "United States of America",
  "America/Denver": "United States of America",
  "America/Los_Angeles": "United States of America",
  "America/Phoenix": "United States of America",
  "America/Toronto": "Canada",
  "America/Vancouver": "Canada",
  "America/Mexico_City": "Mexico",
  "America/Sao_Paulo": "Brazil",
  "Europe/London": "United Kingdom",
  "Europe/Dublin": "Ireland",
  "Europe/Paris": "France",
  "Europe/Berlin": "Germany",
  "Europe/Madrid": "Spain",
  "Europe/Rome": "Italy",
  "Europe/Amsterdam": "Netherlands",
  "Europe/Brussels": "Belgium",
  "Europe/Zurich": "Switzerland",
  "Europe/Stockholm": "Sweden",
  "Europe/Warsaw": "Poland",
  "Asia/Kolkata": "India",
  "Asia/Calcutta": "India",
  "Asia/Singapore": "Singapore",
  "Asia/Tokyo": "Japan",
  "Asia/Shanghai": "China",
  "Asia/Hong_Kong": "Hong Kong",
  "Asia/Dubai": "United Arab Emirates",
  "Australia/Sydney": "Australia",
  "Australia/Melbourne": "Australia",
  "Pacific/Auckland": "New Zealand",
};

export function countryOfTimezone(zone: string | undefined): string | null {
  return (zone && COUNTRY_OF_ZONE[zone]) || null;
}

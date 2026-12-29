/*
 * Names for the place codes the host's IP lookup gives (ISO 3166 country and region codes),
 * and an approximate centre for each Indian state / territory: older sign-ins were saved
 * without a map position, so they're shown at their state's centre.
 */

/** ISO 3166-2:IN code → name and approximate centre [lat, lon]. Old and new codes both listed. */
const IN_REGIONS: Record<string, [string, number, number]> = {
  AN: ["Andaman and Nicobar Islands", 11.7, 92.7],
  AP: ["Andhra Pradesh", 15.9, 79.7],
  AR: ["Arunachal Pradesh", 28.2, 94.7],
  AS: ["Assam", 26.2, 92.9],
  BR: ["Bihar", 25.1, 85.3],
  CH: ["Chandigarh", 30.73, 76.78],
  CT: ["Chhattisgarh", 21.3, 81.9],
  CG: ["Chhattisgarh", 21.3, 81.9],
  DH: ["Dadra and Nagar Haveli and Daman and Diu", 20.4, 72.9],
  DN: ["Dadra and Nagar Haveli and Daman and Diu", 20.4, 72.9],
  DD: ["Dadra and Nagar Haveli and Daman and Diu", 20.4, 72.9],
  DL: ["Delhi", 28.65, 77.2],
  GA: ["Goa", 15.4, 74.0],
  GJ: ["Gujarat", 22.3, 71.2],
  HR: ["Haryana", 29.1, 76.1],
  HP: ["Himachal Pradesh", 31.9, 77.2],
  JK: ["Jammu and Kashmir", 33.8, 75.0],
  JH: ["Jharkhand", 23.6, 85.3],
  KA: ["Karnataka", 15.3, 75.7],
  KL: ["Kerala", 10.5, 76.3],
  LA: ["Ladakh", 34.2, 77.6],
  LD: ["Lakshadweep", 10.6, 72.6],
  MP: ["Madhya Pradesh", 23.5, 78.0],
  MH: ["Maharashtra", 19.4, 76.0],
  MN: ["Manipur", 24.7, 93.9],
  ML: ["Meghalaya", 25.5, 91.4],
  MZ: ["Mizoram", 23.2, 92.9],
  NL: ["Nagaland", 26.1, 94.6],
  OR: ["Odisha", 20.5, 84.4],
  OD: ["Odisha", 20.5, 84.4],
  PY: ["Puducherry", 11.9, 79.8],
  PB: ["Punjab", 31.1, 75.4],
  RJ: ["Rajasthan", 27.0, 74.2],
  SK: ["Sikkim", 27.5, 88.5],
  TN: ["Tamil Nadu", 11.1, 78.7],
  TG: ["Telangana", 17.9, 79.0],
  TS: ["Telangana", 17.9, 79.0],
  TR: ["Tripura", 23.9, 91.9],
  UP: ["Uttar Pradesh", 26.8, 80.9],
  UT: ["Uttarakhand", 30.1, 79.0],
  UK: ["Uttarakhand", 30.1, 79.0],
  WB: ["West Bengal", 23.0, 87.9],
};

const countryNames = (() => {
  try {
    return new Intl.DisplayNames(["en"], { type: "region" });
  } catch {
    return null;
  }
})();

/** "India" from "IN" (the code itself when unknown). */
export function countryName(code: string | null): string {
  if (!code) return "Unknown";
  if (/^[A-Z]{2}$/i.test(code)) {
    try {
      return countryNames?.of(code.toUpperCase()) ?? code;
    } catch {}
  }
  return code;
}

/** "Kerala" from IN + KL; other countries: "CA, United States". */
export function regionName(country: string | null, region: string | null): string {
  if (!region) return `${countryName(country)} (region unknown)`;
  if (country === "IN") return IN_REGIONS[region.toUpperCase()]?.[0] ?? region;
  return `${region}, ${countryName(country)}`;
}

/** Approximate centre of a region, when listed (Indian states only). */
export function regionCentre(country: string | null, region: string | null): [number, number] | null {
  if (country !== "IN" || !region) return null;
  const r = IN_REGIONS[region.toUpperCase()];
  return r ? [r[1], r[2]] : null;
}

/*
 * Names for the place codes the host's IP lookup gives (ISO 3166 country and region codes),
 * and approximate centres for Indian states, Gulf regions and countries: older sign-ins were
 * saved without a map position, so they're shown at their region's or country's centre.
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


/** Regions of the Gulf countries (most users outside India): code → name and centre [lat, lon]. */
const GULF_REGIONS: Record<string, Record<string, [string, number, number]>> = {
  AE: {
    AZ: ["Abu Dhabi", 24.45, 54.4], AJ: ["Ajman", 25.4, 55.5], FU: ["Fujairah", 25.13, 56.33], SH: ["Sharjah", 25.35, 55.4],
    DU: ["Dubai", 25.2, 55.27], RK: ["Ras Al Khaimah", 25.79, 55.94], UQ: ["Umm Al Quwain", 25.56, 55.6],
  },
  SA: {
    "01": ["Riyadh", 24.7, 46.7], "02": ["Makkah", 21.5, 39.5], "03": ["Madinah", 24.5, 39.6], "04": ["Eastern Province", 26.4, 50.0],
    "05": ["Al-Qassim", 26.3, 43.9], "06": ["Ha'il", 27.5, 41.7], "07": ["Tabuk", 28.4, 36.6], "08": ["Northern Borders", 30.97, 41.0],
    "09": ["Jazan", 16.9, 42.6], "10": ["Najran", 17.5, 44.1], "11": ["Al Bahah", 20.0, 41.5], "12": ["Al Jawf", 29.9, 40.2], "14": ["Asir", 18.2, 42.5],
  },
  QA: {
    DA: ["Doha", 25.29, 51.53], KH: ["Al Khor", 25.68, 51.5], WA: ["Al Wakrah", 25.17, 51.6], RA: ["Al Rayyan", 25.25, 51.42],
    US: ["Umm Salal", 25.4, 51.4], ZA: ["Al Daayen", 25.55, 51.45], MS: ["Al Shamal", 26.1, 51.2],
  },
  KW: {
    KU: ["Kuwait City", 29.37, 47.98], HA: ["Hawalli", 29.33, 48.03], FA: ["Farwaniya", 29.28, 47.96], AH: ["Ahmadi", 29.08, 48.08],
    JA: ["Jahra", 29.34, 47.66], MU: ["Mubarak Al-Kabeer", 29.19, 48.1],
  },
  OM: {
    MA: ["Muscat", 23.59, 58.4], BJ: ["South Batinah", 23.4, 57.4], BS: ["North Batinah", 24.3, 56.7], BA: ["Al Batinah", 23.9, 57.0],
    DA: ["Ad Dakhiliyah", 22.9, 57.5], ZU: ["Dhofar", 17.0, 54.1], SJ: ["South Sharqiyah", 22.0, 59.0], SS: ["North Sharqiyah", 22.5, 58.5],
    WU: ["Al Wusta", 19.9, 56.5], ZA: ["Ad Dhahirah", 23.2, 56.5], BU: ["Al Buraimi", 24.25, 55.8], MU: ["Musandam", 26.2, 56.25],
  },
  BH: { "13": ["Capital", 26.22, 50.58], "14": ["Southern", 25.95, 50.55], "15": ["Muharraq", 26.26, 50.62], "17": ["Northern", 26.15, 50.48] },
};

/**
 * Approximate centre [lat, lon] of each country, weighted towards where people live (so the
 * Gulf states sit on their cities). For sign-ins saved without a map position.
 */
const COUNTRY_CENTRES: Record<string, [number, number]> = {
  IN: [21.0, 78.5], AE: [24.9, 55.1], SA: [24.4, 45.5], QA: [25.3, 51.5], KW: [29.3, 47.9], OM: [23.4, 57.8], BH: [26.1, 50.55],
  PK: [30.0, 70.0], BD: [23.8, 90.3], LK: [7.6, 80.7], NP: [28.2, 84.0], BT: [27.4, 90.4], MV: [3.2, 73.2], AF: [34.0, 66.0],
  CN: [32.0, 110.0], HK: [22.32, 114.17], MO: [22.2, 113.55], TW: [23.7, 121.0], JP: [36.2, 138.3], KR: [36.5, 127.8],
  SG: [1.35, 103.82], MY: [3.5, 102.0], ID: [-2.5, 115.0], TH: [15.0, 101.0], VN: [16.0, 107.0], PH: [12.5, 122.0],
  MM: [21.0, 96.0], KH: [12.5, 105.0], LA: [18.5, 103.0], BN: [4.5, 114.7], MN: [47.0, 104.0],
  KZ: [48.0, 67.0], UZ: [41.3, 64.5], TM: [39.0, 59.5], KG: [41.5, 74.5], TJ: [38.8, 71.0],
  IR: [32.5, 53.7], IQ: [33.2, 43.7], SY: [35.0, 38.5], JO: [31.5, 36.0], LB: [33.9, 35.8], IL: [31.5, 34.9], PS: [31.9, 35.2],
  YE: [15.5, 47.5], TR: [39.0, 35.0], CY: [35.0, 33.2], GE: [42.0, 43.5], AM: [40.2, 44.8], AZ: [40.4, 47.7],
  EG: [27.5, 30.8], SD: [15.5, 32.5], LY: [27.0, 17.0], TN: [34.0, 9.5], DZ: [28.0, 2.6], MA: [32.0, -6.5],
  NG: [9.1, 8.7], GH: [7.9, -1.0], KE: [0.0, 37.9], TZ: [-6.4, 34.9], UG: [1.4, 32.3], ET: [9.1, 40.5], RW: [-1.9, 29.9],
  ZA: [-29.0, 25.0], ZW: [-19.0, 29.8], ZM: [-13.1, 27.8], MZ: [-18.7, 35.5], MU: [-20.3, 57.6], SC: [-4.7, 55.5],
  SN: [14.5, -14.5], CI: [7.5, -5.5], CM: [5.7, 12.4], AO: [-12.3, 17.5], CD: [-2.9, 23.7], DJ: [11.8, 42.6], SO: [5.2, 46.2],
  GB: [53.0, -1.8], IE: [53.3, -7.9], FR: [46.6, 2.4], DE: [51.1, 10.4], NL: [52.2, 5.3], BE: [50.6, 4.6], LU: [49.8, 6.1],
  CH: [46.8, 8.2], AT: [47.6, 14.1], IT: [42.8, 12.6], ES: [40.3, -3.7], PT: [39.6, -8.0], DK: [56.0, 9.5], NO: [61.0, 9.0],
  SE: [60.5, 15.5], FI: [62.5, 25.8], IS: [64.9, -18.6], PL: [52.0, 19.4], CZ: [49.8, 15.5], SK: [48.7, 19.7], HU: [47.2, 19.4],
  RO: [45.9, 24.9], BG: [42.7, 25.5], GR: [39.0, 22.0], RS: [44.0, 20.9], HR: [45.1, 15.2], SI: [46.1, 14.8], BA: [44.2, 17.8],
  AL: [41.2, 20.0], MK: [41.6, 21.7], ME: [42.7, 19.3], MT: [35.9, 14.4], UA: [49.0, 31.4], BY: [53.7, 28.0], MD: [47.2, 28.5],
  LT: [55.2, 23.9], LV: [56.9, 24.6], EE: [58.6, 25.0], RU: [56.0, 40.0],
  US: [39.0, -96.0], CA: [50.0, -95.0], MX: [23.0, -102.0], GT: [15.6, -90.3], CR: [9.9, -84.0], PA: [8.6, -80.1],
  CU: [21.7, -79.0], JM: [18.1, -77.3], DO: [18.9, -70.5], PR: [18.2, -66.5], TT: [10.5, -61.3],
  BR: [-14.2, -51.9], AR: [-34.6, -64.0], CL: [-33.5, -70.8], CO: [4.6, -74.1], PE: [-9.2, -75.0], VE: [8.0, -66.0],
  EC: [-1.8, -78.2], BO: [-16.3, -63.6], PY: [-23.4, -58.4], UY: [-32.5, -55.8], GY: [5.0, -58.9],
  AU: [-30.0, 145.0], NZ: [-40.9, 174.9], FJ: [-17.7, 178.1], PG: [-6.3, 145.0],
};

const gulf = (country: string | null, region: string | null) =>
  country && region ? GULF_REGIONS[country.toUpperCase()]?.[region.toUpperCase()] ?? null : null;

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

/** "Kerala" from IN + KL, "Dubai, United Arab Emirates" from AE + DU; else "CA, United States". */
export function regionName(country: string | null, region: string | null): string {
  if (!region) return `${countryName(country)} (region unknown)`;
  if (country === "IN") return IN_REGIONS[region.toUpperCase()]?.[0] ?? region;
  const g = gulf(country, region);
  if (g) return `${g[0]}, ${countryName(country)}`;
  // A bare number ("SA 01") means nothing to a reader: the country alone.
  if (/^\d+$/.test(region)) return countryName(country);
  return `${region}, ${countryName(country)}`;
}

/** Approximate centre of a region, when listed (Indian states and Gulf regions). */
export function regionCentre(country: string | null, region: string | null): [number, number] | null {
  if (!region) return null;
  if (country === "IN") {
    const r = IN_REGIONS[region.toUpperCase()];
    return r ? [r[1], r[2]] : null;
  }
  const g = gulf(country, region);
  return g ? [g[1], g[2]] : null;
}

/** Approximate centre of a country, when listed. */
export function countryCentre(country: string | null): [number, number] | null {
  return (country && COUNTRY_CENTRES[country.toUpperCase()]) || null;
}

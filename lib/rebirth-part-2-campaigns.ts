export type RegistrationCampaignConfig = {
  city: string;
  country: string;
  countryCode: string;
  venue: string;
  showDate: string; // YYYY-MM-DD
  source: string;
  metaCampaignId: string;
  manualAdSpendTotal?: number;
  manualAdSpendToday?: number;
};

// Rebirth Tour Part 2 (May 2027). Each city's Shopify registration page posts
// `source` to /api/registration. metaCampaignId holds each city's Meta ad set ID
// (campaign "Rebirth Part 2 - Registrations", 120250415656840724).
export const REBIRTH_PART_2_CAMPAIGNS: RegistrationCampaignConfig[] = [
  { city: "Antwerp", country: "Belgium", countryCode: "BE", venue: "Kavka", showDate: "2027-05-06", source: "antwerp_lp", metaCampaignId: "120250415657320724" },
  { city: "Paris", country: "France", countryCode: "FR", venue: "Casino Noveau", showDate: "2027-05-07", source: "paris_lp", metaCampaignId: "120250415924480724" },
  { city: "Frankfurt", country: "Germany", countryCode: "DE", venue: "Ponyhof", showDate: "2027-05-09", source: "frankfurt_lp", metaCampaignId: "120250415924600724" },
  { city: "Nuremberg", country: "Germany", countryCode: "DE", venue: "Z-bau", showDate: "2027-05-11", source: "nuremberg_lp", metaCampaignId: "120250415924690724" },
  { city: "Vienna", country: "Austria", countryCode: "AT", venue: "Flucc", showDate: "2027-05-12", source: "vienna_lp", metaCampaignId: "120250415924650724" },
  { city: "Prague", country: "Czechia", countryCode: "CZ", venue: "Cafe Vlese", showDate: "2027-05-13", source: "prague_lp", metaCampaignId: "120250415924680724" },
  { city: "Leipzig", country: "Germany", countryCode: "DE", venue: "Naumanns Tanzlokal", showDate: "2027-05-15", source: "leipzig_lp", metaCampaignId: "120250415924560724" },
  { city: "Utrecht", country: "Netherlands", countryCode: "NL", venue: "Dbs", showDate: "2027-05-19", source: "utrecht_lp", metaCampaignId: "120250415924550724" },
  { city: "Den Haag", country: "Netherlands", countryCode: "NL", venue: "Pip", showDate: "2027-05-22", source: "denhaag_lp", metaCampaignId: "" },
  { city: "Dortmund", country: "Germany", countryCode: "DE", venue: "FZW", showDate: "2027-05-25", source: "dortmund_lp", metaCampaignId: "120250415924670724" },
  { city: "Arnhem", country: "Netherlands", countryCode: "NL", venue: "Luxor", showDate: "2027-05-26", source: "arnhem_lp", metaCampaignId: "120250415924630724" },
  { city: "Eindhoven", country: "Netherlands", countryCode: "NL", venue: "Effenaar", showDate: "2027-05-28", source: "eindhoven_lp", metaCampaignId: "120250415924530724" },
  { city: "Groningen", country: "Netherlands", countryCode: "NL", venue: "Huize Maas", showDate: "2027-05-29", source: "groningen_lp", metaCampaignId: "120250415924660724" },
];

const KNOWN_SOURCES = new Set(
  REBIRTH_PART_2_CAMPAIGNS.map((campaign) => campaign.source)
);

export function isKnownRegistrationSource(source: string) {
  return KNOWN_SOURCES.has(source);
}

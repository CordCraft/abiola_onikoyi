// The five Xceler8 startups Abiola mentors, from the NASENI cohort sheet
// (Xceler8_Cohort_1_Mentor_Matching_ADC). The full profiles used for AI reviews live in
// Nik Clean (src/mentor/startups.js); this is the short list for the dashboard.
export const SHEET_URL = "https://docs.google.com/spreadsheets/d/1daTliBcRoTmzTXGpFKsh-VCKg9h7E1yBpjrNC0tbDPs/edit";

export type Xceler8Startup = { id: string; sn: number; name: string | null; product: string; sector: string; video: string | null };

export const STARTUPS: Xceler8Startup[] = [
  {
    "id": "s2",
    "sn": 2,
    "name": "CNG Safe / Gas Det",
    "product": "CNG Safe / Gas Det: gas leak detection",
    "sector": "Energy & Power Systems",
    "video": "https://innovation.naseni.gov.ng/wp-content/uploads/metform-uploads/entry-file-fd55c6cc4eed76e40f5d51a69903fe1d.mp4"
  },
  {
    "id": "s7",
    "sn": 7,
    "name": "Two-seater solar EV (Torquenova)",
    "product": "Two-seater solar EV / mobile power station",
    "sector": "Energy & Power Systems",
    "video": "https://api.typeform.com/responses/files/effee04dfc806890d7b8db40e9fbb3e3fe59caecd323e9ead9e8105ec1650703/Torquenova_.mp4"
  },
  {
    "id": "s16",
    "sn": 16,
    "name": "Acecore Powercell",
    "product": "Acecore Powercell: all-in-one inverter & battery + app",
    "sector": "Energy & Power Systems",
    "video": "https://api.typeform.com/responses/files/0321dbb29b9044264dc6061563b70817476ad253ea98d7174f69c60d2c0539af/Pitch_video_Ace.mp4"
  },
  {
    "id": "s22",
    "sn": 22,
    "name": "Vision-based AUV",
    "product": "Vision-based AUV for subsea pipeline leaks",
    "sector": "Energy & Power Systems",
    "video": "https://drive.google.com/drive/folders/1hdV0lViHNPmYbRWd31f3nrJ1dzi080ZW?usp=sharing"
  },
  {
    "id": "s25",
    "sn": 25,
    "name": "LPG gas-level monitor",
    "product": "LPG cylinder gas-level monitor & community metering",
    "sector": "Digital / AI Platforms",
    "video": "https://api.typeform.com/responses/files/e09a159a034da2c976aa4317f6a4957592d3f56aad1ffcf6085fdbb18f3c9605/Esther_project_compressed.mp4"
  }
];

export const startupById = (id: string | null | undefined) => STARTUPS.find((s) => s.id === id) ?? null;

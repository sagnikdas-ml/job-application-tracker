// One-time move: copies the form answers that used to be built into the code into the database, then this file is deleted.
type Detail = { label: string; value: string };
export const LEGACY_FORM_DETAILS: Detail[] = [
  { label: "Full name", value: "Sagnik Das" },
  { label: "Email", value: "" },
  { label: "Phone", value: "" },
  { label: "Address", value: "" },
  { label: "Website", value: "https://sagnikdas.com" },
  { label: "LinkedIn", value: "https://linkedin.com/in/sagnik-das" },
  { label: "GitHub", value: "https://github.com/sagnikdas-ml" },
  { label: "Availability", value: "" },
  { label: "German", value: "" },
  { label: "English", value: "" },
  { label: "Work authorization (Germany)", value: "" },
];

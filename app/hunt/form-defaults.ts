// One-time move: copies the form answers that used to be built into the code into the database, then this file is deleted.
type Detail = { label: string; value: string };
export const LEGACY_FORM_DETAILS: Detail[] = [
  { label: "Full name", value: "Sagnik Das" },
  { label: "Email", value: "sagnik@sagnikdas.com" },
  { label: "Phone", value: "+49 157 50329540" },
  { label: "Address", value: "Huldstraße 24, 90461 Nürnberg, Germany" },
  { label: "Website", value: "https://sagnikdas.com" },
  { label: "LinkedIn", value: "https://linkedin.com/in/sagnik-das" },
  { label: "GitHub", value: "https://github.com/sagnikdas-ml" },
  { label: "Availability", value: "Full-time from March 2027" },
  { label: "German", value: "B1; targeting B2 by March 2027" },
  { label: "English", value: "C1 (IELTS 7.5)" },
  { label: "Work authorization (Germany)", value: "Study residence permit; convertible to a work permit / EU Blue Card. Verify the exact wording for each form." },
];

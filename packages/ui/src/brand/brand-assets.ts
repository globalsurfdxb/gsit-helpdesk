/* GS Group colours: IT blue, AV teal, Digital red and IT Security green, one per group company.
   The logo itself is the GS IT wordmark in logos.tsx. */

export const BRAND = {
  blue: '#0741a2',
  red: '#fc3f28',
  green: '#98cc45',
  teal: '#35b191',
  ink: '#0c0d0c',
} as const;

/** The colour of each group company's square. Falls back to the IT blue. */
export const COMPANY_COLOR: Record<string, string> = {
  GSIT: BRAND.blue,
  GSAV: BRAND.teal,
  GSD: BRAND.red,
  GSS: BRAND.green,
};
export const companyColor = (shortCode: string) => COMPANY_COLOR[shortCode.toUpperCase()] ?? BRAND.blue;

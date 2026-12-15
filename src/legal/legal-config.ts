/** Single source of truth for every personal/organizational detail the
 *  legal texts (docs/legal/*.md and the in-app "Legal" section) need -
 *  Impressum, privacy policy, terms, trademark notice and SECURITY.md all
 *  reference these placeholders instead of hardcoding real data, so this
 *  is the only file that needs filling in before a public release.
 *
 *  No real personal data is invented here - every value below is a clearly
 *  marked placeholder. Replace each one with the real value before
 *  shipping a build the public will use; nothing else needs to change.
 */

export interface LegalConfig {
  /** Full legal name of the person or entity responsible for this project
   *  (Impressum "Name", GDPR "controller"). */
  name: string;
  /** Full postal address - only required if the Impressum obligation
   *  (Austrian ECG §5) actually applies, which turns on offering a service
   *  "geschäftsmäßig" (commercially/for economic gain). TRM-Connect is a
   *  free, non-commercial open-source project with no monetization of any
   *  kind, so this is intentionally left empty (not a placeholder) - the
   *  imprint texts explain why instead of showing a blank address line.
   *  Fill this in only if that ever changes (e.g. donations, a paid
   *  version, or incorporating as a business). */
  address: string;
  /** General contact email - used in the Impressum and privacy policy. */
  email: string;
  /** Contact email for security reports (SECURITY.md) - can be the same as
   *  `email`, kept separate so it can be routed differently if preferred. */
  securityEmail: string;
  /** Country the responsible person/entity is based in - affects which
   *  jurisdiction-specific disclosure (e.g. Austrian ECG §5 / MedienG §25)
   *  applies; the texts are written for Austria/EU and should be reviewed
   *  by a lawyer if this changes. */
  country: string;
  /** One-sentence description of what this project is, for the Impressum's
   *  "purpose" line. */
  purpose: string;
  /** Where the project's source code and issue tracker live - used for the
   *  "where to find the license/source" and "where to report things"
   *  references across the legal texts. Already a real, public value (the
   *  repository this code lives in), not a placeholder. */
  repositoryUrl: string;
}

export const legalConfig: LegalConfig = {
  name: "Maximilian Krenn",
  // Intentionally empty, not a placeholder - see the field's doc comment:
  // TRM-Connect is free and non-commercial, so Austrian ECG §5's full-address
  // requirement doesn't apply, and GDPR Art. 13(1)(a) is satisfied by name + email.
  address: "",
  email: "trmconnect2026@gmail.com",
  securityEmail: "trmconnect2026@gmail.com",
  country: "Austria",
  purpose: "A free, open-source SFTP/FTP/FTPS/SCP file transfer client for Windows.",
  repositoryUrl: "https://github.com/derdasmax/TRM-Connect",
};

const TOKENS: Record<string, keyof LegalConfig> = {
  "{{NAME}}": "name",
  "{{ANSCHRIFT}}": "address",
  "{{EMAIL}}": "email",
  "{{SECURITY_EMAIL}}": "securityEmail",
  "{{LAND}}": "country",
  "{{ZWECK}}": "purpose",
  "{{REPO_URL}}": "repositoryUrl",
};

/** Substitutes every `{{TOKEN}}` placeholder in `text` with the matching
 *  `legalConfig` value - used by the in-app Legal section to render the
 *  `docs/legal/*.md` files on the fly. The markdown files themselves keep
 *  the literal `{{TOKEN}}` placeholders (so they stay honest when read
 *  directly on GitHub too); only this one file needs real data filled in
 *  for both the shipped docs' *meaning* and the in-app pages to be correct -
 *  if the raw `.md` files should also show the filled-in text on GitHub,
 *  run the same substitution over them once and commit the result. */
export function fillLegalTemplate(text: string): string {
  let out = text;
  for (const [token, key] of Object.entries(TOKENS)) {
    out = out.split(token).join(legalConfig[key]);
  }
  return out;
}

/** True once every placeholder has been replaced with a real value - lets
 *  the in-app Legal section show a one-line warning banner instead of
 *  silently displaying `{{NAME}}` to a real user. */
export function legalConfigIsFilledIn(): boolean {
  return Object.values(legalConfig).every((v) => !v.startsWith("{{"));
}

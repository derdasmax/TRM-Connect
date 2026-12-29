import imprintEn from "../../docs/legal/imprint.en.md?raw";
import imprintDe from "../../docs/legal/imprint.de.md?raw";
import privacyEn from "../../docs/legal/privacy.en.md?raw";
import privacyDe from "../../docs/legal/privacy.de.md?raw";
import termsEn from "../../docs/legal/terms.en.md?raw";
import termsDe from "../../docs/legal/terms.de.md?raw";
import licensesEn from "../../docs/legal/licenses.en.md?raw";
import licensesDe from "../../docs/legal/licenses.de.md?raw";
import trademarksEn from "../../docs/legal/trademarks.en.md?raw";
import trademarksDe from "../../docs/legal/trademarks.de.md?raw";
import thirdPartyLicenses from "../../docs/legal/THIRD-PARTY-LICENSES.md?raw";
import security from "../../SECURITY.md?raw";
import { fillLegalTemplate } from "./legal-config";

export type LegalDocId = "imprint" | "privacy" | "terms" | "licenses" | "trademarks" | "security";
export type LegalLanguage = "en" | "de";

/** Every legal document's raw markdown, bundled into the app at build time
 *  (so the "Legal" settings section works fully offline) and run through
 *  `fillLegalTemplate` once here rather than on every render. `security` and
 *  `thirdPartyLicenses` have no separate English/German split - see their
 *  own files' headers for why. */
const DOCS: Record<LegalDocId, Record<LegalLanguage, string>> = {
  imprint: { en: fillLegalTemplate(imprintEn), de: fillLegalTemplate(imprintDe) },
  privacy: { en: fillLegalTemplate(privacyEn), de: fillLegalTemplate(privacyDe) },
  terms: { en: fillLegalTemplate(termsEn), de: fillLegalTemplate(termsDe) },
  licenses: { en: fillLegalTemplate(licensesEn), de: fillLegalTemplate(licensesDe) },
  trademarks: { en: fillLegalTemplate(trademarksEn), de: fillLegalTemplate(trademarksDe) },
  security: { en: fillLegalTemplate(security), de: fillLegalTemplate(security) },
};

export function legalDocText(id: LegalDocId, lang: LegalLanguage): string {
  return DOCS[id][lang];
}

export const thirdPartyLicensesText = thirdPartyLicenses;

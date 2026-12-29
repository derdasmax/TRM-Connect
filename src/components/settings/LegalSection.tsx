import { useState } from "react";
import { useTranslation } from "react-i18next";
import { FileText, Scale, ShieldCheck, Signature, Gavel, ScrollText } from "lucide-react";
import { Modal } from "../ui/Modal";
import { Button } from "../ui/Button";
import { renderMarkdownToHtml } from "../../lib/markdown";
import { legalDocText, thirdPartyLicensesText, type LegalDocId, type LegalLanguage } from "../../legal/docs";
import { legalConfigIsFilledIn } from "../../legal/legal-config";
import { cn } from "../../lib/cn";

const DOCS: { id: LegalDocId; icon: typeof FileText }[] = [
  { id: "imprint", icon: Signature },
  { id: "privacy", icon: ShieldCheck },
  { id: "terms", icon: Gavel },
  { id: "licenses", icon: Scale },
  { id: "trademarks", icon: FileText },
  { id: "security", icon: ScrollText },
];

function LegalDocModal({ id, onClose }: { id: LegalDocId | null; onClose: () => void }) {
  const { t, i18n } = useTranslation();
  const [lang, setLang] = useState<LegalLanguage>(i18n.language.startsWith("de") ? "de" : "en");
  const [showFullLicenseList, setShowFullLicenseList] = useState(false);

  if (!id) return null;
  const html = renderMarkdownToHtml(legalDocText(id, lang));

  return (
    <Modal open={!!id} onClose={onClose} title={t(`settings.legal.docs.${id}`)} width={640}>
      <div className="mb-3 flex items-center justify-between">
        <div className="flex gap-1 rounded-pill bg-surface-2 p-0.5">
          {(["en", "de"] as const).map((l) => (
            <button
              key={l}
              onClick={() => setLang(l)}
              className={cn(
                "rounded-pill px-3 py-1 text-[12px] font-medium transition-colors",
                lang === l ? "bg-accent-600 text-white" : "text-zinc-400 hover:text-zinc-200",
              )}
            >
              {l === "en" ? "English" : "Deutsch"}
            </button>
          ))}
        </div>
        {id === "licenses" && (
          <Button variant="ghost" onClick={() => setShowFullLicenseList((v) => !v)}>
            {showFullLicenseList ? t("settings.legal.hideFullList") : t("settings.legal.showFullList")}
          </Button>
        )}
      </div>
      <div
        className="release-notes max-h-[55vh] overflow-y-auto pr-2 text-[13px] leading-relaxed text-zinc-300"
        dangerouslySetInnerHTML={{ __html: showFullLicenseList && id === "licenses" ? renderMarkdownToHtml(thirdPartyLicensesText) : html }}
      />
    </Modal>
  );
}

export function LegalSection() {
  const { t } = useTranslation();
  const [openDoc, setOpenDoc] = useState<LegalDocId | null>(null);
  const filledIn = legalConfigIsFilledIn();

  return (
    <div className="flex flex-col gap-3">
      <h3 className="text-[13px] font-semibold text-zinc-200">{t("settings.legal.heading")}</h3>
      <p className="text-[12px] text-zinc-500">{t("settings.legal.description")}</p>

      {!filledIn && (
        <div className="rounded-control border border-amber-700/40 bg-amber-950/30 px-3 py-2 text-[12px] text-amber-300">
          {t("settings.legal.placeholderWarning")}
        </div>
      )}

      <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
        {DOCS.map(({ id, icon: Icon }) => (
          <button
            key={id}
            onClick={() => setOpenDoc(id)}
            className="flex items-center gap-2.5 rounded-control border border-surface-border bg-surface-2/60 px-3 py-2.5 text-left text-[13px] text-zinc-200 transition-colors hover:bg-surface-2"
          >
            <Icon size={16} className="shrink-0 text-accent-400" />
            {t(`settings.legal.docs.${id}`)}
          </button>
        ))}
      </div>

      <LegalDocModal id={openDoc} onClose={() => setOpenDoc(null)} />
    </div>
  );
}

import { useTranslation } from "react-i18next";

import { appLocale } from "@/shared/lib/app-locale";

import {
    getLegalDocument,
    type LegalDocumentId,
    resolveLegalLocale,
} from "../model/documents";
import { LegalMarkdown } from "./legal-markdown";
import { LegalPageSeo } from "./legal-page-seo";
import { LegalPageShell } from "./legal-page-shell";

type LegalDocumentPageProperties = {
    documentId: LegalDocumentId;
};

export function LegalDocumentPage({ documentId }: LegalDocumentPageProperties) {
    useTranslation(); // re-render on a language switch
    const document = getLegalDocument(
        documentId,
        resolveLegalLocale(appLocale())
    );

    return (
        <>
            <LegalPageSeo documentId={documentId} />
            <LegalPageShell>
                <LegalMarkdown source={document.source} />
            </LegalPageShell>
        </>
    );
}

import { createFileRoute } from "@tanstack/react-router";

import { LegalDocumentPage } from "@/features/legal/ui";

export const Route = createFileRoute("/terms")({
    component: TermsPage,
});

function TermsPage() {
    return <LegalDocumentPage documentId="terms" />;
}

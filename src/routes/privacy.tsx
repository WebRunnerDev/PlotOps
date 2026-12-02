import { createFileRoute } from "@tanstack/react-router";

import { LegalDocumentPage } from "@/features/legal/ui";

export const Route = createFileRoute("/privacy")({
    component: PrivacyPage,
});

function PrivacyPage() {
    return <LegalDocumentPage documentId="privacy" />;
}

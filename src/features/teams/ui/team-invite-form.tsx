import { Copy, Link2, Mail, UserPlus } from "lucide-react";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { toast } from "sonner";

import type {
    InviteTtlValue,
    ProjectMemberRole,
} from "@/features/teams/model/access";
import type { MemberActionActor } from "@/features/teams/model/member-actions";

import { useTurnstileToken } from "@/features/auth/ui";
import { inviteUrl } from "@/features/teams/api/team-members-api";
import { invitableRoles } from "@/features/teams/lib/invitable-roles";
import { roleLabel } from "@/features/teams/lib/role-label";
import { INVITE_TTL_OPTIONS } from "@/features/teams/model/access";
import { useCopyInviteLink } from "@/features/teams/model/use-copy-invite-link";
import { useCreateTeamInvite } from "@/features/teams/model/use-team-members";
import { Button } from "@/shared/shadcn/ui/button";
import { ButtonGroup } from "@/shared/shadcn/ui/button-group";
import { Input } from "@/shared/shadcn/ui/input";
import { Label } from "@/shared/shadcn/ui/label";
import {
    Select,
    SelectContent,
    SelectItem,
    SelectTrigger,
    SelectValue,
} from "@/shared/shadcn/ui/select";
import { Spinner } from "@/shared/shadcn/ui/spinner";

type InviteMode = "email" | "open";

type TeamInviteFormProperties = {
    actor: MemberActionActor | null;
    teamId: string;
};

/** New Team invite: by email, or an open link anyone can redeem. */
export function TeamInviteForm({ actor, teamId }: TeamInviteFormProperties) {
    const { t } = useTranslation("board");
    const inviteCaptcha = useTurnstileToken("invite");
    const createInvite = useCreateTeamInvite(teamId, {
        getCaptchaToken: inviteCaptcha.getToken,
    });
    const copyInviteLink = useCopyInviteLink();
    const roles = invitableRoles(actor);

    const [inviteMode, setInviteMode] = useState<InviteMode>("email");
    const [email, setEmail] = useState("");
    const [role, setRole] = useState<ProjectMemberRole>("contributor");
    const [ttl, setTtl] = useState<InviteTtlValue>("7");
    const [lastInviteToken, setLastInviteToken] = useState<null | string>(null);

    const onCreateInvite = async () => {
        if (inviteMode === "email" && !email.trim()) return;
        try {
            const invite =
                inviteMode === "email"
                    ? await createInvite.mutateAsync({
                          email: email.trim(),
                          kind: "email",
                          role,
                          ttl,
                      })
                    : await createInvite.mutateAsync({
                          kind: "open",
                          role,
                          ttl,
                      });

            if (!invite) throw new Error("Invite create returned empty");

            if (inviteMode === "email") setEmail("");
            setLastInviteToken(invite.token);
            const copied = await copyInviteLink(invite.token, {
                silent: true,
            });
            toast.success(
                inviteMode === "email"
                    ? t("members.inviteCreated")
                    : t("members.openInviteCreated")
            );
            if (!copied) toast.error(t("members.copyFailed"));
        } catch {
            toast.error(t("members.inviteFailed"));
        }
    };

    const setMode = (mode: InviteMode) => {
        setInviteMode(mode);
        setLastInviteToken(null);
    };

    return (
        <div className="flex flex-col gap-4 rounded-xl border border-border/80 border-l-2 border-l-primary/70 bg-card/70 p-4 ring-1 ring-foreground/5 sm:p-5">
            <div className="flex min-w-0 flex-col gap-2">
                <div className="flex items-center gap-2">
                    <UserPlus className="size-4 shrink-0 text-primary" />
                    <h3 className="text-h3">{t("members.inviteTitle")}</h3>
                </div>
                <ButtonGroup
                    aria-label={t("members.inviteTitle")}
                    className="w-full sm:w-fit"
                >
                    <Button
                        aria-pressed={inviteMode === "email"}
                        className="min-w-0 flex-1 sm:flex-none"
                        onClick={() => setMode("email")}
                        type="button"
                        variant={inviteMode === "email" ? "default" : "outline"}
                    >
                        <Mail data-icon="inline-start" />
                        {t("members.inviteModeEmail")}
                    </Button>
                    <Button
                        aria-pressed={inviteMode === "open"}
                        className="min-w-0 flex-1 sm:flex-none"
                        onClick={() => setMode("open")}
                        type="button"
                        variant={inviteMode === "open" ? "default" : "outline"}
                    >
                        <Link2 data-icon="inline-start" />
                        {t("members.inviteModeOpen")}
                    </Button>
                </ButtonGroup>
                <p className="max-w-prose text-ui text-muted-foreground">
                    {inviteMode === "email"
                        ? t("members.inviteHintEmail")
                        : t("members.inviteHintOpen")}
                </p>
            </div>
            <div className="grid gap-3 sm:grid-cols-2">
                {inviteMode === "email" ? (
                    <div className="flex flex-col gap-1.5 sm:col-span-2">
                        <Label htmlFor="invite-email">
                            {t("members.email")}
                        </Label>
                        <Input
                            autoComplete="email"
                            id="invite-email"
                            onChange={(event) => setEmail(event.target.value)}
                            placeholder={t("members.emailPlaceholder")}
                            type="email"
                            value={email}
                        />
                    </div>
                ) : undefined}
                <div className="flex flex-col gap-1.5">
                    <Label htmlFor="invite-role">{t("members.role")}</Label>
                    <Select
                        onValueChange={(value) => {
                            if (value) setRole(value as ProjectMemberRole);
                        }}
                        value={role}
                    >
                        <SelectTrigger className="w-full" id="invite-role">
                            <SelectValue>
                                {(value) =>
                                    typeof value === "string"
                                        ? roleLabel(value, t)
                                        : null
                                }
                            </SelectValue>
                        </SelectTrigger>
                        <SelectContent>
                            {roles.map((item) => (
                                <SelectItem key={item} value={item}>
                                    {roleLabel(item, t)}
                                </SelectItem>
                            ))}
                        </SelectContent>
                    </Select>
                </div>
                <div className="flex flex-col gap-1.5">
                    <Label htmlFor="invite-ttl">{t("members.ttl")}</Label>
                    <Select
                        onValueChange={(value) => {
                            if (value) setTtl(value as InviteTtlValue);
                        }}
                        value={ttl}
                    >
                        <SelectTrigger className="w-full" id="invite-ttl">
                            <SelectValue>
                                {(value) =>
                                    typeof value === "string"
                                        ? t(`members.ttlOptions.${value}`)
                                        : null
                                }
                            </SelectValue>
                        </SelectTrigger>
                        <SelectContent>
                            {INVITE_TTL_OPTIONS.map((item) => (
                                <SelectItem key={item.value} value={item.value}>
                                    {t(`members.ttlOptions.${item.value}`)}
                                </SelectItem>
                            ))}
                        </SelectContent>
                    </Select>
                </div>
            </div>
            <div className="flex flex-col gap-3">
                {inviteMode === "email" ? inviteCaptcha.widget : null}
                <Button
                    className="w-full sm:w-fit"
                    disabled={
                        createInvite.isPending ||
                        (inviteMode === "email" && !email.trim())
                    }
                    onClick={() => void onCreateInvite()}
                    type="button"
                >
                    {createInvite.isPending ? (
                        <Spinner className="size-4" />
                    ) : inviteMode === "email" ? (
                        <Mail data-icon="inline-start" />
                    ) : (
                        <Link2 data-icon="inline-start" />
                    )}
                    {inviteMode === "email"
                        ? t("members.createInvite")
                        : t("members.createOpenInvite")}
                </Button>
                {lastInviteToken ? (
                    <div className="flex min-w-0 flex-col gap-1.5 rounded-lg border border-border/70 bg-background/60 p-3">
                        <Label htmlFor="last-invite-url">
                            {t("members.lastInviteLabel")}
                        </Label>
                        <div className="flex min-w-0 flex-col gap-2 sm:flex-row sm:items-center">
                            <Input
                                className="min-w-0 font-mono text-meta"
                                id="last-invite-url"
                                readOnly
                                value={inviteUrl(lastInviteToken)}
                            />
                            <Button
                                className="shrink-0"
                                onClick={() =>
                                    void copyInviteLink(lastInviteToken)
                                }
                                type="button"
                                variant="outline"
                            >
                                <Copy data-icon="inline-start" />
                                {t("members.copyLink")}
                            </Button>
                        </div>
                    </div>
                ) : undefined}
            </div>
        </div>
    );
}

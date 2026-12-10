import type { UserSessionItem } from "@smart-sport/contracts";
import { useMemo, useState } from "react";
import { ChangePasswordForm } from "../components/change-password-form/ChangePasswordForm";
import { RevokeSessionDialog } from "../components/revoke-session-dialog/RevokeSessionDialog";
import { SessionList } from "../components/session-list/SessionList";
import { useMySessions } from "../hooks/use-my-sessions";
import { useProfileChangePassword } from "../hooks/use-profile-change-password";
import { initialSessionQuery, toSessionPage } from "../profile-state";
import "./PersonalProfilePage.css";

export function PersonalProfilePage({ identityId }: { identityId: string }) {
  const [query, setQuery] = useState(initialSessionQuery);
  const [revoking, setRevoking] = useState<UserSessionItem | null>(null);
  const { query: sessions, revoke } = useMySessions(identityId);
  const changePassword = useProfileChangePassword();
  const page = useMemo(
    () => toSessionPage(sessions.data?.items ?? [], query),
    [sessions.data, query],
  );
  return (
    <div className="personal-profile-page">
      <section className="personal-profile-card">
        <h2>修改密码</h2>
        <p className="personal-profile-desc">
          修改后其他设备会话会被下线，当前设备保持登录。
        </p>
        <ChangePasswordForm state={changePassword} />
      </section>
      <section className="personal-profile-card">
        <SessionList
          identityId={identityId}
          data={page}
          query={query}
          onQueryChange={setQuery}
          status={{
            loading: sessions.isPending,
            error: sessions.isError,
            onRetry: () => void sessions.refetch(),
          }}
          onRevoke={setRevoking}
        />
      </section>
      <RevokeSessionDialog
        row={revoking}
        pending={revoke.isPending}
        onClose={() => setRevoking(null)}
        onConfirm={(sessionId) => {
          revoke.mutate(sessionId, {
            onSuccess: () => setRevoking(null),
          });
        }}
      />
    </div>
  );
}

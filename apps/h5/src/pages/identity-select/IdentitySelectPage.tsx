import { Button, Spinner } from "@heroui/react";
import type { IdentitySummary } from "@smart-sport/contracts";
import { useEffect, useState } from "react";
import { useNavigate } from "react-router";
import {
  loadMobileIdentities,
  selectMobileIdentity,
} from "../../shared/auth/mobile-auth-requests";
import { useSession } from "../../shared/stores/session";
import { IdentityCard } from "./components/identity-card/IdentityCard";
import "./IdentitySelectPage.css";

/**
 * 选择身份（T-212）：只列教师、学生、家长三类；只有一个可用身份时跳过本页。
 * 账号还有后台身份时，底部提示用电脑登录后台，不在此列出。
 */
export function IdentitySelectPage() {
  const navigate = useNavigate();
  const clearSession = useSession((s) => s.clearSession);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [items, setItems] = useState<IdentitySummary[]>([]);
  const [busyId, setBusyId] = useState("");

  useEffect(() => {
    let active = true;
    loadMobileIdentities()
      .then((list) => {
        if (!active) return;
        const flat = list.groups.flatMap((g) => g.items);
        const available = flat.filter((i) => i.available);
        setItems(flat);
        if (available.length === 1) {
          const only = available[0];
          if (!only) return;
          void selectMobileIdentity(only.id).then(() => {
            if (active) void navigate("/", { replace: true });
          });
        }
      })
      .catch(() => {
        if (active) setError("身份信息加载失败，请稍后重试。");
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [navigate]);

  const choose = async (identity: IdentitySummary) => {
    setBusyId(identity.id);
    try {
      await selectMobileIdentity(identity.id);
      void navigate("/", { replace: true });
    } catch {
      setError("进入失败，该身份可能暂不可用，请重新登录后重试。");
    } finally {
      setBusyId("");
    }
  };

  return (
    <div className="identity-select-wrap">
      <header className="identity-select-hero">
        <p className="identity-select-hero-kicker">登录成功 · 多身份选择</p>
        <h1>选择本次进入的身份</h1>
        <p>同一账号可拥有教师、家长、学生多个身份，进入后可随时切换。</p>
      </header>
      <main className="identity-select-page">
        {loading ? (
          <p className="identity-select-state" role="status">
            <Spinner size="sm" /> 正在加载身份…
          </p>
        ) : error ? (
          <>
            <p className="identity-select-error" role="alert">
              {error}
            </p>
            <Button
              variant="outline"
              onPress={() => void navigate("/login", { replace: true })}
            >
              返回登录
            </Button>
          </>
        ) : items.length === 0 ? (
          <>
            <p className="identity-select-state">
              你还没有可用的移动端身份，请联系学校管理员开通后再登录。
            </p>
            <Button
              variant="outline"
              onPress={() => {
                clearSession();
                void navigate("/login", { replace: true });
              }}
            >
              返回登录
            </Button>
          </>
        ) : (
          <div className="identity-select-list">
            {items.map((identity) => (
              <IdentityCard
                key={identity.id}
                identity={identity}
                busy={busyId === identity.id}
                onSelect={(item) => void choose(item)}
              />
            ))}
          </div>
        )}
        <Button
          variant="ghost"
          className="identity-select-switch-account"
          onPress={() => {
            clearSession();
            void navigate("/login", { replace: true });
          }}
        >
          切换其他账号登录
        </Button>
      </main>
    </div>
  );
}

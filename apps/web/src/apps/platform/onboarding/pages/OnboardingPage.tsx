import { Button, Spinner } from "@heroui/react";
import { useEffect, useRef, useState } from "react";
import { createFormSubmission } from "../../../../shared/components/schema-form/form-submission";
import { useApiEvents } from "../../../../shared/stores/api-events";
import { OnboardingList } from "../components/onboarding-list/OnboardingList";
import { OnboardingWizard } from "../components/onboarding-wizard/OnboardingWizard";
import {
  completeOnboarding,
  createOnboarding,
  createOnboardingAdministrator,
  saveOnboarding,
  submitOnboarding,
} from "../hooks/onboarding-requests";
import { useOnboarding } from "../hooks/use-onboarding";
import "./OnboardingPage.css";
export function OnboardingPage({ identityId }: { identityId: string }) {
  const data = useOnboarding(identityId);
  const [creating, setCreating] = useState(false);
  const [creation] = useState(createFormSubmission);
  const active = useRef(true);
  useEffect(() => {
    active.current = true;
    creation.reset();
    return () => {
      active.current = false;
      creation.dispose();
    };
  }, [creation]);
  if (data.options.isPending || (data.id && data.detail.isPending))
    return (
      <div className="onboarding-page-state" role="status">
        <Spinner />
        <p>正在加载学校开通资料…</p>
      </div>
    );
  if (data.options.isError || (data.id && data.detail.isError))
    return (
      <div className="onboarding-page-state" role="alert">
        <h2>开通资料加载失败</h2>
        <p>记录不存在、无权查看或网络连接异常，请重新加载。</p>
        <Button
          variant="secondary"
          onPress={() => {
            void data.options.refetch();
            if (data.id) void data.detail.refetch();
          }}
        >
          重新加载
        </Button>
        {data.id && (
          <Button variant="secondary" onPress={data.back}>
            返回开通记录
          </Button>
        )}
      </div>
    );
  const options = data.options.data ?? { allowedActions: [], sales: [] };
  if (data.id && data.detail.data)
    return (
      <OnboardingWizard
        key={`${identityId}:${data.id}`}
        identityId={identityId}
        draft={data.detail.data}
        options={options}
        onBack={data.back}
        onReload={async () => {
          const result = await data.detail.refetch();
          if (result.isError || !result.data)
            throw result.error ?? new Error("加载失败");
          return result.data;
        }}
        onSave={async (input, context) => {
          const saved = await saveOnboarding(data.id ?? "", input, context);
          await data.updated(saved);
          useApiEvents.getState().notifySuccess("学校开通草稿已保存。");
        }}
        onAdministrator={async (input, context) => {
          const result = await createOnboardingAdministrator(
            data.id ?? "",
            input,
            context,
          );
          await data.updated(result.draft);
          useApiEvents
            .getState()
            .notifySuccess(
              result.accountCreated
                ? "学校管理员已创建。"
                : "学校管理员身份已追加。",
            );
          return result;
        }}
        onProvision={async (retry, context) => {
          if (!data.detail.data) return;
          const saved = await submitOnboarding(
            data.detail.data,
            retry,
            context,
          );
          await data.updated(saved);
          useApiEvents
            .getState()
            .notifySuccess(
              retry ? "已重新提交学校库开通。" : "已提交学校库开通任务。",
            );
        }}
        onComplete={async (context) => {
          if (!data.detail.data) return;
          const saved = await completeOnboarding(data.detail.data, context);
          await data.updated(saved);
          useApiEvents.getState().notifySuccess("学校开通已完成。");
        }}
      />
    );
  return (
    <div className="onboarding-page">
      <OnboardingList
        identityId={identityId}
        options={options}
        data={data.list.data}
        query={data.query}
        onQueryChange={data.setQuery}
        onOpen={data.open}
        onCreate={() => {
          if (creating) return;
          setCreating(true);
          void creation
            .run({}, async (_, context) => {
              const row = await createOnboarding(context);
              data.open(row);
            })
            .catch(() => {})
            .finally(() => {
              if (active.current) setCreating(false);
            });
        }}
        status={{
          loading: data.list.isPending || creating,
          error: data.list.isError,
          onRetry: () => void data.list.refetch(),
        }}
      />
    </div>
  );
}

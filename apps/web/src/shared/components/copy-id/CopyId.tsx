import { Button } from "@heroui/react";
import { useState } from "react";
import "./CopyId.css";

/**
 * 复制技术 ID（仅研发）：业务界面默认不渲染。
 * 调用方必须显式判断研发环境后才传入；组件不读取环境变量、不自行决定显隐。
 */
export function CopyId({
  value,
  label = "复制 ID",
}: {
  value: string;
  label?: string;
}) {
  const [copied, setCopied] = useState(false);
  const [failed, setFailed] = useState(false);
  const handleCopy = async () => {
    setFailed(false);
    try {
      await navigator.clipboard.writeText(value);
      setCopied(true);
    } catch {
      setFailed(true);
    }
  };
  return (
    <span className="copy-id">
      <code className="copy-id-value">{value}</code>
      <Button size="sm" variant="secondary" onPress={() => void handleCopy()}>
        {copied ? "已复制" : failed ? "复制失败" : label}
      </Button>
    </span>
  );
}

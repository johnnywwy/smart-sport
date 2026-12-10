import { Button } from "@heroui/react";
import { type ReactNode, useState } from "react";
import "./MaskedField.css";

/**
 * 脱敏字段：默认只显示服务端返回的脱敏值。
 * 可选受控显隐：传入 revealed/onRevealedChange 时由调用方控制；
 * 未受控时仅当传入已鉴权明文才允许内部切换。组件不请求、不解密、不猜权限。
 */
export function MaskedField({
  masked,
  plain,
  canReveal = false,
  emptyText = "—",
  revealed,
  onRevealedChange,
  revealAction,
}: {
  masked: string | null | undefined;
  plain?: string | null;
  canReveal?: boolean;
  emptyText?: string;
  revealed?: boolean;
  onRevealedChange?: (revealed: boolean) => void;
  revealAction?: ReactNode;
}) {
  const [internalRevealed, setInternalRevealed] = useState(false);
  const isControlled = revealed !== undefined;
  const isRevealed = isControlled ? revealed : internalRevealed;
  const showPlain =
    isRevealed && canReveal && typeof plain === "string" && plain.length > 0;
  const text = showPlain
    ? plain
    : typeof masked === "string" && masked.length > 0
      ? masked
      : emptyText;
  const canToggle = canReveal && typeof plain === "string" && plain.length > 0;
  const handleToggle = () => {
    if (isControlled) onRevealedChange?.(!isRevealed);
    else setInternalRevealed((value) => !value);
  };
  return (
    <span className="masked-field">
      <span className="masked-field-value">{text}</span>
      {revealAction ??
        (canToggle && (
          <Button size="sm" variant="secondary" onPress={handleToggle}>
            {isRevealed ? "隐藏明文" : "查看明文"}
          </Button>
        ))}
    </span>
  );
}

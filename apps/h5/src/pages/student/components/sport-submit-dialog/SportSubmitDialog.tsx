import { Button, Input, Label, Modal, TextField } from "@heroui/react";
import { useState } from "react";
import "./SportSubmitDialog.css";

/**
 * 打卡提交弹层（T-222）：输入本次次数/时长（秒），正整数才可提交；
 * 截止或已完成由列表行状态控制可点性，失败提示在弹层内就地展示。
 */
export function SportSubmitDialog({
  open,
  title,
  unit,
  pending,
  error,
  onClose,
  onSubmit,
}: {
  open: boolean;
  title: string;
  unit: string;
  pending: boolean;
  error: string | null;
  onClose: () => void;
  onSubmit: (value: number) => void;
}) {
  const [text, setText] = useState("");
  const [openedFor, setOpenedFor] = useState<string | null>(null);
  // 每次打开新打卡都从空输入开始，避免上一项的数字串到下一项。
  if (open && openedFor !== title) {
    setOpenedFor(title);
    setText("");
  }
  const value = Number(text);
  const valid = Number.isInteger(value) && value > 0 && value <= 1000000;
  return (
    <Modal
      isOpen={open}
      onOpenChange={(next) => {
        if (!next) onClose();
      }}
    >
      <Modal.Backdrop>
        <Modal.Container placement="center">
          <Modal.Dialog aria-label={title}>
            <Modal.CloseTrigger />
            <Modal.Header>
              <Modal.Heading>{title}</Modal.Heading>
            </Modal.Header>
            <Modal.Body className="sport-submit-body">
              <div className="sport-submit-form">
                <TextField
                  isInvalid={text !== "" && !valid}
                  onKeyDown={(event) => {
                    if (event.key === "Enter" && valid && !pending) {
                      event.preventDefault();
                      onSubmit(value);
                    }
                  }}
                >
                  <Label>本次数量（{unit}）</Label>
                  <Input
                    inputMode="numeric"
                    placeholder={unit === "秒" ? "如 300" : "如 50"}
                    value={text}
                    onChange={(event) => setText(event.target.value)}
                    autoFocus
                  />
                </TextField>
                {text !== "" && !valid ? (
                  <p className="sport-submit-error" role="alert">
                    请输入正整数{unit === "秒" ? "秒数" : "次数"}。
                  </p>
                ) : null}
                {error ? (
                  <p className="sport-submit-error" role="alert">
                    {error}
                  </p>
                ) : null}
                <div className="sport-submit-actions">
                  <Button
                    variant="secondary"
                    onPress={onClose}
                    isDisabled={pending}
                  >
                    取消
                  </Button>
                  <Button
                    isDisabled={!valid || pending}
                    onPress={() => {
                      if (valid && !pending) onSubmit(value);
                    }}
                  >
                    {pending ? "提交中…" : "确认打卡"}
                  </Button>
                </div>
              </div>
            </Modal.Body>
          </Modal.Dialog>
        </Modal.Container>
      </Modal.Backdrop>
    </Modal>
  );
}

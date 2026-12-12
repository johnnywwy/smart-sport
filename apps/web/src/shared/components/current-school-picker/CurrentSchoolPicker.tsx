import { Button, Popover } from "@heroui/react";
import type { ComponentProps } from "react";
import { useState } from "react";
import { SchoolOptions } from "../school-options/SchoolOptions";
import "./CurrentSchoolPicker.css";

export function CurrentSchoolPicker({
  name,
  ...options
}: ComponentProps<typeof SchoolOptions> & { name: string | undefined }) {
  const [open, setOpen] = useState(false);
  return (
    <Popover isOpen={open} onOpenChange={setOpen}>
      <Button
        aria-label={`当前学校：${name ?? "请选择学校"}`}
        className="current-school-trigger"
        aria-busy={options.status.loading}
      >
        <svg
          className="current-school-icon"
          width="15"
          height="15"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="1.8"
          strokeLinecap="round"
          strokeLinejoin="round"
          aria-hidden="true"
        >
          <path d="M3 21h18M5 21V8l7-4 7 4v13M10 21v-5h4v5" />
        </svg>
        <span>{name ?? "请选择学校"}</span>
        <svg
          className="current-school-chevron"
          width="14"
          height="14"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="2"
          aria-hidden="true"
        >
          <path d="m6 9 6 6 6-6" />
        </svg>
      </Button>
      <Popover.Content
        placement="bottom end"
        className="current-school-popover"
      >
        <Popover.Dialog aria-label="选择当前学校">
          <SchoolOptions
            {...options}
            onSelect={(school) => {
              options.onSelect(school);
              setOpen(false);
            }}
          />
        </Popover.Dialog>
      </Popover.Content>
    </Popover>
  );
}

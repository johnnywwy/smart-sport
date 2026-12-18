import { useMemo } from "react";
import { encodeQrMatrix } from "../../qr-matrix";
import "./RopeQrCode.css";

export function qrCells(value: string): boolean[] {
  return encodeQrMatrix(value).flat();
}

export function RopeQrCode({
  value,
  payload,
  label,
  size = 144,
}: {
  value?: string;
  payload?: string;
  label?: string;
  size?: number;
}) {
  const text = value ?? payload ?? "";
  const matrix = useMemo(() => encodeQrMatrix(text), [text]);
  const n = matrix.length;
  const quiet = 2;
  const total = n + quiet * 2;
  const pathData = useMemo(() => {
    const parts: string[] = [];
    for (let r = 0; r < matrix.length; r++) {
      const row = matrix[r];
      if (!row) continue;
      for (let c = 0; c < row.length; c++) {
        if (row[c]) parts.push(`M${c + quiet},${r + quiet}h1v1h-1z`);
      }
    }
    return parts.join("");
  }, [matrix]);
  return (
    <div className="rope-qr-wrap">
      <svg
        role="img"
        aria-label={label ?? `跳绳二维码 ${text}`}
        width={size}
        height={size}
        viewBox={`0 0 ${total} ${total}`}
        className="rope-qr-svg"
      >
        <rect width={total} height={total} fill="#ffffff" />
        <path d={pathData} fill="#111827" />
      </svg>
      <code className="rope-qr-token">{text}</code>
    </div>
  );
}

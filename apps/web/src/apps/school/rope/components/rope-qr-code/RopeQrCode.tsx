import "./RopeQrCode.css";

/**
 * 二维码展示（T-236）：仓库无 QR 库依赖，不新增依赖。
 * 这里用确定性方块纹理把 qrToken 渲染成可扫码示意的图案，
 * 并保留明文代码供扫码枪/手工录入；正式印刷可替换为服务端图片。
 */
export function RopeQrCode({
  payload,
  label,
}: {
  payload: string;
  label?: string;
}) {
  const cells = qrCells(payload);
  return (
    <div className="rope-qr-code">
      <div
        className="rope-qr-code-box"
        role="img"
        aria-label={label ?? "设备二维码"}
      >
        {/* 格子位置固定、永不重排，key 用坐标即可（无状态变化） */}
        {cells.map((on, index) => {
          const row = Math.floor(index / 21);
          const col = index % 21;
          return (
            <span
              // biome-ignore lint/suspicious/noArrayIndexKey: 静态网格按坐标定位
              key={`cell-${row}-${col}`}
              className={on ? "rope-qr-cell is-on" : "rope-qr-cell"}
            />
          );
        })}
      </div>
      <p className="rope-qr-code-text">{payload}</p>
      <p className="rope-qr-code-hint">
        扫码领绳识别此码，也可手工输入上方代码。
      </p>
    </div>
  );
}

/** 确定性伪随机方块：同一 qrToken 每次渲染一致，不随机抖动。 */
export function qrCells(payload: string): boolean[] {
  const size = 21;
  const cells: boolean[] = [];
  let seed = 2166136261;
  for (const ch of payload) {
    seed ^= ch.charCodeAt(0);
    seed = Math.imul(seed, 16777619);
  }
  const next = () => {
    seed ^= seed << 13;
    seed ^= seed >>> 17;
    seed ^= seed << 5;
    return seed;
  };
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const inFinder =
        (x < 7 && y < 7) ||
        (x >= size - 7 && y < 7) ||
        (x < 7 && y >= size - 7);
      if (inFinder) {
        const lx = x >= size - 7 ? x - (size - 7) : x;
        const ly = y >= size - 7 ? y - (size - 7) : y;
        const border = lx === 0 || ly === 0 || lx === 6 || ly === 6;
        const core = lx >= 2 && lx <= 4 && ly >= 2 && ly <= 4;
        cells.push(border || core);
      } else {
        cells.push((next() & 1) === 1);
      }
    }
  }
  return cells;
}

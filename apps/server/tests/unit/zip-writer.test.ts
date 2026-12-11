import { inflateRawSync } from "node:zlib";
import { describe, expect, it } from "vitest";
import {
  buildZip,
  crc32,
  type ZipEntry,
} from "../../src/modules/platform/tenants/zip-writer.js";

const date = new Date(2026, 0, 15, 10, 30, 20);

function readZip(buffer: Buffer) {
  const eocd = buffer.length - 22;
  expect(buffer.readUInt32LE(eocd)).toBe(0x06054b50);
  const count = buffer.readUInt16LE(eocd + 10);
  const centralOffset = buffer.readUInt32LE(eocd + 16);
  const entries: { name: string; content: Buffer }[] = [];
  let cursor = centralOffset;
  for (let i = 0; i < count; i += 1) {
    expect(buffer.readUInt32LE(cursor)).toBe(0x02014b50);
    const crc = buffer.readUInt32LE(cursor + 16);
    const compressedSize = buffer.readUInt32LE(cursor + 20);
    const nameLength = buffer.readUInt16LE(cursor + 28);
    const localOffset = buffer.readUInt32LE(cursor + 42);
    const name = buffer
      .subarray(cursor + 46, cursor + 46 + nameLength)
      .toString("utf8");
    expect(buffer.readUInt32LE(localOffset)).toBe(0x04034b50);
    const localNameLength = buffer.readUInt16LE(localOffset + 26);
    const extraLength = buffer.readUInt16LE(localOffset + 28);
    const dataStart = localOffset + 30 + localNameLength + extraLength;
    const content = inflateRawSync(
      buffer.subarray(dataStart, dataStart + compressedSize),
    );
    expect(crc32(content)).toBe(crc);
    entries.push({ name, content });
    cursor += 46 + nameLength;
  }
  expect(cursor).toBe(eocd);
  return entries;
}

describe("zip-writer", () => {
  it("CRC32 与标准校验值一致", () => {
    expect(crc32(Buffer.from("123456789"))).toBe(0xcbf43926);
    expect(crc32(Buffer.alloc(0))).toBe(0);
  });

  it("多文件往返解压内容一致，含中文与空文件", () => {
    const entries: ZipEntry[] = [
      { name: "manifest.json", content: '{"学校":"测试学校"}', date },
      { name: "tables/students.json", content: Buffer.from("[]"), date },
      { name: "tables/empty.json", content: "", date },
    ];
    const parsed = readZip(buildZip(entries));
    expect(parsed.map((entry) => entry.name)).toEqual([
      "manifest.json",
      "tables/students.json",
      "tables/empty.json",
    ]);
    expect(parsed[0]?.content.toString("utf8")).toBe('{"学校":"测试学校"}');
    expect(parsed[1]?.content.toString("utf8")).toBe("[]");
    expect(parsed[2]?.content.length).toBe(0);
  });

  it("空条目列表只生成结束记录", () => {
    const buffer = buildZip([]);
    expect(buffer.length).toBe(22);
    expect(readZip(buffer)).toEqual([]);
  });
});

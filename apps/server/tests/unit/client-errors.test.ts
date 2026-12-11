import { describe, expect, it } from "vitest";
import { clientErrorFingerprint } from "../../src/modules/foundation/client-errors/client-errors.repository.js";
import { redactClientErrorText } from "../../src/modules/foundation/client-errors/client-errors.service.js";

describe("前端错误脱敏与指纹", () => {
  it("令牌手机号证件邮箱与键值样式全部脱敏", () => {
    const text = redactClientErrorText(
      "Bearer abc.def token=secret123 phone 13812345678 id 110101199001011234 x a@b.com password: hunter2",
    );
    expect(text).not.toContain("13812345678");
    expect(text).not.toContain("110101199001011234");
    expect(text).not.toContain("a@b.com");
    expect(text).not.toContain("secret123");
    expect(text).not.toContain("hunter2");
  });
  it("指纹只取决于类型消息栈首行与路由", () => {
    const base = {
      kind: "render",
      message: "失败",
      stack: "Error: x\n at a\n at b",
      route: "/m/base",
    };
    expect(clientErrorFingerprint(base)).toBe(
      clientErrorFingerprint({ ...base, stack: "Error: x\n at other" }),
    );
    expect(clientErrorFingerprint(base)).not.toBe(
      clientErrorFingerprint({ ...base, message: "其它失败" }),
    );
  });
});

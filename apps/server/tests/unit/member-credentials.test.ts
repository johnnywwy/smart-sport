import { randomBytes } from "node:crypto";
import type { ServerConfig } from "@smart-sport/config/env";
import { describe, expect, it } from "vitest";
import { MemberCredentials } from "../../src/infra/crypto/member-credentials.js";

const config = {
  NODE_ENV: "test",
  FIELD_ENCRYPTION_KEY: randomBytes(32).toString("base64"),
  STUDENT_HMAC_KEY: randomBytes(32).toString("base64"),
} as ServerConfig;
describe("成员初始凭证", () => {
  it("档案联系电话支持固定电话脱敏，短号码不能暴露全部数字", () => {
    const credentials = new MemberCredentials(config);
    expect(
      credentials.maskedContactPhone(credentials.encryptPhone("0571-12345678")),
    ).toBe("057****5678");
    expect(
      credentials.maskedContactPhone(credentials.encryptPhone("12345")),
    ).toBe("****45");
    expect(credentials.maskedContactPhone(null)).toBeNull();
  });
  it("开发和测试使用约定初值，生产使用12位字母数字随机密码", () => {
    expect(new MemberCredentials(config).initialPassword()).toBe("123456");
    const production = new MemberCredentials({
      ...config,
      NODE_ENV: "production",
    });
    const values = Array.from({ length: 50 }, () =>
      production.initialPassword(),
    );
    expect(new Set(values).size).toBe(50);
    for (const value of values) {
      expect(value).toHaveLength(12);
      expect(value).toMatch(/[A-Za-z]/);
      expect(value).toMatch(/\d/);
      expect(value).not.toBe("123456");
    }
  });
  it("手机号随机加密、稳定HMAC和默认脱敏，篡改或错误密钥无法解密", () => {
    const credentials = new MemberCredentials(config);
    const phone = "13800001234";
    const one = credentials.encryptPhone(phone),
      two = credentials.encryptPhone(phone);
    expect(one).not.toBe(two);
    expect(one).not.toContain(phone);
    expect(credentials.maskedPhone(one)).toBe("138****1234");
    expect(credentials.maskedPhone(null)).toBeNull();
    expect(credentials.phoneHash(phone)).toMatch(/^[0-9a-f]{64}$/);
    expect(credentials.phoneHash(phone)).toBe(credentials.phoneHash(phone));
    expect(credentials.phoneHash("13900001234")).not.toBe(
      credentials.phoneHash(phone),
    );
    const wrong = new MemberCredentials({
      ...config,
      FIELD_ENCRYPTION_KEY: randomBytes(32).toString("base64"),
    });
    expect(() => wrong.maskedPhone(one)).toThrow();
    expect(() => credentials.maskedPhone("v2:invalid")).toThrow();
    const parts = one.split(":");
    parts[2] = Buffer.from("tampered").toString("base64");
    expect(() => credentials.maskedPhone(parts.join(":"))).toThrow();
  });

  it("多版本密钥：旧密文可读、可重加密到当前版本，缺钥与篡改仍抛错", () => {
    const v1Credentials = new MemberCredentials(config);
    const legacy = v1Credentials.encryptPhone("13800001234");
    expect(legacy.startsWith("v1:")).toBe(true);
    const newKey = randomBytes(32).toString("base64");
    const rotated = new MemberCredentials({
      ...config,
      FIELD_ENCRYPTION_KEY: newKey,
      FIELD_ENCRYPTION_KEY_VERSION: 2,
      FIELD_ENCRYPTION_KEYS_JSON: {
        v1: config.FIELD_ENCRYPTION_KEY,
        v2: newKey,
      },
    } as ServerConfig);
    expect(rotated.fieldEncryptionVersion()).toBe("v2");
    expect(rotated.maskedPhone(legacy)).toBe("138****1234");
    expect(rotated.needsReencryption(legacy)).toBe(true);
    expect(rotated.needsReencryption(null)).toBe(false);
    const upgraded = rotated.reencryptField(legacy);
    expect(upgraded.startsWith("v2:")).toBe(true);
    expect(rotated.needsReencryption(upgraded)).toBe(false);
    expect(rotated.decryptPhone(upgraded)).toBe("13800001234");
    expect(rotated.encryptPhone("x").startsWith("v2:")).toBe(true);
    // 缺少 v1 钥时旧密文不可读
    const missing = new MemberCredentials({
      ...config,
      FIELD_ENCRYPTION_KEY: newKey,
      FIELD_ENCRYPTION_KEY_VERSION: 2,
    } as ServerConfig);
    expect(() => missing.maskedPhone(legacy)).toThrow();
    // 当前版本以 FIELD_ENCRYPTION_KEY 为准：密钥表里的 v2 不同值也不影响新写入
    const override = new MemberCredentials({
      ...config,
      FIELD_ENCRYPTION_KEY: newKey,
      FIELD_ENCRYPTION_KEY_VERSION: 2,
      FIELD_ENCRYPTION_KEYS_JSON: {
        v2: randomBytes(32).toString("base64"),
      },
    } as ServerConfig);
    expect(override.decryptPhone(rotated.encryptPhone("13800001234"))).toBe(
      "13800001234",
    );
  });

  it("证件号加密解密、默认脱敏与归一化HMAC哈希", () => {
    const credentials = new MemberCredentials(config);
    const idNo = "33010220120101123x";
    const encOne = credentials.encryptIdCard(idNo);
    const encTwo = credentials.encryptIdCard(idNo);
    expect(encOne).not.toBe(encTwo);
    expect(encOne).not.toContain(idNo);
    expect(credentials.decryptIdCard(encOne)).toBe(idNo);
    expect(credentials.maskedIdCard(encOne)).toBe("330***********123x");
    expect(credentials.maskedIdCard(null)).toBeNull();
    expect(credentials.maskedIdCard(credentials.encryptIdCard("A12345"))).toBe(
      "A****5",
    );
    expect(credentials.idCardHash("resident_id", idNo)).toMatch(
      /^[0-9a-f]{64}$/,
    );
    expect(
      credentials.idCardHash(" resident_id ", " 33010220120101123X "),
    ).toBe(credentials.idCardHash("resident_id", idNo));
    expect(credentials.idCardHash("passport", idNo)).not.toBe(
      credentials.idCardHash("resident_id", idNo),
    );
  });
});

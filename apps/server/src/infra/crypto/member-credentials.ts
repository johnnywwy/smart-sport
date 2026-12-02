import {
  createCipheriv,
  createDecipheriv,
  createHmac,
  randomBytes,
} from "node:crypto";
import { Inject, Injectable } from "@nestjs/common";
import type { ServerConfig } from "@smart-sport/config/env";
import { SERVER_CONFIG } from "../../server-config.js";

@Injectable()
export class MemberCredentials {
  constructor(@Inject(SERVER_CONFIG) private readonly config: ServerConfig) {}

  initialPassword() {
    if (this.config.NODE_ENV !== "production") return "123456";
    for (;;) {
      const value = randomBytes(9).toString("base64url");
      if (/[A-Za-z]/.test(value) && /\d/.test(value)) return value;
    }
  }

  phoneHash(value: string) {
    return createHmac(
      "sha256",
      Buffer.from(this.config.STUDENT_HMAC_KEY, "base64"),
    )
      .update(`phone:${value}`)
      .digest("hex");
  }

  idCardHash(idType: string, idNo: string) {
    return createHmac(
      "sha256",
      Buffer.from(this.config.STUDENT_HMAC_KEY, "base64"),
    )
      .update(`id:${idType.trim().toLowerCase()}:${idNo.trim().toUpperCase()}`)
      .digest("hex");
  }

  encryptPhone(value: string) {
    return this.encryptField(value);
  }

  encryptIdCard(value: string) {
    return this.encryptField(value);
  }

  decryptIdCard(value: string) {
    const decrypted = this.decryptField(value, "证件号密文格式无效");
    if (decrypted === null) throw new Error("证件号密文不能为空");
    return decrypted;
  }

  decryptPhone(value: string | null) {
    const decrypted = this.decryptField(value, "手机号密文格式无效");
    if (decrypted === null) return null;
    return decrypted;
  }

  maskedIdCard(value: string | null) {
    const idCard = this.decryptField(value, "证件号密文格式无效");
    if (idCard === null) return null;
    if (idCard.length <= 7) {
      if (idCard.length <= 2) return "*".repeat(idCard.length);
      return `${idCard.slice(0, 1)}${"*".repeat(idCard.length - 2)}${idCard.slice(-1)}`;
    }
    return `${idCard.slice(0, 3)}${"*".repeat(idCard.length - 7)}${idCard.slice(-4)}`;
  }

  maskedPhone(value: string | null) {
    const phone = this.decryptField(value, "手机号密文格式无效");
    return phone === null ? null : `${phone.slice(0, 3)}****${phone.slice(-4)}`;
  }

  maskedContactPhone(value: string | null) {
    const phone = this.decryptField(value, "手机号密文格式无效")?.replace(
      /\D/g,
      "",
    );
    if (!phone) return null;
    return phone.length <= 7
      ? `****${phone.slice(-2)}`
      : `${phone.slice(0, 3)}****${phone.slice(-4)}`;
  }

  private encryptField(value: string) {
    const iv = randomBytes(12);
    const cipher = createCipheriv(
      "aes-256-gcm",
      Buffer.from(this.config.FIELD_ENCRYPTION_KEY, "base64"),
      iv,
    );
    const encrypted = Buffer.concat([
      cipher.update(value, "utf8"),
      cipher.final(),
    ]);
    return `v1:${iv.toString("base64")}:${encrypted.toString("base64")}:${cipher.getAuthTag().toString("base64")}`;
  }

  private decryptField(value: string | null, invalidMessage: string) {
    if (value === null) return null;
    const [version, iv, ciphertext, tag] = value.split(":");
    if (version !== "v1" || !iv || !ciphertext || !tag)
      throw new Error(invalidMessage);
    const decipher = createDecipheriv(
      "aes-256-gcm",
      Buffer.from(this.config.FIELD_ENCRYPTION_KEY, "base64"),
      Buffer.from(iv, "base64"),
    );
    decipher.setAuthTag(Buffer.from(tag, "base64"));
    return Buffer.concat([
      decipher.update(Buffer.from(ciphertext, "base64")),
      decipher.final(),
    ]).toString("utf8");
  }
}

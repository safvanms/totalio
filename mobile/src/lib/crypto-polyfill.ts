/*
 * Web Crypto for the phone (react-native-quick-crypto, native code): the website's
 * end-to-end encryption (src/lib/vault/crypto.ts) uses globalThis.crypto.subtle
 * (PBKDF2, AES-GCM, HKDF), so the same code opens encrypted accounts here too.
 * Imported first in the root layout, before anything that may encrypt.
 */
import { install } from "react-native-quick-crypto";

install();

// Hermes has TextEncoder; older builds may lack TextDecoder (used to read decrypted JSON).
if (typeof globalThis.TextDecoder === "undefined") {
  class Utf8Decoder {
    readonly encoding = "utf-8";
    decode(input?: ArrayBuffer | ArrayBufferView): string {
      if (!input) return "";
      const bytes = input instanceof ArrayBuffer ? new Uint8Array(input) : new Uint8Array(input.buffer, input.byteOffset, input.byteLength);
      let out = "";
      for (let i = 0; i < bytes.length; ) {
        const b = bytes[i++];
        let cp: number;
        if (b < 0x80) cp = b;
        else if (b < 0xe0) cp = ((b & 0x1f) << 6) | (bytes[i++] & 0x3f);
        else if (b < 0xf0) cp = ((b & 0x0f) << 12) | ((bytes[i++] & 0x3f) << 6) | (bytes[i++] & 0x3f);
        else cp = ((b & 0x07) << 18) | ((bytes[i++] & 0x3f) << 12) | ((bytes[i++] & 0x3f) << 6) | (bytes[i++] & 0x3f);
        out += String.fromCodePoint(cp);
      }
      return out;
    }
  }
  (globalThis as unknown as { TextDecoder: unknown }).TextDecoder = Utf8Decoder;
}

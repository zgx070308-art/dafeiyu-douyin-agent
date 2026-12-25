import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';

export interface SecretCipher {
  readonly isOsProtected: boolean;
  encrypt(plain: string): string;
  decrypt(encrypted: string): string;
}

/**
 * Fallback AES-256-GCM cipher for non-Electron environments (unit tests / headless CLI).
 * Electron main process injects an electron.safeStorage-backed cipher instead.
 */
export function createLocalAesCipher(keyFilePath?: string): SecretCipher {
  let key: Buffer;
  if (keyFilePath) {
    if (fs.existsSync(keyFilePath)) {
      key = Buffer.from(fs.readFileSync(keyFilePath, 'utf8').trim(), 'hex');
    } else {
      fs.mkdirSync(path.dirname(keyFilePath), { recursive: true });
      key = crypto.randomBytes(32);
      fs.writeFileSync(keyFilePath, key.toString('hex'), { mode: 0o600 });
    }
  } else {
    key = crypto.randomBytes(32);
  }

  return {
    isOsProtected: false,
    encrypt(plain: string): string {
      if (!plain) return '';
      const iv = crypto.randomBytes(12);
      const cipher = crypto.createCipheriv('aes-256-gcm', key, iv);
      const enc = Buffer.concat([cipher.update(plain, 'utf8'), cipher.final()]);
      const tag = cipher.getAuthTag();
      return `aes:${iv.toString('base64')}:${tag.toString('base64')}:${enc.toString('base64')}`;
    },
    decrypt(encrypted: string): string {
      if (!encrypted) return '';
      if (!encrypted.startsWith('aes:')) {
        throw new Error('未知的密文格式');
      }
      const parts = encrypted.slice(4).split(':');
      if (parts.length !== 3) throw new Error('损坏的密文格式');
      const [ivB64, tagB64, dataB64] = parts;
      const decipher = crypto.createDecipheriv(
        'aes-256-gcm',
        key,
        Buffer.from(ivB64, 'base64'),
      );
      decipher.setAuthTag(Buffer.from(tagB64, 'base64'));
      const dec = Buffer.concat([
        decipher.update(Buffer.from(dataB64, 'base64')),
        decipher.final(),
      ]);
      return dec.toString('utf8');
    },
  };
}

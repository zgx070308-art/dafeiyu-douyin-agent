import { safeStorage } from 'electron';
import path from 'node:path';
import { createLocalAesCipher, type SecretCipher } from '@dafeiyu/model-router';

/**
 * Uses Electron safeStorage (backed by Windows DPAPI on Win10/11/Server 2022) when available,
 * falling back to local AES-256-GCM key file with 0600 permissions if OS keyring is unavailable.
 */
export function createDesktopCipher(userDataDir: string): SecretCipher {
  const fallback = createLocalAesCipher(path.join(userDataDir, '.secret-key'));
  const osAvailable = safeStorage.isEncryptionAvailable();

  return {
    isOsProtected: osAvailable,
    encrypt(plain: string): string {
      if (!plain) return '';
      if (safeStorage.isEncryptionAvailable()) {
        return `dpapi:${safeStorage.encryptString(plain).toString('base64')}`;
      }
      return fallback.encrypt(plain);
    },
    decrypt(encrypted: string): string {
      if (!encrypted) return '';
      if (encrypted.startsWith('dpapi:')) {
        if (!safeStorage.isEncryptionAvailable()) {
          throw new Error('当前系统安全存储不可用，无法解密 API Key');
        }
        return safeStorage.decryptString(Buffer.from(encrypted.slice(6), 'base64'));
      }
      return fallback.decrypt(encrypted);
    },
  };
}

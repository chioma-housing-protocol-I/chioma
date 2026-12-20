import { Test, TestingModule } from '@nestjs/testing';
import { getRepositoryToken } from '@nestjs/typeorm';
import { ConfigService } from '@nestjs/config';
import { JwtService } from '@nestjs/jwt';
import * as speakeasy from 'speakeasy';
import * as bcrypt from 'bcryptjs';
import * as crypto from 'crypto';
import { MfaService } from './mfa.service';
import {
  MfaDevice,
  MfaDeviceStatus,
  MfaDeviceType,
} from '../entities/mfa-device.entity';
import { User } from '../../users/entities/user.entity';

describe('MfaService', () => {
  let service: MfaService;
  let mockMfaDeviceRepository: {
    find: jest.Mock;
    findOne: jest.Mock;
    save: jest.Mock;
    create: jest.Mock;
  };
  let mockUserRepository: {
    findOne: jest.Mock;
  };

  beforeEach(async () => {
    mockMfaDeviceRepository = {
      find: jest.fn(),
      findOne: jest.fn(),
      save: jest.fn(),
      create: jest.fn((input: Partial<MfaDevice>) => input as MfaDevice),
    };
    mockUserRepository = {
      findOne: jest.fn(),
    };

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        MfaService,
        {
          provide: getRepositoryToken(MfaDevice),
          useValue: mockMfaDeviceRepository,
        },
        {
          provide: getRepositoryToken(User),
          useValue: mockUserRepository,
        },
        {
          provide: ConfigService,
          useValue: {
            get: jest.fn((key: string) =>
              key === 'SECURITY_ENCRYPTION_KEY' ? 'a'.repeat(32) : undefined,
            ),
          },
        },
        { provide: JwtService, useValue: {} },
      ],
    }).compile();

    service = module.get(MfaService);
  });

  describe('disableMfa', () => {
    it('issues a single batched save for all active devices instead of one per device (#2078)', async () => {
      const devices = [
        { id: 'device-1', status: MfaDeviceStatus.ACTIVE },
        { id: 'device-2', status: MfaDeviceStatus.ACTIVE },
        { id: 'device-3', status: MfaDeviceStatus.ACTIVE },
      ] as MfaDevice[];
      mockMfaDeviceRepository.find.mockResolvedValue(devices);

      await service.disableMfa('user-1');

      expect(mockMfaDeviceRepository.save).toHaveBeenCalledTimes(1);
      expect(mockMfaDeviceRepository.save).toHaveBeenCalledWith(
        devices.map((d) =>
          expect.objectContaining({
            id: d.id,
            status: MfaDeviceStatus.DISABLED,
          }),
        ),
      );
      devices.forEach((d) => expect(d.status).toBe(MfaDeviceStatus.DISABLED));
    });

    it('does not call save at all when the user has no active devices', async () => {
      mockMfaDeviceRepository.find.mockResolvedValue([]);

      await service.disableMfa('user-1');

      expect(mockMfaDeviceRepository.save).not.toHaveBeenCalled();
    });
  });

  describe('generateMfaSecret (#2281)', () => {
    it('throws when the user does not exist', async () => {
      mockUserRepository.findOne.mockResolvedValue(null);

      await expect(service.generateMfaSecret('user-1')).rejects.toThrow(
        'User not found',
      );
    });

    it('throws when the user already has an active TOTP device', async () => {
      mockUserRepository.findOne.mockResolvedValue({
        id: 'user-1',
        email: 'a@b.com',
      });
      mockMfaDeviceRepository.findOne.mockResolvedValue({
        id: 'device-1',
        status: MfaDeviceStatus.ACTIVE,
      });

      await expect(service.generateMfaSecret('user-1')).rejects.toThrow(
        'MFA is already enabled for this user',
      );
    });

    it('persists an encrypted secret and hashed backup codes, and returns the plaintext ones', async () => {
      mockUserRepository.findOne.mockResolvedValue({
        id: 'user-1',
        email: 'a@b.com',
      });
      mockMfaDeviceRepository.findOne.mockResolvedValue(null);
      mockMfaDeviceRepository.save.mockImplementation((d) =>
        Promise.resolve(d),
      );

      const result = await service.generateMfaSecret('user-1', 'My Phone');

      expect(result.secret).toMatch(/^[A-Z2-7]+=*$/); // base32
      expect(result.qrCodeUrl).toMatch(/^data:image\/png;base64,/);
      expect(result.backupCodes).toHaveLength(10);
      // Every backup code is unique hex and never stored in plaintext.
      expect(new Set(result.backupCodes).size).toBe(10);

      const saved = mockMfaDeviceRepository.save.mock.calls[0][0] as MfaDevice;
      expect(saved.userId).toBe('user-1');
      expect(saved.type).toBe(MfaDeviceType.TOTP);
      expect(saved.deviceName).toBe('My Phone');
      // The stored secret is encrypted (iv:cipherText), not the plaintext base32 secret.
      expect(saved.secretKey).toMatch(/^[0-9a-f]{32}:[0-9a-f]+$/);
      expect(saved.secretKey).not.toContain(result.secret);
      // Stored backup codes are bcrypt hashes, not the plaintext codes.
      const storedCodes: string[] = JSON.parse(
        saved.backupCodes as unknown as string,
      ) as string[];
      expect(storedCodes).toHaveLength(10);
      for (let i = 0; i < storedCodes.length; i++) {
        expect(storedCodes[i]).not.toBe(result.backupCodes[i]);
        expect(
          await bcrypt.compare(result.backupCodes[i], storedCodes[i]),
        ).toBe(true);
      }
    });

    it('defaults the device name when none is given', async () => {
      mockUserRepository.findOne.mockResolvedValue({
        id: 'user-1',
        email: 'a@b.com',
      });
      mockMfaDeviceRepository.findOne.mockResolvedValue(null);
      mockMfaDeviceRepository.save.mockImplementation((d) =>
        Promise.resolve(d),
      );

      await service.generateMfaSecret('user-1');

      const saved = mockMfaDeviceRepository.save.mock.calls[0][0] as MfaDevice;
      expect(saved.deviceName).toBe('Authenticator App');
    });
  });

  describe('verifyTotpToken (#2281)', () => {
    it('throws when the user has no active TOTP device', async () => {
      mockMfaDeviceRepository.findOne.mockResolvedValue(null);

      await expect(service.verifyTotpToken('user-1', '123456')).rejects.toThrow(
        'MFA not enabled for this user',
      );
    });

    it('returns true and updates lastUsedAt for a valid current token', async () => {
      const secret = speakeasy.generateSecret({ length: 32 });
      const encryptedSecret = encryptForTest(secret.base32);
      const device = {
        id: 'device-1',
        secretKey: encryptedSecret,
        lastUsedAt: null as Date | null,
      } as MfaDevice;
      mockMfaDeviceRepository.findOne.mockResolvedValue(device);
      mockMfaDeviceRepository.save.mockResolvedValue(device);

      const token = speakeasy.totp({
        secret: secret.base32,
        encoding: 'base32',
      });

      const result = await service.verifyTotpToken('user-1', token);

      expect(result).toBe(true);
      expect(device.lastUsedAt).toBeInstanceOf(Date);
      expect(mockMfaDeviceRepository.save).toHaveBeenCalledWith(device);
    });

    it('returns false and does not touch lastUsedAt for an invalid token', async () => {
      const secret = speakeasy.generateSecret({ length: 32 });
      const encryptedSecret = encryptForTest(secret.base32);
      const device = {
        id: 'device-1',
        secretKey: encryptedSecret,
        lastUsedAt: null as Date | null,
      } as MfaDevice;
      mockMfaDeviceRepository.findOne.mockResolvedValue(device);

      const result = await service.verifyTotpToken('user-1', '000000');

      expect(result).toBe(false);
      expect(device.lastUsedAt).toBeNull();
      expect(mockMfaDeviceRepository.save).not.toHaveBeenCalled();
    });

    it('rejects a token generated from a different secret', async () => {
      const deviceSecret = speakeasy.generateSecret({ length: 32 });
      const otherSecret = speakeasy.generateSecret({ length: 32 });
      const device = {
        id: 'device-1',
        secretKey: encryptForTest(deviceSecret.base32),
        lastUsedAt: null as Date | null,
      } as MfaDevice;
      mockMfaDeviceRepository.findOne.mockResolvedValue(device);

      const wrongToken = speakeasy.totp({
        secret: otherSecret.base32,
        encoding: 'base32',
      });

      expect(await service.verifyTotpToken('user-1', wrongToken)).toBe(false);
    });
  });

  describe('verifyBackupCode (#2281)', () => {
    it('throws when the user has no active device with backup codes', async () => {
      mockMfaDeviceRepository.findOne.mockResolvedValue(null);

      await expect(
        service.verifyBackupCode('user-1', 'ABCD1234'),
      ).rejects.toThrow('MFA not enabled for this user');
    });

    // bcryptjs is globally mocked in this project (src/test/mocks/bcryptjs.ts)
    // to always resolve `compare` to true, so these tests drive it explicitly
    // per-call via jest.spyOn, matching the pattern used throughout
    // auth.service.spec.ts, rather than relying on real hashing.
    it('accepts a valid backup code, removes it, and keeps the rest intact', async () => {
      const plainCodes = ['AAAA1111', 'BBBB2222', 'CCCC3333'];
      const hashedCodes = plainCodes.map((c) => `hashed-${c}`);
      const device = {
        id: 'device-1',
        backupCodes: JSON.stringify(hashedCodes),
      } as MfaDevice;
      mockMfaDeviceRepository.findOne.mockResolvedValue(device);
      mockMfaDeviceRepository.save.mockResolvedValue(device);
      jest
        .spyOn(bcrypt, 'compare')
        .mockImplementation((code, hash) =>
          Promise.resolve(hash === `hashed-${code as string}`),
        );

      const result = await service.verifyBackupCode('user-1', 'BBBB2222');

      expect(result).toBe(true);
      const remaining: string[] = JSON.parse(
        device.backupCodes as unknown as string,
      ) as string[];
      expect(remaining).toEqual(['hashed-AAAA1111', 'hashed-CCCC3333']);
      // The used code can never be presented again.
      expect(await service.verifyBackupCode('user-1', 'BBBB2222')).toBe(false);
    });

    it('sets backupCodes to null once the last code is used', async () => {
      const device = {
        id: 'device-1',
        backupCodes: JSON.stringify(['hashed-ONLY0001']),
      } as MfaDevice;
      mockMfaDeviceRepository.findOne.mockResolvedValue(device);
      mockMfaDeviceRepository.save.mockResolvedValue(device);
      jest
        .spyOn(bcrypt, 'compare')
        .mockImplementation((code, hash) =>
          Promise.resolve(hash === `hashed-${code as string}`),
        );

      const result = await service.verifyBackupCode('user-1', 'ONLY0001');

      expect(result).toBe(true);
      expect(device.backupCodes).toBeNull();
    });

    it('returns false for a code that does not match any backup code', async () => {
      const device = {
        id: 'device-1',
        backupCodes: JSON.stringify(['hashed-AAAA1111', 'hashed-BBBB2222']),
      } as MfaDevice;
      mockMfaDeviceRepository.findOne.mockResolvedValue(device);
      jest
        .spyOn(bcrypt, 'compare')
        .mockImplementation((code, hash) =>
          Promise.resolve(hash === `hashed-${code as string}`),
        );

      const result = await service.verifyBackupCode('user-1', 'ZZZZ9999');

      expect(result).toBe(false);
      expect(mockMfaDeviceRepository.save).not.toHaveBeenCalled();
    });
  });
});

// Mirrors MfaService's own private encryptSecret, using the same
// SECURITY_ENCRYPTION_KEY fixture configured for these tests, so verifyTotpToken
// tests can produce a device.secretKey the service's decryptSecret can read.
function encryptForTest(secret: string): string {
  const algorithm = 'aes-256-cbc';
  const key = crypto.createHash('sha256').update('a'.repeat(32)).digest();
  const iv = crypto.randomBytes(16);
  const cipher = crypto.createCipheriv(algorithm, key, iv);
  let encrypted = cipher.update(secret, 'utf8', 'hex');
  encrypted += cipher.final('hex');
  return iv.toString('hex') + ':' + encrypted;
}

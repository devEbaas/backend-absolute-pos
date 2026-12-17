import { generateKeyPairSync, verify } from 'crypto';
import {
  generateOfflineLicenseKey,
  signingKeyEnvFor,
} from './license-signing.util';

const pair = () => {
  const { publicKey, privateKey } = generateKeyPairSync('ed25519', {
    publicKeyEncoding: { type: 'spki', format: 'pem' },
    privateKeyEncoding: { type: 'pkcs8', format: 'pem' },
  });
  return { publicKey, b64: Buffer.from(privateKey).toString('base64') };
};

const verifies = (key: string, hw: string, publicKey: string) =>
  verify(
    null,
    Buffer.from(hw, 'utf8'),
    publicKey,
    Buffer.from(key.replace(/^POS2-/, ''), 'hex'),
  );

describe('generateOfflineLicenseKey por app', () => {
  const HW = 'A1B2C3D4E5F6A7B8C9D0E1F2A3B4C5D6';
  const shared = pair();
  const comanda = pair();
  const env = { ...process.env };

  beforeEach(() => {
    process.env.OFFLINE_LICENSE_PRIVATE_KEY = shared.b64;
    delete process.env.OFFLINE_LICENSE_PRIVATE_KEY_COMANDA;
  });
  afterAll(() => {
    process.env = env;
  });

  it('POS firma con la llave compartida y prefijo POS2-', () => {
    const key = generateOfflineLicenseKey(HW);
    expect(key).toMatch(/^POS2-[0-9A-F]+$/);
    expect(verifies(key, HW, shared.publicKey)).toBe(true);
  });

  it('Comanda sin llave propia configurada: usa la compartida (como antes)', () => {
    expect(signingKeyEnvFor('absolute-comanda')).toBe(
      'OFFLINE_LICENSE_PRIVATE_KEY',
    );
    const key = generateOfflineLicenseKey(HW, 'absolute-comanda');
    expect(verifies(key, HW, shared.publicKey)).toBe(true);
  });

  it('Comanda con llave propia: su clave no valida con la de POS ni al revés', () => {
    process.env.OFFLINE_LICENSE_PRIVATE_KEY_COMANDA = comanda.b64;
    const comandaKey = generateOfflineLicenseKey(HW, 'absolute-comanda');
    expect(comandaKey.startsWith('POS2-')).toBe(true);
    expect(verifies(comandaKey, HW, comanda.publicKey)).toBe(true);
    expect(verifies(comandaKey, HW, shared.publicKey)).toBe(false);

    const posKey = generateOfflineLicenseKey(HW, 'absolute-pos');
    expect(verifies(posKey, HW, shared.publicKey)).toBe(true);
    expect(verifies(posKey, HW, comanda.publicKey)).toBe(false);
  });

  it('variable con solo espacios cuenta como vacía', () => {
    process.env.OFFLINE_LICENSE_PRIVATE_KEY_COMANDA = '   ';
    expect(signingKeyEnvFor('absolute-comanda')).toBe(
      'OFFLINE_LICENSE_PRIVATE_KEY',
    );
  });
});

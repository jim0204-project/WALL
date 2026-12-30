import { describe, expect, it } from 'vitest';
import jsQR from 'jsqr';
import { encode } from 'uqr';
import { codeFrom, linkFor } from './link';

const code = 'abcdefghijklmnopqrstuvwxyz'.replace(/[a-f]/g, c => '234567'['abcdef'.indexOf(c)]);

describe('QR Code 連結', () => {
  it('連結、純同步碼、分段的同步碼都看得懂', () => {
    expect(codeFrom(linkFor('https://example.com', code))).toBe(code);
    expect(codeFrom(code)).toBe(code);
    expect(codeFrom(` ${code.toUpperCase().match(/.{1,5}/g)!.join('-')} `)).toBe(code);
  });
  it('其他 QR Code 不會誤認', () => {
    for (const s of ['', 'https://example.com/', `https://example.com/${code}`, 'WIFI:S:home;T:WPA;P:12345678;;', `${code}a`, 'https://x.y/#sync=short', '4710088412345']) expect(codeFrom(s), s).toBeNull();
  });
  it('產生的圖掃得回來', () => {
    const q = encode(linkFor('https://wall.example.workers.dev', code), { ecc: 'M', border: 4 }), k = 5, n = q.size * k, px = new Uint8ClampedArray(n * n * 4).fill(255);
    for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) if (q.data[Math.floor(y / k)][Math.floor(x / k)]) px.fill(0, (y * n + x) * 4, (y * n + x) * 4 + 3);
    expect(codeFrom(jsQR(px, n, n)!.data)).toBe(code);
  });
});

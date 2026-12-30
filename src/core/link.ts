/** 從 QR Code 內容、連結或手打的文字取出 26 碼同步碼；不是同步碼就回傳 null */
export function codeFrom(text: string): string | null {
  const link = /[#&?]sync=([^&#\s]+)/i.exec(text)?.[1];
  if (!link && /[:/?#]/.test(text)) return null; // 其他網址
  const code = (link ?? text).toLowerCase().replace(/[\s-]/g, '');
  return /^[a-z2-7]{26}$/.test(code) ? code : null;
}
export const linkFor = (origin: string, code: string) => `${origin}/#sync=${code}`;

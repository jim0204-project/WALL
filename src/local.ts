import { fromServer } from './core/i18n';
/** 電腦版（localhost:5566）的本機服務 */
export const onPc = () => ['localhost', '127.0.0.1'].includes(location.hostname);
export const local = async (path: string, body?: unknown): Promise<any> => {
  const r = await fetch(`/local/${path}`, body === undefined ? {} : { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Wall': '1' }, body: JSON.stringify(body) });
  if (!r.headers.get('content-type')?.includes('json')) throw new Error('not local');
  const d = await r.json();
  if (!r.ok) throw new Error(fromServer(String(d.error)));
  return d;
};

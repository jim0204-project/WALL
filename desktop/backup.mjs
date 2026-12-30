/** 這次備份是否到期。錯過的排程（電腦關機）開機後會補做一次 */
export function isDue(config, lastOk, now) {
  if (config.every === 'off') return false;
  if (config.every === 'hour') return now - lastOk >= 3600e3;
  const [h, m] = config.time.split(':').map(Number), d = new Date(now);
  d.setHours(h, m, 0, 0);
  if (config.every === 'week') d.setDate(d.getDate() - d.getDay());
  if (d.getTime() > now) d.setDate(d.getDate() - (config.every === 'week' ? 7 : 1));
  return lastOk < d.getTime();
}

/** 雲端專案 → 可直接在 App 開啟的 .wall 檔；檔名附上編號避免同名互蓋 */
export const filesOf = projects => projects.map(p => ({
  name: `${p.name.replace(/[\\/:*?"<>|\x00-\x1f]/g, '_').replace(/[. ]+$/, '') || '平面圖'}-${p.id.slice(-6)}.wall`,
  text: JSON.stringify({ format: 'wall', version: 1, id: p.id, name: p.name, updatedAt: p.updatedAt, plan: JSON.parse(p.data) }, null, 1),
}));

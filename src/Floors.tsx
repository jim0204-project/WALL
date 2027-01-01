import { tr } from './core/i18n';
import { useEffect, useState } from 'react';
import { addFloor, floorName, floorsOf, levelOf, removeFloor } from './core/floors';
import { itemOf } from './core/furniture';
import { uid } from './core/geometry';
import type { Plan, Settings } from './core/types';
import { fmtArea } from './core/units';
import { shapeOf } from './render';
import { Seg } from './Panels';
import { commit, setState, showFloor, useStore } from './store';

export const areaOf = (plan: Plan, s: Settings) => shapeOf(plan, s.areaBasis).rooms.reduce((n, r) => n + (s.areaBasis === 'net' ? r.net : r.center), 0);

/** 樓層面板：切換、增加、命名、刪除 */
export function FloorPanel({ onClose }: { onClose: () => void }) {
  const { project: { plan }, settings } = useStore(s => s);
  const floors = floorsOf(plan), now = levelOf(plan), lower = floors.find(f => f.level === now - 1)?.plan;
  const [copy, setCopy] = useState(1), [ask, setAsk] = useState<number | null>(null), [name, setName] = useState(plan.floorName ?? '');
  useEffect(() => { setName(plan.floorName ?? ''); setAsk(null); }, [now, plan.floorName]);
  const total = floors.reduce((n, f) => n + areaOf(f.plan, settings), 0);
  const isStair = (kind: string) => !!itemOf(kind)?.climb;
  const stairs = lower?.furniture.filter(f => isStair(f.kind)) ?? [];
  const change = (next: Plan) => { commit(next); setState({ sel: null, chain: null, mode: null, calib: null }); };
  const area = (mm2: number) => fmtArea(mm2, settings).join(tr('，'));
  return (
    <section className="sheet" aria-label={tr('樓層')}>
      <header><h2>{tr('樓層')}{floors.length > 1 && <small>{tr('　')}{tr('合計 {a}', { a: area(total) })}</small>}</h2><button className="text" onClick={onClose}>{tr('完成')}</button></header>
      <ul className="list floors">
        {[...floors].reverse().map(f => (
          <li key={f.level} className={f.level === now ? 'now' : undefined}>
            <button className="open" aria-current={f.level === now} onClick={() => showFloor(f.level)}>
              <b>{floorName(f.level, f.plan.floorName)}</b><small>{[f.level === now && tr('編輯中'), area(areaOf(f.plan, settings))].filter(Boolean).join(tr('　'))}</small></button>
            {floors.length > 1 && (ask === f.level
              ? <><button className="text danger" onClick={() => { change(removeFloor(plan, f.level)); setAsk(null); }}>{tr('確定刪除')}</button><button className="text" onClick={() => setAsk(null)}>{tr('取消')}</button></>
              : <button className="text danger" aria-label={tr('刪除 {a}', { a: floorName(f.level, f.plan.floorName) })} onClick={() => setAsk(f.level)}>{tr('刪除')}</button>)}
          </li>
        ))}
      </ul>
      <Seg label={tr('新增的樓層')} value={copy} onSet={setCopy} options={[[1, tr('沿用這層的牆與門窗')], [0, tr('空白')]]} />
      <div className="chips">
        <button className="chip" aria-pressed="true" onClick={() => change(addFloor(plan, 1, !!copy))}>{tr('往上加一層')}</button>
        <button className="chip" onClick={() => change(addFloor(plan, -1, !!copy))}>{tr('加地下室')}</button>
        {stairs.length > 0 && !plan.furniture.some(f => isStair(f.kind)) && <button className="chip" onClick={() => change({ ...plan, furniture: [...plan.furniture, ...stairs.map(f => ({ ...f, id: uid() }))] })}>{tr('沿用樓下的樓梯')}</button>}
      </div>
      <label className="field"><span>{tr('這一層的名稱')}</span><span className="box">
        <input value={name} maxLength={12} placeholder={floorName(now)} enterKeyHint="done" onChange={e => setName(e.target.value)}
          onBlur={() => { const n = name.trim(); if (n !== (plan.floorName ?? '')) commit({ ...plan, floorName: n || undefined }); }}
          onKeyDown={e => { if (e.key === 'Enter' && !e.nativeEvent.isComposing) e.currentTarget.blur(); e.stopPropagation(); }} /></span></label>
    </section>
  );
}

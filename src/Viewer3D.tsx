import { tr } from './core/i18n';
import { useEffect, useMemo, useRef, useState } from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { GLTFExporter } from 'three/addons/exporters/GLTFExporter.js';
import { slice, type Built } from './model';
import type { UnderData } from './core/trace';
import { safeName, saveFile } from './files';
import { clock, compassName, heading, PLACES, SEASONS, sunAt, sunTimes, today, type PlaceId, type SunSettings } from './core/sun';
import { Seg } from './Panels';
import { updateSettings, useStore } from './store';

type Light = { alt: number; dir: { x: number; z: number }; roof: boolean } | null;
type Api = { view: (v: 'iso' | 'top' | 'in' | 'north') => void; light: (l: Light) => void; north: (deg: number) => void; cut: (t: number) => void; glass: (on: boolean) => void; save: () => Promise<void>; slice: (t: number) => UnderData | null; tip: () => void; floor: (level: number | null) => void };

const PLAN_DIR = ['上方', '右上方', '右方', '右下方', '下方', '左下方', '左方', '左上方'];

export default function Viewer3D({ build, name, north: saved, onNorth, onClose, onSlice }: { build: () => Built; name: string; north?: number; onNorth?: (deg: number) => void; onClose: () => void; onSlice?: (d: UnderData) => void }) {
  const host = useRef<HTMLDivElement>(null), sheet = useRef<HTMLDivElement>(null), needle = useRef<SVGGElement>(null), api = useRef<Api | null>(null);
  const [show, setShow] = useState<number | null>(null), [floors, setFloors] = useState<{ level: number; name: string }[]>([]);
  const [cut, setCut] = useState(100), [glass, setGlass] = useState(false), [error, setError] = useState('');
  const sun = useStore(s => s.settings.sun), [panel, setPanel] = useState<'north' | 'light' | null>(null);
  const [north, setNorth] = useState(saved ?? 0);
  const setSun = (p: Partial<SunSettings>) => updateSettings({ sun: { ...sun, ...p } });
  const keepNorth = (n = north) => { if (n !== (saved ?? 0)) onNorth?.(n); };
  const date = sun.date || today(), place = PLACES[sun.place] ?? PLACES.taipei, now = sunAt(date, sun.minutes, place);
  const times = useMemo(() => sunTimes(date, place), [date, place]);

  useEffect(() => {
    const el = host.current!;
    let renderer: THREE.WebGLRenderer;
    try { renderer = new THREE.WebGLRenderer({ antialias: true }); } catch { setError(tr('這台裝置的瀏覽器無法顯示 3D。')); return; }
    const built = build(), { group, cx, cz, size } = built;
    let top = built.top, base = 0, only = null as number | null, roofOn = false;
    setFloors((built.floors ?? []).map(({ level, name }) => ({ level, name })));
    setShow(null); setCut(100);
    const scene = new THREE.Scene();
    const sky = new THREE.Color('#dfe8f5'), hemi = new THREE.HemisphereLight('#ffffff', '#8a93a5', 1.7);
    scene.background = sky;
    // 自然光模式的微弱補光，跟著視線走，沒曬到太陽的牆面之間才分得出轉角
    const fill = new THREE.DirectionalLight('#ffffff', 0);
    scene.add(group, hemi, fill, fill.target);
    if (built.roof) { built.roof.visible = false; scene.add(built.roof); }
    const spot = () => built.floors?.find(f => f.level === only)?.inside ?? built.inside;
    const sun = new THREE.DirectionalLight('#fff4e0', 2.2);
    sun.target.position.set(cx, 0, cz);
    sun.castShadow = true;
    sun.shadow.mapSize.set(2048, 2048);
    sun.shadow.normalBias = 0.03;
    Object.assign(sun.shadow.camera, { left: -size, right: size, top: size, bottom: -size, near: 0.1, far: size * 4 });
    const ground = new THREE.Mesh(new THREE.PlaneGeometry(size * 12, size * 12), new THREE.MeshStandardMaterial({ color: '#dfe8f5', roughness: 1 }));
    ground.rotation.x = -Math.PI / 2;
    ground.position.set(cx, -0.105, cz);
    ground.receiveShadow = true;
    scene.add(sun, sun.target, ground);

    renderer.shadowMap.enabled = true;
    renderer.shadowMap.autoUpdate = false; // 光線或模型變動時才重算陰影，轉視角比較順
    renderer.setPixelRatio(Math.min(2, window.devicePixelRatio));
    el.appendChild(renderer.domElement);
    const cam = new THREE.PerspectiveCamera(45, 1, 0.05, size * 20);
    const ctl = new OrbitControls(cam, renderer.domElement);
    ctl.maxDistance = size * 5;
    ctl.minDistance = 0.1;
    const plane = new THREE.Plane(new THREE.Vector3(0, -1, 0), top + 0.01);
    for (const m of built.clip) m.clippingPlanes = [plane];
    renderer.localClippingEnabled = true;

    let raf = 0, northDeg = 0;
    const draw = () => {
      raf = 0;
      fill.position.copy(cam.position); fill.target.position.copy(ctl.target);
      renderer.render(scene, cam);
      needle.current?.setAttribute('transform', `rotate(${northDeg + ctl.getAzimuthalAngle() * 180 / Math.PI})`);
    };
    const ask = () => { if (!raf) raf = requestAnimationFrame(draw); };
    ctl.addEventListener('change', ask);
    const view: Api['view'] = v => {
      ctl.maxPolarAngle = v === 'in' ? Math.PI : Math.PI / 2 - 0.02;
      // 直向螢幕較窄，拉遠一點才放得下
      cam.fov = v === 'in' ? 70 : 45;
      cam.updateProjectionMatrix();
      const k = size * 1.75 / Math.min(1, cam.aspect * 1.25);
      if (v === 'north') { const h = heading(northDeg); cam.position.set(cx - h.x * 0.001, base + k, cz - h.z * 0.001); ctl.target.set(cx, base, cz); }
      else if (v === 'top') { cam.position.set(cx, base + k, cz + 0.001); ctl.target.set(cx, base, cz); }
      else if (v === 'iso') { const mid = base + Math.max(0.5, (top - base) * 0.35 - 0.5); cam.position.set(cx + k * 0.42, mid + k * 0.58, cz + k * 0.62); ctl.target.set(cx, mid, cz); }
      else {
        const { at: { x, y: z }, y: up, look } = spot();
        // 轉動中心放在眼前 0.3 公尺，拖曳時像原地轉頭
        const l = look ?? { x: x + 1, y: z - 1 }, d = Math.hypot(l.x - x, l.y - z) || 1;
        cam.position.set(x, up + 1.6, z);
        ctl.target.set(x + (l.x - x) / d * 0.3, up + 1.57, z + (l.y - z) / d * 0.3);
      }
      ctl.update();
      ask();
    };
    let ready = false;
    const ro = new ResizeObserver(() => {
      if (!el.clientWidth || !el.clientHeight) return;
      const W = el.clientWidth, H = el.clientHeight;
      renderer.setSize(W, H);
      cam.aspect = W / H;
      cam.setViewOffset(W, H, 0, (sheet.current?.offsetHeight ?? 0) / 2, W, H); // 模型置中在面板上方的空間
      cam.updateProjectionMatrix();
      if (!ready) { ready = true; view('iso'); }
      ask();
    });
    ro.observe(el);
    if (sheet.current) ro.observe(sheet.current);
    const mix = (a: string, b: string, t: number) => new THREE.Color(a).lerp(new THREE.Color(b), Math.min(1, Math.max(0, t)));
    api.current = {
      view,
      north: deg => { northDeg = deg; ask(); },
      light: l => {
        roofOn = !!l?.roof;
        if (built.roof) built.roof.visible = roofOn;
        if (!l) {
          sun.position.set(cx - size * 0.7, size * 1.4, cz + size * 0.5);
          sun.color.set('#fff4e0'); sun.intensity = 2.2;
          hemi.color.set('#ffffff'); hemi.intensity = 1.7; fill.intensity = 0;
          sky.set('#dfe8f5');
        } else {
          // 低角度偏橘、日落後只剩天光
          const a = l.alt * Math.PI / 180, r = size * 1.7, day = Math.min(1, Math.max(0, (l.alt + 6) / 18));
          sun.position.set(cx + l.dir.x * Math.cos(a) * r, Math.max(0.01, Math.sin(a)) * r, cz + l.dir.z * Math.cos(a) * r);
          sun.color.copy(mix('#ff8f45', '#fff3dd', l.alt / 30));
          sun.intensity = l.alt <= 0 ? 0 : 3.4 * Math.min(1, 0.25 + l.alt / 20);
          hemi.color.copy(mix('#7f93c8', '#ffffff', day));
          hemi.intensity = 0.45 + 0.75 * day; fill.intensity = 0.15 + 0.6 * day;
          sky.copy(l.alt < 4 ? mix('#1c2947', '#f2c39a', (l.alt + 8) / 12) : mix('#f2c39a', '#cfe3f7', (l.alt - 4) / 12));
        }
        (ground.material as THREE.MeshStandardMaterial).color.copy(l ? mix('#5b6680', '#dfe5ea', (l.alt + 6) / 18) : new THREE.Color('#dfe8f5'));
        renderer.shadowMap.needsUpdate = true;
        ask();
      },
      cut: t => { plane.constant = base + 0.02 + (top - base - 0.01) * t; ask(); },
      floor: level => {
        only = level;
        const f = built.floors?.find(k => k.level === level);
        for (const k of built.floors ?? []) k.group.visible = k.roof.visible = !f || k === f;
        base = f?.y0 ?? 0; top = f?.y1 ?? built.top; plane.constant = top + 0.01;
        ground.position.y = base - 0.105;
        setShow(f ? f.level : null); setCut(100);
        renderer.shadowMap.needsUpdate = true;
        view('iso');
      },
      glass: on => { for (const m of built.walls) { m.transparent = on; m.opacity = on ? 0.35 : 1; m.depthWrite = !on; m.needsUpdate = true; } ask(); },
      slice: t => slice(built, t >= 1 ? Math.min(1.2, top / 2) : 0.02 + (top - 0.01) * t),
      tip: () => { group.rotateOnWorldAxis(new THREE.Vector3(1, 0, 0), Math.PI / 2); group.position.y = 0; group.updateMatrixWorld(true);
        const b = new THREE.Box3().setFromObject(group), c = b.getCenter(new THREE.Vector3());
        group.position.x -= c.x; group.position.z -= c.z; group.position.y -= b.min.y; group.updateMatrixWorld(true);
        renderer.shadowMap.needsUpdate = true; top = b.max.y - b.min.y; plane.constant = top + 0.01; setCut(100); view('iso'); },
      save: async () => {
        const buf = await new GLTFExporter().parseAsync(group, { binary: true }) as ArrayBuffer;
        await saveFile(new File([buf], `${safeName(name)}.glb`, { type: 'model/gltf-binary' }));
      },
    };
    return () => {
      ro.disconnect(); cancelAnimationFrame(raf); ctl.dispose();
      if (!built.imported) group.traverse(o => (o as THREE.Mesh).geometry?.dispose());
      built.roof?.traverse(o => (o as THREE.Mesh).geometry?.dispose());
      built.clip.forEach(m => m.dispose());
      renderer.dispose(); renderer.domElement.remove();
      api.current = null;
    };
  }, [build, name]);
  useEffect(() => { api.current?.north(north); }, [build, name, north]);
  useEffect(() => {
    api.current?.light(sun.on ? { alt: now.alt, dir: heading(north + now.az), roof: sun.roof } : null);
  }, [build, name, north, sun.on, sun.roof, now.alt, now.az]);

  return (
    <div className="viewer" role="dialog" aria-label={tr('3D 預覽')}>
      <div ref={host} className="host" />
      {error && <p className="readout" role="alert">{error}</p>}
      <div className="topbar">
        <button className="btn" onClick={onClose}>{tr('回平面圖')}</button>
        <span className="grow" />
        {onSlice
          ? <button className="btn primary" onClick={() => { const d = api.current?.slice(cut / 100); if (d) onSlice(d); else setError(tr('這個高度沒有切到任何東西，請移動剖切高度。')); }}>{tr('剖成底圖')}</button>
          : <button className="btn" onClick={() => api.current?.save().catch(() => setError(tr('模型輸出失敗，請再試一次。')))}>{tr('輸出 GLB')}</button>}
      </div>
      <button className="compass" aria-label={tr('指北針，設定北方')} aria-expanded={panel === 'north'} onClick={() => setPanel(panel === 'north' ? null : 'north')}>
        <svg viewBox="-50 -50 100 100" aria-hidden="true"><g ref={needle}>
          <path d="M0-27L8 0H-8z" fill="#ff6b5e" /><path d="M0 27L8 0H-8z" fill="#bcd2f8" />
          <text y="-37" className="n">{tr('北|n')}</text><text x="38">{tr('東|e')}</text><text y="38">{tr('南|s')}</text><text x="-38">{tr('西|w')}</text>
        </g></svg>
      </button>
      <div className="sheet" ref={sheet}>
        {panel === 'north' && <>
          <div className="between"><b>{tr('北方：平面圖的{a}', { a: north % 360 ? tr('{a}（{b}°）', { a: tr(PLAN_DIR[Math.round(north / 45) % 8]), b: north }) : tr('正上方') })}</b><button className="text" onClick={() => setPanel(null)}>{tr('完成')}</button></div>
          <label className="slider"><span>{tr('轉動北方')}</span>
            <input type="range" min={0} max={359} value={north} onChange={e => setNorth(+e.target.value)} onPointerUp={() => keepNorth()} onTouchEnd={() => keepNorth()} onKeyUp={() => keepNorth()} onBlur={() => keepNorth()} /></label>
          <div className="chips">
            {[0, 90, 180, 270].map(d => <button key={d} className="chip" aria-pressed={north === d} onClick={() => { setNorth(d); keepNorth(d); }}>{tr(PLAN_DIR[d / 45])}</button>)}
            <button className="chip" onClick={() => api.current?.view('north')}>{tr('俯視，北朝上')}</button>
          </div>
        </>}
        {panel === 'light' && <>
          <div className="between"><b>{tr('自然光設定')}</b><button className="text" onClick={() => setPanel(null)}>{tr('完成')}</button></div>
          <Seg label={tr('季節')} value={date.slice(5)} options={SEASONS.map(([d, name]) => [d, tr(name)])} onSet={v => setSun({ date: `${date.slice(0, 4)}-${v}` })} />
          <div className="row">
            <label className="field"><span>{tr('日期')}</span><span className="box"><input type="date" value={date} onChange={e => { if (/^\d{4}-\d\d-\d\d$/.test(e.target.value)) setSun({ date: e.target.value === today() ? '' : e.target.value }); }} /></span></label>
            <label className="field"><span>{tr('地點')}</span><span className="box"><select value={sun.place} onChange={e => setSun({ place: e.target.value as PlaceId })}>
              {Object.entries(PLACES).map(([k, p]) => <option key={k} value={k}>{tr(p.name)}</option>)}</select></span></label>
          </div>
          {!onSlice && <Seg label={tr('屋頂')} value={+sun.roof} options={[[1, tr('擋光（陽光只從窗戶進來）')], [0, tr('不擋光')]]} onSet={v => setSun({ roof: !!v })} />}
        </>}
        {sun.on && panel !== 'north' && <>
          <p className="note">{now.alt > 0 ? tr('太陽在{a}方，高度 {b}°', { a: tr(compassName(now.az)), b: Math.round(now.alt) }) : tr('太陽在地平線下')}{tr('　')}{tr('日出 {a}，日落 {b}', { a: clock(times.rise), b: clock(times.set) })}</p>
          <label className="slider"><span>{tr('時間 {a}', { a: clock(sun.minutes) })}</span>
            <input type="range" min={300} max={1140} step={10} value={sun.minutes} onChange={e => setSun({ minutes: +e.target.value })} /></label>
        </>}
        {!panel && floors.length > 1 && <div className="seg floors" role="group" aria-label={tr('顯示樓層')}>
          <button aria-pressed={show === null} onClick={() => api.current?.floor(null)}>{tr('全部')}</button>
          {floors.map(f => <button key={f.level} aria-pressed={show === f.level} onClick={() => api.current?.floor(f.level)}>{f.name}</button>)}
        </div>}
        {!panel && <div className="chips">
          <button className="chip" aria-pressed={sun.on} onClick={() => setSun({ on: !sun.on })}>{tr('自然光')}</button>
          {sun.on && <button className="chip" onClick={() => setPanel('light')}>{tr('日期與地點')}</button>}
          <button className="chip" onClick={() => api.current?.view('iso')}>{tr('斜角')}</button>
          <button className="chip" onClick={() => api.current?.view('top')}>{tr('俯視')}</button>
          <button className="chip" onClick={() => api.current?.view('in')}>{tr('室內')}</button>
          <button className="chip" aria-pressed={glass} onClick={() => { setGlass(!glass); api.current?.glass(!glass); }}>{onSlice ? tr('半透明') : tr('牆半透明')}</button>
          {onSlice && <button className="chip" onClick={() => { api.current?.tip(); }}>{tr('翻轉 90°')}</button>}
        </div>}
        {!panel && <label className="slider"><span>{tr('剖切高度')}</span>
          <input type="range" min={5} max={100} value={cut} onChange={e => { const v = +e.target.value; setCut(v); api.current?.cut(v / 100); }} /></label>}
      </div>
    </div>
  );
}

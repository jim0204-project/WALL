import { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { GLTFExporter } from 'three/addons/exporters/GLTFExporter.js';
import { slice, type Built } from './model';
import type { UnderData } from './core/trace';
import { safeName, saveFile } from './files';

type Api = { view: (v: 'iso' | 'top' | 'in') => void; cut: (t: number) => void; glass: (on: boolean) => void; save: () => Promise<void>; slice: (t: number) => UnderData | null; tip: () => void };

export default function Viewer3D({ build, name, onClose, onSlice }: { build: () => Built; name: string; onClose: () => void; onSlice?: (d: UnderData) => void }) {
  const host = useRef<HTMLDivElement>(null), api = useRef<Api | null>(null);
  const [cut, setCut] = useState(100), [glass, setGlass] = useState(false), [error, setError] = useState('');

  useEffect(() => {
    const el = host.current!;
    let renderer: THREE.WebGLRenderer;
    try { renderer = new THREE.WebGLRenderer({ antialias: true }); } catch { setError('這台裝置的瀏覽器無法顯示 3D。'); return; }
    const built = build(), { group, cx, cz, size } = built;
    let top = built.top;
    const scene = new THREE.Scene();
    scene.background = new THREE.Color('#dfe8f5');
    scene.add(group, new THREE.HemisphereLight('#ffffff', '#8a93a5', 1.7));
    const sun = new THREE.DirectionalLight('#fff4e0', 2.2);
    sun.position.set(cx - size * 0.7, size * 1.4, cz + size * 0.5);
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
    renderer.setPixelRatio(Math.min(2, window.devicePixelRatio));
    el.appendChild(renderer.domElement);
    const cam = new THREE.PerspectiveCamera(45, 1, 0.05, size * 20);
    const ctl = new OrbitControls(cam, renderer.domElement);
    ctl.maxDistance = size * 5;
    ctl.minDistance = 0.1;
    const plane = new THREE.Plane(new THREE.Vector3(0, -1, 0), top + 0.01);
    for (const m of built.clip) m.clippingPlanes = [plane];
    renderer.localClippingEnabled = true;

    let raf = 0;
    const draw = () => { raf = 0; renderer.render(scene, cam); };
    const ask = () => { if (!raf) raf = requestAnimationFrame(draw); };
    ctl.addEventListener('change', ask);
    const view: Api['view'] = v => {
      ctl.maxPolarAngle = v === 'in' ? Math.PI : Math.PI / 2 - 0.02;
      // 直向螢幕較窄，拉遠一點才放得下
      const k = size * 1.75 / Math.min(1, cam.aspect * 1.25);
      if (v === 'top') { cam.position.set(cx, k, cz + 0.001); ctl.target.set(cx, 0, cz); }
      else if (v === 'iso') { cam.position.set(cx + k * 0.42, k * 0.62, cz + k * 0.62); ctl.target.set(cx, 0.5, cz); }
      else {
        const { x, y: z } = built.inside;
        cam.position.set(x, 1.6, z);
        ctl.target.set(x + 0.2, 1.55, z - 0.2);
      }
      ctl.update();
      ask();
    };
    let ready = false;
    const ro = new ResizeObserver(() => {
      if (!el.clientWidth || !el.clientHeight) return;
      renderer.setSize(el.clientWidth, el.clientHeight);
      cam.aspect = el.clientWidth / el.clientHeight;
      cam.updateProjectionMatrix();
      if (!ready) { ready = true; view('iso'); }
      ask();
    });
    ro.observe(el);
    api.current = {
      view,
      cut: t => { plane.constant = 0.02 + (top - 0.01) * t; ask(); },
      glass: on => { for (const m of built.walls) { m.transparent = on; m.opacity = on ? 0.35 : 1; m.depthWrite = !on; m.needsUpdate = true; } ask(); },
      slice: t => slice(built, t >= 1 ? Math.min(1.2, top / 2) : 0.02 + (top - 0.01) * t),
      tip: () => { group.rotateOnWorldAxis(new THREE.Vector3(1, 0, 0), Math.PI / 2); group.position.y = 0; group.updateMatrixWorld(true);
        const b = new THREE.Box3().setFromObject(group), c = b.getCenter(new THREE.Vector3());
        group.position.x -= c.x; group.position.z -= c.z; group.position.y -= b.min.y; group.updateMatrixWorld(true);
        top = b.max.y - b.min.y; plane.constant = top + 0.01; setCut(100); view('iso'); },
      save: async () => {
        const buf = await new GLTFExporter().parseAsync(group, { binary: true }) as ArrayBuffer;
        await saveFile(new File([buf], `${safeName(name)}.glb`, { type: 'model/gltf-binary' }));
      },
    };
    return () => {
      ro.disconnect(); cancelAnimationFrame(raf); ctl.dispose();
      if (!built.imported) group.traverse(o => (o as THREE.Mesh).geometry?.dispose());
      built.clip.forEach(m => m.dispose());
      renderer.dispose(); renderer.domElement.remove();
      api.current = null;
    };
  }, [build, name]);

  return (
    <div className="viewer" role="dialog" aria-label="3D 預覽">
      <div ref={host} className="host" />
      {error && <p className="readout" role="alert">{error}</p>}
      <div className="topbar">
        <button className="btn" onClick={onClose}>回平面圖</button>
        <span className="grow" />
        {onSlice
          ? <button className="btn primary" onClick={() => { const d = api.current?.slice(cut / 100); if (d) onSlice(d); else setError('這個高度沒有切到任何東西，請移動剖切高度。'); }}>剖成底圖</button>
          : <button className="btn" onClick={() => api.current?.save().catch(() => setError('模型輸出失敗，請再試一次。'))}>輸出 GLB</button>}
      </div>
      <div className="sheet">
        <div className="chips">
          <button className="chip" onClick={() => api.current?.view('iso')}>斜角</button>
          <button className="chip" onClick={() => api.current?.view('top')}>俯視</button>
          <button className="chip" onClick={() => api.current?.view('in')}>室內</button>
          <button className="chip" aria-pressed={glass} onClick={() => { setGlass(!glass); api.current?.glass(!glass); }}>{onSlice ? '半透明' : '牆半透明'}</button>
          {onSlice && <button className="chip" onClick={() => { api.current?.tip(); }}>翻轉 90°</button>}
        </div>
        <label className="slider"><span>剖切高度</span>
          <input type="range" min={5} max={100} value={cut} onChange={e => { const v = +e.target.value; setCut(v); api.current?.cut(v / 100); }} /></label>
      </div>
    </div>
  );
}

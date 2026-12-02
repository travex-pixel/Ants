import { useEffect, useRef } from 'react';
import type { FromWorker, KeeperCommand, ToWorker } from '@anthill/protocol';
import { WorldView } from '../render/world.ts';
import { layoutMode, useUi, type Tool } from '../state/store.ts';
import { antRole, antSentence, clockText, copy } from '../text/sentences.ts';

const SPEEDS = [1, 2, 4, 8];
let worker: Worker | null = null;
let view: WorldView | null = null;
let pending: KeeperCommand | null = null;
const send = (m: ToWorker, transfer: Transferable[] = []) => worker?.postMessage(m, transfer);

function setSpeed(speed: number): void { useUi.getState().set({ speed, paused: false }); send({ type: 'setSpeed', speed }); send({ type: 'setPaused', paused: false }); }
function togglePause(): void { const paused = !useUi.getState().paused; useUi.getState().set({ paused }); send({ type: 'setPaused', paused }); }
function setLens(lens: 0 | 1): void { useUi.getState().set({ lens }); view?.setLens(lens); }
function setTool(tool: Tool): void { useUi.getState().set({ tool, toolsOpen: false }); }
function deselect(): void { if (view) { view.selected = -1; view.follow = false; } useUi.getState().set({ selected: null, following: false }); }
function toggleFollow(): void { if (!view) return; view.follow = !view.follow; useUi.getState().set({ following: view.follow }); }
function runCommand(command: KeeperCommand): void { send({ type: 'command', command }); useUi.getState().set({ tended: true }); }

function place(x: number, y: number): boolean {
  const ui = useUi.getState();
  if (ui.tool === 'none') return false;
  const command: KeeperCommand = ui.tool === 'wipe' ? { type: 'wipe', x, y, radius: 6 } : { type: 'place', kind: ui.tool, x, y };
  if (!ui.tended) { pending = command; ui.set({ bulletin: null }); useUi.setState({ toolsOpen: false }); confirmOpen(true); return true; }
  runCommand(command);
  return true;
}
let confirmOpen: (open: boolean) => void = () => {};

function boot(host: HTMLElement): () => void {
  const params = new URLSearchParams(location.search);
  const seed = Number(params.get('seed')) || 20261202, workers = Number(params.get('workers')) || 400;
  worker = new Worker(new URL('../worker/host.ts', import.meta.url), { type: 'module' });
  let announced = false;
  worker.onmessage = (ev: MessageEvent<FromWorker>) => {
    const m = ev.data, ui = useUi.getState();
    if (m.type === 'ready') {
      const v = new WorldView(host, { onSelect: (slot) => { if (slot < 0) deselect(); else { ui.set({ following: false }); send({ type: 'query', slot }); } }, onPlace: place });
      v.init(m.width, m.height, m.capacity, m.entranceX, m.entranceY).then(() => { view = v; (window as unknown as { __anthill: unknown }).__anthill = { view: v, ui: useUi }; useUi.getState().set({ ready: true }); });
    } else if (m.type === 'snapshot') {
      view?.onSnapshot(m.buffer, m.count);
      send({ type: 'returnSnapshot', buffer: m.buffer }, [m.buffer]);
    } else if (m.type === 'surface') {
      view?.onSurface(m.buffer);
      send({ type: 'returnSurface', buffer: m.buffer }, [m.buffer]);
    } else if (m.type === 'summary') {
      ui.set({ summary: m.summary, tickMs: m.tickMs });
      if (!announced && m.summary.firstFoodTick >= 0) { announced = true; ui.set({ bulletin: copy.firstFood }); setTimeout(() => useUi.getState().set({ bulletin: null }), 6000); }
    } else if (m.type === 'ant') {
      if (m.info && view && m.info.slot === view.selected) ui.set({ selected: m.info }); else if (!m.info) deselect();
    }
  };
  send({ type: 'init', seed, workers });

  const poll = setInterval(() => { if (view && view.selected >= 0) send({ type: 'query', slot: view.selected }); }, 500);
  // The simulation runs only while the page is visible (blueprint: honest time).
  let wasPaused = false;
  const onVisibility = () => {
    if (document.hidden) { wasPaused = useUi.getState().paused; send({ type: 'setPaused', paused: true }); }
    else send({ type: 'setPaused', paused: wasPaused });
  };
  document.addEventListener('visibilitychange', onVisibility);
  const onKey = (e: KeyboardEvent) => {
    if (e.metaKey || e.ctrlKey || e.altKey) return;
    const k = e.key.toLowerCase();
    if (k === ' ') { e.preventDefault(); togglePause(); }
    else if (k >= '1' && k <= '4') setSpeed(SPEEDS[Number(k) - 1]);
    else if (k === 'l') setLens(useUi.getState().lens ? 0 : 1);
    else if (k === 'f') { if (useUi.getState().selected) toggleFollow(); }
    else if (k === 'e') { const s = useUi.getState().summary; if (s) view?.goTo(s.entranceX, s.entranceY, 8); }
    else if (k === '0') view?.fit();
    else if (k === '+' || k === '=') view?.zoomBy(1.25);
    else if (k === '-') view?.zoomBy(0.8);
    else if (k === 'arrowleft' || k === 'a') view?.pan(-60, 0);
    else if (k === 'arrowright' || k === 'd') view?.pan(60, 0);
    else if (k === 'arrowup' || k === 'w') view?.pan(0, -60);
    else if (k === 'arrowdown' || k === 's') view?.pan(0, 60);
    else if (k === 'escape') { const ui = useUi.getState(); if (ui.toolsOpen) ui.set({ toolsOpen: false }); else if (ui.tool !== 'none') setTool('none'); else deselect(); }
  };
  window.addEventListener('keydown', onKey);
  return () => { clearInterval(poll); document.removeEventListener('visibilitychange', onVisibility); window.removeEventListener('keydown', onKey); worker?.terminate(); worker = null; view?.app.destroy(true); view = null; };
}

function Readout({ label, value, color }: { label: string; value: string | number; color?: string }) {
  return (
    <div className="readout">
      <span className="label">{label}</span>
      <span className="value" style={color ? { color } : undefined}>{value}</span>
    </div>
  );
}

function TopBand() {
  const summary = useUi((s) => s.summary), mode = useUi((s) => s.mode);
  if (!summary) return null;
  const clock = clockText(summary.tick), compact = mode === 'compact';
  return (
    <>
      <div className="slot top-left plate chip">
        <span className="name serif clip">{copy.colonyName}</span>
        <span className="spec">Day {clock.day}{compact ? '' : ` · ${clock.time}`}</span>
      </div>
      <div className="slot top-right plate vitals" role="status" aria-label="Colony at a glance">
        <Readout label={copy.workers} value={summary.workers} />
        {!compact && <Readout label={copy.outside} value={summary.outside} />}
        <Readout label={copy.sugar} value={summary.sugar} color="var(--sugar)" />
        <Readout label={copy.protein} value={summary.protein} color="var(--protein)" />
      </div>
    </>
  );
}

function TimeControl() {
  const speed = useUi((s) => s.speed), paused = useUi((s) => s.paused), summary = useUi((s) => s.summary), mode = useUi((s) => s.mode);
  const pill = mode === 'compact';
  return (
    <div className="slot bottom-center plate segmented" role="group" aria-label="Time">
      <button aria-pressed={paused} aria-label={paused ? copy.play : copy.pause} onClick={togglePause} className="mono">{paused ? '▶' : 'Ⅱ'}</button>
      {pill ? (
        <button className="mono" aria-label="Change speed" aria-pressed={!paused} onClick={() => setSpeed(SPEEDS[(SPEEDS.indexOf(speed) + 1) % SPEEDS.length])}>{speed}×</button>
      ) : (
        SPEEDS.map((v) => <button key={v} className="mono" aria-pressed={!paused && speed === v} onClick={() => setSpeed(v)}>{v}×</button>)
      )}
      {!pill && summary && (<><span className="sep" /><span className="clock spec">{clockText(summary.tick).time}</span></>)}
    </div>
  );
}

function ToolCluster() {
  const lens = useUi((s) => s.lens), toolsOpen = useUi((s) => s.toolsOpen), tool = useUi((s) => s.tool);
  return (
    <div className="slot bottom-right">
      <button className="btn tool-btn" aria-pressed={lens === 1} onClick={() => setLens(lens ? 0 : 1)}>{copy.trails}</button>
      <button className="btn tool-btn" aria-pressed={toolsOpen || tool !== 'none'} onClick={() => (tool !== 'none' ? setTool('none') : useUi.getState().set({ toolsOpen: !toolsOpen }))}>{tool !== 'none' ? copy.done : copy.tools}</button>
    </div>
  );
}

function ToolsTray() {
  const open = useUi((s) => s.toolsOpen), tended = useUi((s) => s.tended);
  if (!open) return null;
  return (
    <div className="tray plate" role="dialog" aria-label={copy.tools}>
      <span className="spec">{tended ? copy.tended : copy.wild}</span>
      <div className="row">
        <button className="btn" onClick={() => setTool('sugar')}>{copy.feedSugar}</button>
        <button className="btn" onClick={() => setTool('insect')}>{copy.feedInsect}</button>
        <button className="btn" onClick={() => setTool('wipe')}>{copy.wipe}</button>
      </div>
    </div>
  );
}

function Bulletin() {
  const bulletin = useUi((s) => s.bulletin), tool = useUi((s) => s.tool);
  const text = tool === 'sugar' ? copy.placingSugar : tool === 'insect' ? copy.placingInsect : tool === 'wipe' ? copy.wiping : bulletin;
  if (!text) return null;
  return (
    <div className="slot bulletin plate" role="status">
      <span className="dot" style={{ background: 'var(--accent)' }} />
      <span className="clip">{text}</span>
    </div>
  );
}

function Inspector() {
  const a = useUi((s) => s.selected), following = useUi((s) => s.following);
  if (!a) return null;
  return (
    <aside className="inspector plate" aria-label="Selected ant">
      <div className="head">
        <span className="dot" style={{ background: '#8fb36b' }} />
        <span className="spec" style={{ color: 'var(--text-1)' }}>No. {a.id}</span>
        <span style={{ flex: 1 }} />
        <button className="btn quiet" onClick={deselect} aria-label={copy.close}>✕</button>
      </div>
      <p className="sentence" style={{ margin: 0 }}>{antSentence(a)}</p>
      <div className="row">
        <span className="role clip">{antRole(a)}</span>
        <button className={`btn ${following ? '' : 'primary'}`} aria-pressed={following} onClick={toggleFollow}>{following ? copy.following : copy.follow}</button>
      </div>
    </aside>
  );
}

function WildConfirm() {
  const ref = useRef<HTMLDivElement>(null);
  const open = useUi((s) => (s as unknown as { confirm?: boolean }).confirm);
  useEffect(() => { confirmOpen = (o) => useUi.setState({ confirm: o } as never); }, []);
  if (!open) return null;
  const close = () => { pending = null; confirmOpen(false); };
  return (
    <div className="dialog-scrim" ref={ref} onClick={(e) => { if (e.target === ref.current) close(); }}>
      <div className="dialog" role="alertdialog" aria-label={copy.wildConfirm}>
        <p>{copy.wildConfirm}</p>
        <div className="row">
          <button className="btn" onClick={close}>{copy.cancel}</button>
          <button className="btn primary" onClick={() => { if (pending) runCommand(pending); pending = null; confirmOpen(false); }}>{copy.useTool}</button>
        </div>
      </div>
    </div>
  );
}

export function App() {
  const host = useRef<HTMLDivElement>(null);
  const ready = useUi((s) => s.ready), mode = useUi((s) => s.mode);
  const selected = useUi((s) => s.selected !== null);

  useEffect(() => (host.current ? boot(host.current) : undefined), []);

  // Layout mode and the visual-viewport height variable (shell rules 2 and 10).
  useEffect(() => {
    const apply = () => {
      const vv = window.visualViewport, w = vv ? vv.width : window.innerWidth, h = vv ? vv.height : window.innerHeight;
      document.documentElement.style.setProperty('--vh', `${h}px`);
      useUi.getState().set({ mode: layoutMode(w, h) });
    };
    apply();
    window.addEventListener('resize', apply);
    window.visualViewport?.addEventListener('resize', apply);
    return () => { window.removeEventListener('resize', apply); window.visualViewport?.removeEventListener('resize', apply); };
  }, []);

  // Keep the selected ant centred in the area the inspector does not cover.
  useEffect(() => {
    if (!view) return;
    if (!selected) view.setFree(0, 0, 0, 0);
    else if (mode === 'compact') view.setFree(0, 0, 0, 200);
    else view.setFree(0, 0, mode === 'wide' ? 392 : mode === 'expanded' ? 352 : 320, 0);
  }, [selected, mode, ready]);

  return (
    <div className="shell" data-mode={mode}>
      <div className="world" ref={host} />
      {!ready && (
        <div className="boot" role="status">
          <span className="mark">ANTHILL</span>
          <span className="spec">{copy.waking}</span>
          <span className="line" />
        </div>
      )}
      {ready && (
        <div className="chrome">
          <TopBand />
          <Bulletin />
          <TimeControl />
          <ToolCluster />
          <ToolsTray />
          <Inspector />
          <WildConfirm />
        </div>
      )}
    </div>
  );
}

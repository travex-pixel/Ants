import { useEffect, useRef } from 'react';
import type { Summary } from '@anthill/engine';
import type { FromWorker, KeeperCommand, ToWorker } from '@anthill/protocol';
import { WorldView } from '../render/world.ts';
import { layoutMode, useUi, type Tool } from '../state/store.ts';
import { antRole, antSentence, clockText, copy, dayFraction } from '../text/sentences.ts';

const SPEEDS = [1, 2, 4, 8];
const INTRO_KEY = 'anthill.intro.seen';
let worker: Worker | null = null;
let view: WorldView | null = null;
let pending: KeeperCommand | null = null;
let introTimer = 0;
let scaleEl: HTMLDivElement | null = null, scaleText: HTMLSpanElement | null = null, labelEl: HTMLDivElement | null = null, lastZoom = 0;
const send = (m: ToWorker, transfer: Transferable[] = []) => worker?.postMessage(m, transfer);
const ui = () => useUi.getState();

function setSpeed(speed: number): void { ui().set({ speed, paused: false }); send({ type: 'setSpeed', speed }); send({ type: 'setPaused', paused: false }); }
function togglePause(): void { const paused = !ui().paused; ui().set({ paused }); send({ type: 'setPaused', paused }); }
function setLens(lens: 0 | 1): void { ui().set({ lens }); view?.setLens(lens); if (lens === 1 && ui().intro === 3) setIntro(4); }
function setTool(tool: Tool): void { ui().set({ tool, toolsOpen: false }); }
function deselect(): void { if (view) { view.selected = -1; view.follow = false; } ui().set({ selected: null, following: false }); }
function toggleFollow(): void { if (!view) return; view.follow = !view.follow; ui().set({ following: view.follow }); }
function runCommand(command: KeeperCommand): void { send({ type: 'command', command }); ui().set({ tended: true }); }

// ---- The first minute. Each line is released by a real event in the colony, never by a script. ----
function introSeen(): boolean { try { return localStorage.getItem(INTRO_KEY) === '1'; } catch { return false; } }
function endIntro(): void { clearTimeout(introTimer); try { localStorage.setItem(INTRO_KEY, '1'); } catch { /* private mode */ } ui().set({ intro: -1 }); }
function setIntro(step: number): void {
  clearTimeout(introTimer);
  ui().set({ intro: step });
  if (step === 4) introTimer = window.setTimeout(() => setIntro(ui().selected ? 6 : 5), 9000);
  if (step === 6) introTimer = window.setTimeout(endIntro, 8000);
}
function begin(): void { setIntro(1); ui().set({ paused: false }); send({ type: 'setPaused', paused: false }); view?.cinematic(view.restZoom(), 10000); }
function skipIntro(): void {
  const atTitle = ui().intro === 0;
  endIntro();
  if (atTitle) { ui().set({ paused: false }); send({ type: 'setPaused', paused: false }); view?.cinematic(view.restZoom(), 1400); }
}
function watchCarrier(): void {
  if (!view) return;
  const slot = view.carrier();
  if (slot < 0) return;
  view.selected = slot; view.follow = true;
  ui().set({ following: true });
  send({ type: 'query', slot });
}
function onSummary(summary: Summary): void {
  const step = ui().intro;
  if (step === 1 && summary.carrying > 0) setIntro(2);
  else if ((step === 1 || step === 2) && summary.firstFoodTick >= 0) setIntro(3);
}

function place(x: number, y: number): boolean {
  const s = ui();
  if (s.tool === 'none') return false;
  const command: KeeperCommand = s.tool === 'wipe' ? { type: 'wipe', x, y, radius: 6 } : { type: 'place', kind: s.tool, x, y };
  if (!s.tended) { pending = command; s.set({ confirm: true, toolsOpen: false }); return true; }
  runCommand(command);
  return true;
}

/** Runs every frame, outside React: the scale bar and the entrance label follow the camera. */
function onFrame(zoom: number, ex: number, ey: number): void {
  if (labelEl) { labelEl.style.transform = `translate(${Math.round(ex)}px, ${Math.round(ey + 10 + zoom * 3)}px) translateX(-50%)`; labelEl.style.opacity = zoom > 13 || zoom < 1.2 ? '0' : '1'; }
  if (!scaleEl || !scaleText || Math.abs(zoom - lastZoom) < lastZoom * 0.01) return;
  lastZoom = zoom;
  const pxPerCm = zoom * 2.5; // one cell is 4 mm
  const unit = [0.5, 1, 2, 5, 10, 20, 50, 100].find((u) => u * pxPerCm >= 56) ?? 100;
  scaleEl.style.width = `${Math.round(unit * pxPerCm)}px`;
  scaleText.textContent = unit < 1 ? '5 mm' : unit >= 100 ? '1 m' : `${unit} cm`;
}

function boot(host: HTMLElement): () => void {
  const params = new URLSearchParams(location.search);
  const seed = Number(params.get('seed')) || 20261202, workers = Number(params.get('workers')) || 400;
  const intro = params.get('intro') === '0' || introSeen() ? -1 : 0;
  ui().set({ intro, paused: intro === 0 });
  worker = new Worker(new URL('../worker/host.ts', import.meta.url), { type: 'module' });
  let announced = false;
  worker.onmessage = (ev: MessageEvent<FromWorker>) => {
    const m = ev.data;
    if (m.type === 'ready') {
      const v = new WorldView(host, {
        onSelect: (slot) => { if (slot < 0) deselect(); else { ui().set({ following: false }); send({ type: 'query', slot }); } },
        onPlace: place, onFrame,
      });
      v.init(m.width, m.height, m.capacity, m.entranceX, m.entranceY).then(() => {
        view = v;
        if (intro === 0) v.cam.zoom = 26; // the opening shot: close on the entrance
        (window as unknown as { __anthill: unknown }).__anthill = { view: v, ui: useUi };
        ui().set({ ready: true });
      });
    } else if (m.type === 'snapshot') {
      view?.onSnapshot(m.buffer, m.count);
      send({ type: 'returnSnapshot', buffer: m.buffer }, [m.buffer]);
    } else if (m.type === 'surface') {
      view?.onSurface(m.buffer);
      send({ type: 'returnSurface', buffer: m.buffer }, [m.buffer]);
    } else if (m.type === 'summary') {
      ui().set({ summary: m.summary, tickMs: m.tickMs });
      view?.setDay(dayFraction(m.summary.tick));
      onSummary(m.summary);
      if (!announced && m.summary.firstFoodTick >= 0) {
        announced = true;
        if (ui().intro === -1) { ui().set({ bulletin: copy.firstFood }); setTimeout(() => ui().set({ bulletin: null }), 6000); }
      }
    } else if (m.type === 'ant') {
      if (m.info && view && m.info.slot === view.selected) { ui().set({ selected: m.info }); if (ui().intro === 5) setIntro(6); }
      else if (!m.info) deselect();
    }
  };
  send({ type: 'init', seed, workers });
  if (intro === 0) send({ type: 'setPaused', paused: true });

  const poll = setInterval(() => { if (view && view.selected >= 0) send({ type: 'query', slot: view.selected }); }, 500);
  // The simulation runs only while the page is visible (blueprint: honest time).
  const onVisibility = () => send({ type: 'setPaused', paused: document.hidden ? true : ui().paused });
  document.addEventListener('visibilitychange', onVisibility);
  const onKey = (e: KeyboardEvent) => {
    if (e.metaKey || e.ctrlKey || e.altKey) return;
    const k = e.key.toLowerCase(), s = ui();
    if (s.intro === 0) { if (k === 'enter' || k === ' ') { e.preventDefault(); begin(); } return; }
    if (k === ' ') { e.preventDefault(); togglePause(); }
    else if (k >= '1' && k <= '4') setSpeed(SPEEDS[Number(k) - 1]);
    else if (k === 'l') setLens(s.lens ? 0 : 1);
    else if (k === 'f') { if (s.selected) toggleFollow(); }
    else if (k === 'h') s.set({ chromeHidden: !s.chromeHidden });
    else if (k === 'e') { if (s.summary) view?.goTo(s.summary.entranceX, s.summary.entranceY, 8); }
    else if (k === '0') view?.fit();
    else if (k === '+' || k === '=') view?.zoomBy(1.25);
    else if (k === '-') view?.zoomBy(0.8);
    else if (k === 'arrowleft' || k === 'a') view?.pan(-60, 0);
    else if (k === 'arrowright' || k === 'd') view?.pan(60, 0);
    else if (k === 'arrowup' || k === 'w') view?.pan(0, -60);
    else if (k === 'arrowdown' || k === 's') view?.pan(0, 60);
    else if (k === 'escape') { if (s.confirm) { pending = null; s.set({ confirm: false }); } else if (s.toolsOpen) s.set({ toolsOpen: false }); else if (s.tool !== 'none') setTool('none'); else deselect(); }
  };
  window.addEventListener('keydown', onKey);

  // Observation mode: after six idle seconds the interface steps back.
  let idle = 0;
  const wake = () => {
    if (ui().chromeHidden) ui().set({ chromeHidden: false });
    clearTimeout(idle);
    idle = window.setTimeout(() => { const s = ui(); if (!s.selected && s.tool === 'none' && !s.toolsOpen && !s.confirm && s.intro === -1) s.set({ chromeHidden: true }); }, 6000);
  };
  const wakeEvents = ['pointermove', 'pointerdown', 'wheel', 'keyup'] as const;
  wakeEvents.forEach((n) => window.addEventListener(n, wake, { passive: true }));
  wake();

  return () => {
    clearInterval(poll); clearTimeout(idle); clearTimeout(introTimer);
    document.removeEventListener('visibilitychange', onVisibility); window.removeEventListener('keydown', onKey);
    wakeEvents.forEach((n) => window.removeEventListener(n, wake));
    worker?.terminate(); worker = null; view?.app.destroy(true); view = null;
  };
}

function Readout({ label, value, dot }: { label: string; value: string | number; dot?: string }) {
  return (
    <div className="readout">
      <span className="label">{dot && <i className="dot" style={{ background: dot }} />}{label}</span>
      <span className="value">{value}</span>
    </div>
  );
}

function TopBand() {
  const summary = useUi((s) => s.summary), mode = useUi((s) => s.mode), intro = useUi((s) => s.intro);
  if (!summary || intro === 0) return null;
  const clock = clockText(summary.tick), compact = mode === 'compact';
  const vitals = intro === -1 || intro >= 2 || summary.outside > 0;
  return (
    <>
      <div className="slot top-left plate chip appear">
        <span className="name serif clip">{copy.colonyName}</span>
        <span className="spec">Day {clock.day}</span>
      </div>
      {vitals && (
        <div className="slot top-right plate vitals appear" role="status" aria-label="Colony at a glance">
          <Readout label={copy.workers} value={summary.workers} />
          {!compact && <Readout label={copy.outside} value={summary.outside} />}
          <Readout label={copy.sugar} value={summary.sugar} dot="var(--sugar)" />
          <Readout label={copy.protein} value={summary.protein} dot="var(--protein)" />
        </div>
      )}
    </>
  );
}

/** The day dial: a sun, or a moon, on a shallow arc. Its position is the colony clock. */
function DayDial({ tick }: { tick: number }) {
  const t = dayFraction(tick), day = t >= 0.25 && t < 0.75;
  const k = day ? (t - 0.25) / 0.5 : ((t + 0.25) % 1) / 0.5;
  const x = 5 + 30 * k, y = 19 - 13 * Math.sin(Math.PI * k);
  return (
    <svg width="40" height="24" viewBox="0 0 40 24" aria-hidden="true">
      <path d="M5 19 Q20 -7 35 19" fill="none" stroke="var(--hairline)" strokeWidth="1" />
      <line x1="2" y1="19.5" x2="38" y2="19.5" stroke="var(--hairline)" strokeWidth="1" />
      {day ? <circle cx={x} cy={y} r="3.2" fill="var(--sugar)" /> : <circle cx={x} cy={y} r="2.7" fill="none" stroke="var(--text-2)" strokeWidth="1.3" />}
    </svg>
  );
}

function TimeControl() {
  const speed = useUi((s) => s.speed), paused = useUi((s) => s.paused), summary = useUi((s) => s.summary), mode = useUi((s) => s.mode), intro = useUi((s) => s.intro);
  if (intro === 0) return null;
  const pill = mode === 'compact';
  return (
    <div className="slot bottom-center plate segmented appear" role="group" aria-label="Time">
      <button aria-pressed={paused} aria-label={paused ? copy.play : copy.pause} onClick={togglePause} className="mono">{paused ? '▶' : 'Ⅱ'}</button>
      {pill ? (
        <button className="mono" aria-label="Change speed" aria-pressed={!paused} onClick={() => setSpeed(SPEEDS[(SPEEDS.indexOf(speed) + 1) % SPEEDS.length])}>{speed}×</button>
      ) : (
        SPEEDS.map((v) => <button key={v} className="mono" aria-pressed={!paused && speed === v} onClick={() => setSpeed(v)}>{v}×</button>)
      )}
      {!pill && summary && (<><span className="sep" /><DayDial tick={summary.tick} /><span className="clock spec">{clockText(summary.tick).time}</span></>)}
    </div>
  );
}

function ToolCluster() {
  const lens = useUi((s) => s.lens), toolsOpen = useUi((s) => s.toolsOpen), tool = useUi((s) => s.tool), intro = useUi((s) => s.intro);
  const showLens = intro === -1 || intro >= 3, showTools = intro === -1 || intro >= 6;
  if (!showLens) return null;
  return (
    <div className="slot bottom-right">
      <button className={`btn tool-btn appear ${intro === 3 ? 'beckon' : ''}`} aria-pressed={lens === 1} onClick={() => setLens(lens ? 0 : 1)}>{copy.trails}</button>
      {showTools && <button className="btn tool-btn appear" aria-pressed={toolsOpen || tool !== 'none'} onClick={() => { if (tool !== 'none') { setTool('none'); return; } const s = ui(); if (!toolsOpen && (s.mode === 'compact' || s.narrow)) deselect(); s.set({ toolsOpen: !toolsOpen }); }}>{tool !== 'none' ? copy.done : copy.tools}</button>}
    </div>
  );
}

function ToolsTray() {
  const open = useUi((s) => s.toolsOpen), tended = useUi((s) => s.tended);
  if (!open) return null;
  return (
    <div className="tray plate appear" role="dialog" aria-label={copy.tools}>
      <span className="spec">{tended ? copy.tended : copy.wild}</span>
      <div className="row">
        <button className="btn" onClick={() => setTool('sugar')}>{copy.feedSugar}</button>
        <button className="btn" onClick={() => setTool('insect')}>{copy.feedInsect}</button>
        <button className="btn" onClick={() => setTool('wipe')}>{copy.wipe}</button>
      </div>
    </div>
  );
}

/** One line at a time: a coach line during the first minute, a tool banner, or a bulletin. */
function Notice() {
  const bulletin = useUi((s) => s.bulletin), tool = useUi((s) => s.tool), intro = useUi((s) => s.intro);
  const toolText = tool === 'sugar' ? copy.placingSugar : tool === 'insect' ? copy.placingInsect : tool === 'wipe' ? copy.wiping : null;
  if (toolText || (intro < 1 && bulletin)) {
    return (
      <div className="slot notice plate appear" role="status">
        <i className="dot" style={{ background: 'var(--accent)' }} />
        <span className="clip">{toolText ?? bulletin}</span>
      </div>
    );
  }
  if (intro < 1) return null;
  return (
    <div className="slot notice coach plate appear" role="status" key={intro}>
      <p className="sentence">{copy.coach[intro]}</p>
      <div className="row">
        {intro === 2 && <button className="btn primary" onClick={watchCarrier}>{copy.watchHer}</button>}
        {intro < 6 && <button className="btn quiet" onClick={skipIntro}>{copy.skipIntro}</button>}
      </div>
    </div>
  );
}

function Title() {
  const intro = useUi((s) => s.intro);
  if (intro !== 0) return null;
  return (
    <div className="title">
      <h1 className="mark">ANTHILL</h1>
      <p className="sentence">{copy.titleLine}</p>
      <button className="btn primary" autoFocus onClick={begin}>{copy.begin}</button>
      <button className="btn quiet" onClick={skipIntro}>{copy.skipIntro}</button>
    </div>
  );
}

function Inspector() {
  const a = useUi((s) => s.selected), following = useUi((s) => s.following);
  if (!a) return null;
  return (
    <aside className="inspector plate appear" aria-label="Selected ant">
      <div className="head">
        <i className="dot" style={{ background: '#8fb36b' }} />
        <span className="spec strong">No. {a.id}</span>
        <span style={{ flex: 1 }} />
        <button className="btn quiet" onClick={deselect} aria-label={copy.close}>✕</button>
      </div>
      <p className="sentence">{antSentence(a)}</p>
      <div className="row">
        <span className="role clip">{antRole(a)}</span>
        <button className={`btn ${following ? '' : 'primary'}`} aria-pressed={following} onClick={toggleFollow}>{following ? copy.following : copy.follow}</button>
      </div>
    </aside>
  );
}

function WildConfirm() {
  const open = useUi((s) => s.confirm), ref = useRef<HTMLDivElement>(null);
  if (!open) return null;
  const close = () => { pending = null; ui().set({ confirm: false }); };
  return (
    <div className="dialog-scrim" ref={ref} onClick={(e) => { if (e.target === ref.current) close(); }}>
      <div className="dialog" role="alertdialog" aria-label={copy.wildConfirm}>
        <p>{copy.wildConfirm}</p>
        <div className="row">
          <button className="btn" onClick={close}>{copy.cancel}</button>
          <button className="btn primary" onClick={() => { if (pending) runCommand(pending); pending = null; ui().set({ confirm: false }); }}>{copy.useTool}</button>
        </div>
      </div>
    </div>
  );
}

export function App() {
  const host = useRef<HTMLDivElement>(null);
  const ready = useUi((s) => s.ready), mode = useUi((s) => s.mode), narrow = useUi((s) => s.narrow);
  const selected = useUi((s) => s.selected !== null), hidden = useUi((s) => s.chromeHidden), intro = useUi((s) => s.intro);

  useEffect(() => (host.current ? boot(host.current) : undefined), []);

  // Layout mode and the visual-viewport height variable (shell rules 2 and 10).
  useEffect(() => {
    const apply = () => {
      const vv = window.visualViewport, w = vv ? vv.width : window.innerWidth, h = vv ? vv.height : window.innerHeight;
      document.documentElement.style.setProperty('--vh', `${h}px`);
      ui().set({ mode: layoutMode(w, h), narrow: w < 720 });
    };
    apply();
    window.addEventListener('resize', apply);
    window.visualViewport?.addEventListener('resize', apply);
    return () => { window.removeEventListener('resize', apply); window.visualViewport?.removeEventListener('resize', apply); };
  }, []);

  // Keep the selected ant centred in the area the inspector does not cover.
  useEffect(() => {
    if (!view) return;
    const sheet = mode === 'compact' || (mode === 'medium' && narrow);
    if (!selected) view.setFree(0, 0, 0, 0);
    else if (sheet) view.setFree(0, 0, 0, 200);
    else view.setFree(0, 0, mode === 'wide' ? 392 : mode === 'expanded' ? 352 : 320, 0);
  }, [selected, mode, narrow, ready]);

  return (
    <div className="shell" data-mode={mode} data-narrow={narrow ? '1' : '0'}>
      <div className="world" ref={host} />
      <div className="vignette" />
      {!ready && (
        <div className="boot" role="status">
          <span className="mark">ANTHILL</span>
          <span className="spec">{copy.waking}</span>
          <span className="line" />
        </div>
      )}
      {ready && (
        <>
          <div className={`chrome ${hidden ? 'faded' : ''}`}>
            {intro !== 0 && <div className="world-label serif" ref={(el) => { labelEl = el; }}>{copy.entrance}</div>}
            <TopBand />
            <Notice />
            {intro !== 0 && (
              <div className="slot bottom-left scale" aria-hidden="true">
                <div className="bar" ref={(el) => { scaleEl = el; lastZoom = 0; }} />
                <span className="spec" ref={(el) => { scaleText = el; }} />
              </div>
            )}
            <TimeControl />
            <ToolCluster />
            <ToolsTray />
            <Inspector />
          </div>
          <Title />
          <WildConfirm />
        </>
      )}
    </div>
  );
}

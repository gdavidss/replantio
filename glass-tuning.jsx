import React, {useEffect, useRef, useState, useSyncExternalStore} from 'react';
import {Glass, Button, SearchField, Slider} from 'glisse';

const KEY = 'replantio:glass-tuning:v1';
const optical = {bend: .65, depth: .12, dispersion: .5, zoom: 1, shine: .65};
const defaults = {
  controls: {...optical, shine: .36, blur: .5, opacity: .62},
  panel: {...optical, shine: .25, blur: .5, opacity: .74},
  popups: {bend: -.3, depth: .26, dispersion: 1.45, zoom: 1, shine: .34, blur: 4.5, opacity: .3},
};
const fields = [
  ['bend', 'Bend / distortion', -2, 2, .05, '--lg-glass-bend'],
  ['depth', 'Edge depth', 0, 1, .01, '--lg-glass-depth'],
  ['dispersion', 'Color dispersion', 0, 3, .05, '--lg-glass-dispersion'],
  ['zoom', 'Magnification', .8, 1.5, .01, '--lg-glass-zoom'],
  ['blur', 'Blur', 0, 24, .5, '--lg-blur'],
  ['opacity', 'Tint opacity', 0, 1, .01, '--glass-tune-opacity'],
  ['shine', 'Edge highlight', 0, 1, .01, '--lg-rim-shine'],
];
let settings = structuredClone(defaults);
try {
  const saved = JSON.parse(localStorage.getItem(KEY));
  for (const group of Object.keys(defaults)) for (const [key, , min, max] of fields) {
    const value = saved?.[group]?.[key];
    if (typeof value === 'number' && Number.isFinite(value)) settings[group][key] = Math.max(min, Math.min(max, value));
  }
} catch {}
// Adopt the requested highlight values once, preserving every other saved knob.
try {
  if (!localStorage.getItem(`${KEY}:highlight-v2`)) {
    settings.controls.shine = .36; settings.panel.shine = .25;
    localStorage.setItem(KEY, JSON.stringify(settings));
    localStorage.setItem(`${KEY}:highlight-v2`, '1');
  }
} catch {}
try {
  if (!localStorage.getItem(`${KEY}:popups-v3`)) {
    settings.popups = {...defaults.popups};
    localStorage.setItem(KEY, JSON.stringify(settings));
    localStorage.setItem(`${KEY}:popups-v3`, '1');
  }
} catch {}
const listeners = new Set();
const subscribe = listener => { listeners.add(listener); return () => listeners.delete(listener); };
const snapshot = () => settings;
function update(group, values) {
  settings = {...settings, [group]: {...settings[group], ...values}};
  try { localStorage.setItem(KEY, JSON.stringify(settings)); } catch {}
  listeners.forEach(listener => listener());
}
function useSurfaceStyle(group) {
  const values = useSyncExternalStore(subscribe, snapshot)[group];
  return Object.fromEntries(fields.map(([key, , , , , variable]) => [variable, key === 'blur' ? `${values[key]}px` : values[key]]));
}
export function TunableGlass({tuningGroup = 'popups', style, ...props}) {
  return <Glass {...props} style={{...style, ...useSurfaceStyle(tuningGroup)}}/>;
}
export function TunableButton({style, ...props}) {
  return <Button {...props} style={{...style, ...useSurfaceStyle('controls')}}/>;
}
export function TunableSearchField({style, ...props}) {
  return <SearchField {...props} style={{...style, ...useSurfaceStyle('controls')}}/>;
}
export function GlassTuning() {
  const all = useSyncExternalStore(subscribe, snapshot);
  const [open, setOpen] = useState(false);
  const [group, setGroup] = useState('controls');
  const [status, setStatus] = useState('');
  const panel = useRef(null), previousFocus = useRef(null);
  useEffect(() => {
    const keydown = event => {
      if (event.repeat) return;
      if (event.key === 'Escape' && open) {
        event.preventDefault(); event.stopImmediatePropagation(); setOpen(false); return;
      }
      if (!event.shiftKey || event.ctrlKey || event.metaKey || event.altKey || event.key.toLowerCase() !== 'd') return;
      if (event.target.closest?.('input:not([type=range]), textarea, select, [contenteditable]:not([contenteditable="false"])')) return;
      event.preventDefault(); event.stopImmediatePropagation();
      setOpen(value => !value);
    };
    document.addEventListener('keydown', keydown, true);
    return () => document.removeEventListener('keydown', keydown, true);
  }, [open]);
  useEffect(() => {
    if (!open) return;
    previousFocus.current = document.activeElement;
    panel.current?.focus();
    return () => { if (previousFocus.current?.isConnected) previousFocus.current.focus(); };
  }, [open]);
  if (!open) return null;
  return <section id="glass-debug" ref={panel} tabIndex={-1} data-theme="dark" role="region" aria-label="Glass tuning">
    <div className="debug-heading"><h2>Glass tuning</h2><button onClick={() => setOpen(false)} aria-label="Close glass tuning">×</button></div>
    <label className="debug-target">Surface
      <select value={group} onChange={event => {setGroup(event.target.value); setStatus('');}}>
        <option value="controls">Controls & drawing hint</option><option value="panel">Analysis panel</option><option value="popups">Other popups</option>
      </select>
    </label>
    {fields.map(([key, label, min, max, step]) => <div className="debug-field" key={key}>
      <div className="debug-field-top"><label htmlFor={`glass-debug-${key}`}>{label}</label><output>{key === 'opacity' ? `${Math.round(all[group][key] * 100)}%` : `${all[group][key].toFixed(key === 'blur' ? 1 : 2)}${key === 'blur' ? ' px' : key === 'zoom' ? '×' : ''}`}</output><button className="debug-reset-one" aria-label={`Reset ${label} to default`} title="Reset to default" disabled={all[group][key] === defaults[group][key]} onClick={() => update(group, {[key]: defaults[group][key]})}>↺</button></div>
      <Slider id={`glass-debug-${key}`} min={min} max={max} step={step} value={all[group][key]} onValueChange={value => update(group, {[key]: value})}/>
    </div>)}
    {group === 'controls' && <p className="debug-note">Depth and magnification affect the drawing hint. Glisse fixes these two settings on buttons.</p>}
    <div className="debug-actions"><button onClick={() => {update(group, defaults[group]); setStatus('Reset to original settings.');}}>Reset surface</button>
      <button onClick={async () => {try {await navigator.clipboard.writeText(JSON.stringify(settings, null, 2)); setStatus('Settings copied.');} catch {setStatus('Could not copy settings.');}}}>Copy settings</button></div>
    <span className="debug-status" role="status">{status}</span>
  </section>;
}

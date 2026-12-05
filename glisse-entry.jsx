import React, {useEffect, useState} from 'react';
import {createRoot} from 'react-dom/client';
import {flushSync} from 'react-dom';
import {GrowSpotlight} from './grow-spotlight.jsx';
import {currentLanguage, translate} from './i18n.js';
import {TunableButton as Button, TunableGlass as Glass, TunableSearchField as SearchField, GlassTuning} from './glass-tuning.jsx';

const t = key => translate(key, currentLanguage());

// Mount presentation islands first; the existing app retains map, model and events.
const bar = document.querySelector('.bar');
bar.dataset.theme = 'dark';
const brand = bar.querySelector('.brand').outerHTML;
const actions = ['draw', 'radar'].map(name => {
  const node = document.getElementById(`${name}-btn`);
  return {name, title: node.title, icon: node.querySelector('svg').outerHTML};
});
function PlaceSearch() {
  const [value, setValue] = useState('');
  useEffect(() => {
    const sync = event => setValue(event.detail);
    document.addEventListener('replantio:place-selected', sync);
    return () => document.removeEventListener('replantio:place-selected', sync);
  }, []);
  return <SearchField id="geo-input" size="lg" placeholder="Search a city or place"
    aria-label="Search a city or place" autoComplete="off" spellCheck={false}
    clearable={false} value={value} onValueChange={setValue}/>;
}
const panel = document.getElementById('panel');
const panelMount = document.createElement('div');
panel.replaceWith(panelMount);
flushSync(() => {
  createRoot(bar).render(<>
    <div className="brand-island" dangerouslySetInnerHTML={{__html: brand}}/>
    <div className="search"><PlaceSearch/><ul id="geo-results" hidden/></div>
    {actions.map(({name, title, icon}) => <Button key={name} id={`${name}-btn`} size="lg" title={title} aria-label={title}
      icon={<span className="action-icon" dangerouslySetInnerHTML={{__html:icon}}/>}>
      <span id={`${name}-label`}>{name === 'draw' ? 'Draw area' : ''}</span>
    </Button>)}
    <Button id="grow-btn" size="lg" title={t("Can I grow…?")} aria-label={t("Can I grow…?")} onClick={() => document.dispatchEvent(new Event('replantio:grow-search'))}
      icon={<svg viewBox="0 0 24 24" width="17" height="17" fill="none" stroke="currentColor" strokeWidth="1.7"><path d="M12 21V10M12 15C4 15 3 10 3 6c6 0 9 3 9 9ZM12 11c0-6 4-9 9-9 0 6-3 9-9 9Z"/></svg>}><span id="grow-label">{t("Can I grow…?")}</span></Button>
    <input id="import-input" type="file" accept=".geojson,.json,.kml,.zip" hidden/>
    <Button id="lang-btn" size="lg" title="Idioma / Language" aria-label="Idioma / Language"/>
    <div id="langmenu" hidden/>
  </>);
  createRoot(panelMount).render(<Glass tuningGroup="panel" id="panel" variant="clear" hidden role="complementary" aria-label="Area analysis">
    <div className="sheet-grab" aria-hidden="true"><i/></div>
    <div id="panel-content"/>
  </Glass>);
});
// Keep vanilla-owned nodes and event handlers intact; React owns their glass only.
const surfaceIds = ['about', 'proj', 'hint', 'geo-results', 'langmenu', 'intro', 'sim', 'toast', 'radarnav', 'turkey-welcome'];
const surfaces = new Map();
function mountSurface(node) {
  if (surfaces.has(node)) return;
  node.classList.add('glisse-host');
  const mount = document.createElement('div');
  mount.className = 'glisse-surface-mount';
  mount.setAttribute('aria-hidden', 'true');
  const root = createRoot(mount);
  const attach = () => { if (!node.contains(mount)) node.prepend(mount); };
  attach();
  root.render(<Glass tuningGroup={node.id === 'hint' || node.matches('.locate-btn, .leaflet-control-zoom a') ? 'controls' : 'popups'} variant="clear" className="glisse-surface"/>);
  const observer = new MutationObserver(attach);
  observer.observe(node, {childList: true});
  surfaces.set(node, {root, observer});
}
function syncSurfaces() {
  for (const [node, {root, observer}] of surfaces) {
    if (!node.isConnected) { observer.disconnect(); root.unmount(); surfaces.delete(node); }
  }
  surfaceIds.forEach(id => { const node = document.getElementById(id); if (node) mountSurface(node); });
  document.querySelectorAll('.locate-btn, .leaflet-control-zoom a').forEach(mountSurface);
}
syncSurfaces();
new MutationObserver(syncSurfaces).observe(document.body, {childList: true});
const readingPanel = document.getElementById('panel');
readingPanel.addEventListener('scroll', () => readingPanel.toggleAttribute('data-scrolled', readingPanel.scrollTop > 2), {passive: true});
await import('./app.js');
syncSurfaces();
await import('./clean.js');
await import('./turkey-welcome.js');

const debugMount = document.createElement('div');
document.body.appendChild(debugMount);
createRoot(debugMount).render(<GlassTuning/>);

const spotlightMount = document.createElement('div');
document.body.appendChild(spotlightMount);
createRoot(spotlightMount).render(<GrowSpotlight/>);

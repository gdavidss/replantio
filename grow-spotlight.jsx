import React, {useEffect, useRef, useState} from 'react';
import {TunableGlass} from './glass-tuning.jsx';
import {rankPlantResults} from './plant-search.js';
import {growthMarkup} from './species-presentation.js';
import {normalizeSearch} from './scoring.js';
import {currentLanguage, translate, MONTHS_ALL} from './i18n.js';
const lang = currentLanguage();
const t = key => translate(key, lang);
const months = MONTHS_ALL[lang];
const photoRequests = new Map();
function PlantPhoto({row}) {
  const [photo,setPhoto] = useState(null);
  useEffect(()=>{
    let active = true;
    if (!photoRequests.has(row.sci)) photoRequests.set(row.sci, window.canopy.plantPhoto(row.sp).catch(()=>null));
    photoRequests.get(row.sci).then(value=>{if(active)setPhoto(value);});
    return ()=>{active=false;};
  },[row.sci]);
  return <span className="grow-photo" title={photo?.attr || undefined}>
    {photo?.sq ? <img src={photo.sq} alt={row.name} width="52" height="52" loading="lazy" onError={()=>setPhoto(null)}/> :
      <svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.3"><path d="M5 19c1-7 5-11 14-14 0 9-4 14-10 14-3 0-4-2-3-5M5 21l9-10"/></svg>}
  </span>;
}
export function GrowSpotlight() {
  const [open,setOpen] = useState(false), [query,setQuery] = useState('');
  const [catalogue,setCatalogue] = useState([]), [result,setResult] = useState(null);
  const [status,setStatus] = useState('loading'), [selected,setSelected] = useState(null);
  const input = useRef(null), controller = useRef(null), bounds = useRef(null), opener = useRef(null), card = useRef(null);
  const close = () => {controller.current?.abort(); setOpen(false); opener.current?.focus();};
  async function load() {
    controller.current?.abort();
    const ctl = controller.current = new AbortController();
    setResult(null); setSelected(null); setStatus('loading');
    const api = window.canopy;
    bounds.current = api.map.getBounds();
    if (api.map.getZoom() < 10) {setStatus('zoom'); return;}
    const timer = setTimeout(()=>{if (controller.current === ctl) {setStatus('error'); ctl.abort();}},35000);
    try {
      const data = await api.inspectViewport(bounds.current,ctl.signal);
      if (!ctl.signal.aborted && controller.current === ctl) {setResult(data); setStatus('ready');}
    } catch {if (!ctl.signal.aborted && controller.current === ctl) setStatus('error');}
    finally {clearTimeout(timer);}
  }
  useEffect(()=>{
    const show = () => {
      opener.current = document.activeElement;
      setQuery(''); setOpen(true); load();
      window.canopy.viewportCatalogue().then(setCatalogue).catch(()=>setStatus('error'));
    };
    document.addEventListener('replantio:grow-search',show);
    return ()=>{document.removeEventListener('replantio:grow-search',show);controller.current?.abort();};
  },[]);
  useEffect(()=>{
    if(!open) return;
    input.current?.focus();
    const escape = event => {
      if(event.key !== 'Escape' || document.getElementById('glass-debug')) return;
      event.preventDefault(); event.stopImmediatePropagation(); close();
    };
    document.addEventListener('keydown',escape,true);
    return ()=>document.removeEventListener('keydown',escape,true);
  },[open]);
  if (!open) return null;
  const needle = normalizeSearch(query.trim());
  const rows = status === 'ready' ? (needle ? rankPlantResults(result.rows,catalogue,query) : []).slice(0,12) : [];
  const keydown = event => {
    if(event.key === 'Escape') {event.preventDefault();event.stopPropagation();close();}
    if(event.key === 'Tab') {
      const focusable = [...card.current.querySelectorAll('button:not(:disabled),input,select,a[href]')];
      if(event.shiftKey && document.activeElement === focusable[0]) {event.preventDefault();focusable.at(-1)?.focus();}
      else if(!event.shiftKey && document.activeElement === focusable.at(-1)) {event.preventDefault();focusable[0]?.focus();}
    }
    if(event.target === input.current && ['ArrowDown','Enter'].includes(event.key) && rows.length) {
      event.preventDefault(); card.current.querySelector('.grow-result')?.focus();
    }
  };
  return <div className="grow-overlay" onMouseDown={event=>{if(event.target===event.currentTarget)close();}}>
    <div ref={card} onKeyDown={keydown}>
      <TunableGlass tuningGroup="panel" variant="clear" id="grow-spotlight" role="dialog" aria-modal="true" aria-label={t("Can I grow here?")}>
        <div className="grow-search-row"><svg viewBox="0 0 24 24" width="23" height="23" fill="none" stroke="currentColor" strokeWidth="1.6"><circle cx="10.5" cy="10.5" r="6.5"/><path d="m16 16 5 5"/></svg>
          <input ref={input} id="grow-search" type="text" inputMode="search" placeholder={t("Can I grow…?")} aria-label={t("Search plants in this map view")} autoComplete="off" value={query} onChange={event=>{setQuery(event.target.value);setSelected(null);}}/>
          <button className="grow-close" onClick={close} aria-label={t("Close plant search")}>×</button>
        </div>
        {needle && <div className="grow-results" aria-live="polite" aria-busy={status==='loading'}>
          {status==='loading' && <div className="grow-gathering" role="status"><span className="pxg" aria-hidden="true">{Array.from({length:9},(_,i)=><i key={i}/>)}</span><span>{t('Gathering data…')}</span></div>}
          {status==='zoom' && <div className="grow-message">{t('Zoom in to a city or neighborhood to check plants here.')}<button onClick={()=>{window.canopy.map.setZoom(13);load();}}>{t('Zoom in here')}</button></div>}
          {status==='error' && <div className="grow-message">{t('Couldn’t load growing conditions for this view.')}<button onClick={load}>{t('Retry')}</button></div>}
          {status==='ready' && result.water && <p className="grow-message">{t('The center of this view may be water. Move the map onto land and search again.')}</p>}
          {status==='ready' && !result.water && rows.length===0 && <p className="grow-message">{t('No matching plants in our database. Try a common or scientific name.')}</p>}
          {status==='ready' && !result.water && rows.map(row=><React.Fragment key={row.id}>
            <button className="grow-result" aria-expanded={selected===row.id} onClick={()=>setSelected(selected===row.id ? null : row.id)}>
              <PlantPhoto row={row}/><span className="grow-name">{row.name}<span>{row.sci}</span></span>
              <span className={`grow-grade ${row.invasive || row.score <= .4 ? 'limited' : ''}`}>{row.grade}</span>
            </button>
            {selected===row.id && <div className="grow-detail">
              {row.invasive && <p>{t('recorded as invasive here; not recommended')}</p>}
              {!row.invasive && <button className="grow-soil-prompt" onClick={()=>{close();const draw=document.getElementById('draw-btn');if(!draw.classList.contains('armed'))draw.click();}}>
                <svg aria-hidden="true" viewBox="0 0 24 24" width="17" height="17" fill="none" stroke="currentColor" strokeWidth="1.5"><rect x="4" y="4" width="16" height="16" rx="2" strokeDasharray="4 3"/></svg>
                {t("Select area to see soil profile")} <span aria-hidden="true"><svg viewBox="0 0 24 24" width="17" height="17" fill="none" stroke="currentColor" strokeWidth="1.5"><path d="M7 17 17 7M7 7h10v10"/></svg></span>
              </button>}
              {!row.invasive && <>
                <dl className="grow-facts"><div><dt>{t('Planting material')}</dt><dd>{t(row.planting?.labelKey === 'Nursery seedlings (standard)' ? 'Nursery seedlings' : row.planting?.labelKey)}</dd></div>
                {row.planting?.sowingWindow?.start != null && <div><dt>{t('Planting season')}</dt><dd>{row.planting.sowingWindow.length === 12 ? t('Year-round') : `${months[row.planting.sowingWindow.start]}–${months[(row.planting.sowingWindow.start+row.planting.sowingWindow.length-1)%12]}`}</dd></div>}</dl>
                {row.sp.tree && <div dangerouslySetInnerHTML={{__html:growthMarkup(row.sp, lang)}}/>}
              </>}
            </div>}
          </React.Fragment>)}
        </div>}
      </TunableGlass>
    </div>
  </div>;
}

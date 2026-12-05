import {DICTS} from './i18n.js';
import { CLASSES, projection, crownDisplayM } from './growth.js';
const translations = {
  pt: {
    'Estimated growth': 'Crescimento estimado', 'Height (m)': 'Altura (m)',
    'Years after planting': 'Anos após o plantio', 'Canopy width at 20 years': 'Largura da copa aos 20 anos',
    'Illustrative estimate for this growth group. Actual growth depends on the site and care.': 'Estimativa para este grupo de crescimento. O crescimento real depende do local e dos cuidados.',
    'Climate and soil fit': 'Compatibilidade com clima e solo', 'How to plant': 'Como plantar',
    'Carbon and model details': 'Carbono e detalhes do modelo', 'More places to look': 'Mais lugares para procurar',
    'View listing': 'Ver anúncio', 'Search nurseries': 'Buscar em viveiros', 'Search': 'Buscar',
    'Check current price and availability with the supplier.': 'Confira o preço atual e a disponibilidade com o fornecedor.',
    'Reference price': 'Preço de referência', 'Local seed networks': 'Redes locais de sementes',
    'Prices recorded': 'Preços registrados em', 'Planting material': 'Material de plantio',
  },
  tr: {
    'Estimated growth': 'Tahmini büyüme', 'Height (m)': 'Boy (m)',
    'Years after planting': 'Dikimden sonraki yıllar', 'Canopy width at 20 years': '20 yaşında taç genişliği',
    'Illustrative estimate for this growth group. Actual growth depends on the site and care.': 'Bu büyüme grubu için örnek tahmin. Gerçek büyüme, yere ve bakıma bağlıdır.',
    'Climate and soil fit': 'İklim ve toprak uyumu', 'How to plant': 'Nasıl dikilir',
    'Carbon and model details': 'Karbon ve model ayrıntıları', 'More places to look': 'Diğer kaynaklar',
    'View listing': 'İlanı gör', 'Search nurseries': 'Fidanlıklarda ara', 'Search': 'Ara',
    'Check current price and availability with the supplier.': 'Güncel fiyatı ve stok durumunu satıcıdan doğrulayın.',
    'Reference price': 'Referans fiyat', 'Local seed networks': 'Yerel tohum ağları',
    'Prices recorded': 'Fiyat kayıt tarihi', 'Planting material': 'Dikim materyali',
  },
};
export const detailLabel = (key, lang) => DICTS[lang]?.[key] ?? translations[lang]?.[key] ?? key;
export function growthMarkup(sp, lang = 'en') {
  const t = key => detailLabel(key, lang);
  const cls = CLASSES[sp.gclass];
  if (!sp.tree || !cls) return '';
  const points = projection(sp, 20);
  const nf = new Intl.NumberFormat(lang, {maximumFractionDigits:0});
  const W=360, H=188, L=32, R=24, T=36, B=46;
  const ymax = Math.max(10, Math.ceil(points[20].h/10)*10);
  const x = year => L+year/20*(W-L-R);
  const y = height => T+(1-height/ymax)*(H-T-B);
  const path = points.map((p,i)=>`${i?'L':'M'}${x(p.t).toFixed(1)},${y(p.h).toFixed(1)}`).join(' ');
  const grid = [0,ymax/2,ymax].map(h=>`<line x1="${L}" x2="${W-R}" y1="${y(h)}" y2="${y(h)}" class="growth-grid"/><text x="${L-8}" y="${y(h)+4}" text-anchor="end">${nf.format(h)}</text>`).join('');
  const ticks = [0,5,10,15,20].map(year=>`<text x="${x(year)}" y="${H-27}" text-anchor="middle">${year}</text>`).join('');
  const marks = [5,10,20].map(year=>`<circle cx="${x(year)}" cy="${y(points[year].h)}" r="3.5" class="growth-point"/><text class="growth-height" x="${x(year)}" y="${y(points[year].h)-12}" text-anchor="${year===20?'end':'middle'}">~${nf.format(points[year].h)} m</text>`).join('');
  const desc = [5,10,20].map(year=>`${year}: ${nf.format(points[year].h)} m`).join('; ');
  return `<section class="growth-fig growth-clear">
    <h3>${t('Estimated growth')}</h3>
    <svg viewBox="0 0 ${W} ${H}" role="img" aria-label="${t('Height (m)')} — ${t('Years after planting')}: ${desc}">
      <text x="${L}" y="15">${t('Height (m)')}</text>
      ${grid}<path d="${path} L${x(20)},${y(0)} L${x(0)},${y(0)} Z" class="growth-area"/>
      <path d="${path}" class="growth-line"/>${marks}${ticks}
      <text x="${(L+W-R)/2}" y="${H-5}" text-anchor="middle">${t('Years after planting')}</text>
    </svg>
    <div class="growth-canopy"><span>${t('Canopy width at 20 years')}</span><strong>~${nf.format(crownDisplayM(cls,20))} m</strong></div>
    <p class="growth-note">${t('Illustrative estimate for this growth group. Actual growth depends on the site and care.')}</p>
  </section>`;
}

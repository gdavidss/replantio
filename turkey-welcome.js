import { getVisitorLocation } from './visitor-location.js';
import { setupProjectShare, PROJECT_URL } from './project-share.js';

const SEEN_KEY = 'replantio:turkey-welcome:v1:seen';

function canShow() {
  try {
    // When persistent storage is unavailable, suppress the card rather than
    // repeatedly welcoming the same visitor on every page load.
    const probe = `${SEEN_KEY}:probe`;
    localStorage.setItem(probe, '1');
    localStorage.removeItem(probe);
    return !localStorage.getItem(SEEN_KEY);
  } catch { return false; }
}

function showWelcome() {
  if (!canShow()) return;
  try { localStorage.setItem(SEEN_KEY, '1'); } catch { return; }
  const card = document.createElement('section');
  card.id = 'turkey-welcome';
  card.lang = 'tr';
  card.setAttribute('aria-labelledby', 'turkey-welcome-title');
  card.innerHTML = `
    <button class="welcome-close" type="button" aria-label="Mesajı kapat">×</button>
    <h2 id="turkey-welcome-title">Türkiye’deki kardeşlerim, hoş geldiniz!</h2>
    <p>Replantio’yu ziyaret ettiğiniz için teşekkür ederim. Ziyaretçilerimizin çoğu Türkiye’den geliyor.</p>
    <p>Ben Brezilyalıyım ve Türkiye’den gelen bu ilgiyi görmek beni çok mutlu ediyor. Brezilya’dan hepinize kucak dolusu sevgiler!</p>
    <div class="welcome-actions">
      <a href="https://x.com/humannamedgui" target="_blank" rel="noopener noreferrer">X’te beni takip edin <span>@humannamedgui</span></a>
      <button class="welcome-share" type="button">Projeyi paylaş ↗</button>
    </div>
    <p class="welcome-share-status" role="status" aria-live="polite" hidden></p>
    <input class="welcome-share-url" type="text" value="${PROJECT_URL}" aria-label="Paylaşılacak proje bağlantısı" readonly hidden>
    <details class="welcome-collaborate">
      <summary>Nasıl katkıda bulunabilirim?</summary>
      <p>Yerel bitki bilgilerinizi paylaşabilir, Türkçe çeviriyi iyileştirebilir veya kod geliştirmeye katılabilirsiniz.</p>
      <a href="https://github.com/gdavidss/replantio/issues/new" target="_blank" rel="noopener noreferrer">Bitki bilgisi, öneri veya hata bildir ↗</a>
      <a href="https://github.com/gdavidss/replantio" target="_blank" rel="noopener noreferrer">Çeviriye veya koda katkıda bulun ↗</a>
    </details>`;
  const close = () => card.remove();
  card.querySelector('.welcome-close').addEventListener('click', close);
  card.addEventListener('keydown', event => {
    if (event.key === 'Escape') { event.stopPropagation(); close(); }
  });
  setupProjectShare(card, {lang:'tr'});
  document.body.appendChild(card);
}

async function init() {
  if (!canShow()) return;
  const location = await getVisitorLocation();
  if (location?.countryCode !== 'TR') return;
  if (document.hidden) {
    await new Promise(resolve => {
      const visible = () => {
        if (document.hidden) return;
        document.removeEventListener('visibilitychange', visible);
        resolve();
      };
      document.addEventListener('visibilitychange', visible);
    });
  }
  // Prevent two tabs from both showing the welcome when opened together.
  if (navigator.locks) await navigator.locks.request(SEEN_KEY, showWelcome);
  else showWelcome();
}
init().catch(() => {});

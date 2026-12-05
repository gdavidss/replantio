export const PROJECT_URL = 'https://replantio.com/';
const COPY = {
  en: {text:'Choose an area and discover which plants could grow there.', options:'Share the project', copy:'Copy link', copied:'Link copied.', manual:'Copy this link to share it:', url:'Project link'},
  tr: {text:'Bir alan seçin, orada hangi bitkilerin yetişebileceğini keşfedin.', options:'Projeyi paylaş', copy:'Bağlantıyı kopyala', copied:'Bağlantı kopyalandı.', manual:'Paylaşmak için bu bağlantıyı kopyalayın:', url:'Proje bağlantısı'},
};
export function projectShareLinks(lang = 'en') {
  const text = (COPY[lang] ?? COPY.en).text;
  const link = (base, params) => `${base}?${new URLSearchParams(params)}`;
  return [
    ['WhatsApp', link('https://wa.me/', {text:`Replantio — ${text} ${PROJECT_URL}`})],
    ['X', link('https://twitter.com/intent/tweet', {text, url:PROJECT_URL, via:'humannamedgui'})],
    ['Facebook', link('https://www.facebook.com/sharer/sharer.php', {u:PROJECT_URL})],
    ['LinkedIn', link('https://www.linkedin.com/sharing/share-offsite/', {url:PROJECT_URL})],
  ];
}
let shareInstance = 0;
export function setupProjectShare(root, {lang = 'en', buttonSelector = '.welcome-share'} = {}) {
  const copy = COPY[lang] ?? COPY.en;
  const trigger = root.querySelector(buttonSelector);
  if (!trigger) return;
  const options = document.createElement('div');
  options.className = 'project-share-options';
  options.hidden = true;
  options.id = `share-options-${++shareInstance}`;
  options.setAttribute('role', 'group');
  options.setAttribute('aria-label', copy.options);
  for (const [name, url] of projectShareLinks(lang)) {
    const link = document.createElement('a');
    link.href = url;
    link.target = '_blank';
    link.rel = 'noopener noreferrer';
    link.textContent = `${name} ↗`;
    link.dataset.shareNetwork = name;
    options.append(link);
  }
  const copyButton = document.createElement('button');
  copyButton.type = 'button';
  copyButton.className = 'project-share-copy';
  copyButton.textContent = copy.copy;
  options.append(copyButton);
  trigger.closest('.welcome-actions, .actions').after(options);
  trigger.setAttribute('aria-controls', options.id);
  trigger.setAttribute('aria-expanded', 'false');
  const status = root.querySelector('.welcome-share-status, #status');
  let field = root.querySelector('.welcome-share-url');
  if (!field) {
    field = document.createElement('input');
    field.className = 'welcome-share-url';
    field.readOnly = true;
    field.hidden = true;
    field.value = PROJECT_URL;
    field.setAttribute('aria-label', copy.url);
    status.after(field);
  }
  const setOpen = open => {
    options.hidden = !open;
    trigger.setAttribute('aria-expanded', String(open));
  };
  options.addEventListener('keydown', event => {
    if (event.key === 'Escape') {
      event.stopPropagation();
      setOpen(false);
      trigger.focus();
    }
  });
  trigger.addEventListener('click', async event => {
    const mobile = /iPhone|iPad|iPod|Android/i.test(navigator.userAgent)
      || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1)
      || navigator.userAgentData?.mobile;
    const data = {title:'Replantio',text:copy.text,url:PROJECT_URL};
    if (mobile && typeof navigator.share === 'function' && (!navigator.canShare || navigator.canShare(data))) {
      trigger.disabled = true;
      try {
        // Called directly from the tap, preserving iOS user activation.
        await navigator.share(data);
        return;
      } catch (error) {
        if (error.name === 'AbortError') return;
        // Unsupported/denied native sharing falls back to the network choices.
      } finally { trigger.disabled = false; }
    }
    const open = options.hidden;
    setOpen(open);
    if (open && event.detail === 0) options.querySelector('a').focus();
  });
  copyButton.addEventListener('click', async () => {
    status.hidden = false;
    try {
      await navigator.clipboard.writeText(PROJECT_URL);
      status.textContent = copy.copied;
      field.hidden = true;
    } catch {
      status.textContent = copy.manual;
      field.hidden = false;
      field.focus();
      field.select();
    }
  });
}

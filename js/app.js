import { initChrome, initFaqAccordion } from './ui.js';
import { initWalkthrough } from './walkthrough.js';
import { initTemplates } from './templates.js';
import { initCalculator } from './calculator.js';
import { initRegistration } from './registration.js';

initChrome();
initFaqAccordion();
initWalkthrough();
initCalculator();
const registration = initRegistration();
initTemplates({
  onSelectForInquiry: (tpl) => registration.setInterestedTemplate(tpl),
});

// Live Demo smartphone format switcher
const DEMO_MODES = {
  web: {
    src: 'assets/ui/demo-phone-invite.jpg',
    alt: 'ARSHIVI Web wedding invitation mobile preview',
    position: 'center center',
    showOverlay: false,
    showPlay: false,
    badge: 'Web Invitation',
    title: 'Interactive Wedding Site',
  },
  poster: {
    src: 'assets/ui/cat-poster.jpg',
    alt: 'ARSHIVI Poster traditional Ganesha invitation preview',
    position: '28% center',
    showOverlay: true,
    showPlay: false,
    badge: 'Poster · 4:5',
    title: 'Heritage Digital Card',
  },
};

const demoTabs = Array.from(document.querySelectorAll('[data-demo-tab]'));
const demoImg = document.getElementById('demo-phone-img');
const demoOverlay = document.getElementById('demo-phone-overlay');
const demoPlay = document.getElementById('demo-phone-play');
const demoBadge = document.getElementById('demo-overlay-badge');
const demoTitle = document.getElementById('demo-overlay-title');

function setDemoFormat(key) {
  const cfg = DEMO_MODES[key] || DEMO_MODES.web;
  demoTabs.forEach((btn) => {
    const active = btn.dataset.demoTab === key;
    btn.classList.toggle('is-active', active);
    btn.setAttribute('aria-selected', String(active));
  });
  if (demoImg) {
    demoImg.src = cfg.src;
    demoImg.alt = cfg.alt;
    demoImg.style.objectPosition = cfg.position || 'center center';
  }
  if (demoOverlay) demoOverlay.classList.toggle('is-visible', cfg.showOverlay);
  if (demoPlay) demoPlay.hidden = !cfg.showPlay;
  if (demoBadge) demoBadge.textContent = cfg.badge;
  if (demoTitle) demoTitle.textContent = cfg.title;
}

demoTabs.forEach((btn) => {
  btn.addEventListener('click', () => setDemoFormat(btn.dataset.demoTab));
});

// Interactive 4-Step Walkthrough Modal
const wtModal = document.getElementById('walkthrough-modal');
const wtOpenBtn = document.getElementById('open-walkthrough-btn');
const wtPhoneBtn = document.getElementById('demo-phone-trigger');
const wtCloseBtn = document.getElementById('wt-close-btn');

function openWalkthroughModal() {
  if (!wtModal) return;
  wtModal.hidden = false;
  wtModal.classList.add('is-open');
  document.body.style.overflow = 'hidden';
  wtCloseBtn?.focus();
}

function closeWalkthroughModal() {
  if (!wtModal || wtModal.hidden) return;
  wtModal.classList.remove('is-open');
  wtModal.hidden = true;
  document.body.style.overflow = '';
}

wtOpenBtn?.addEventListener('click', openWalkthroughModal);
wtPhoneBtn?.addEventListener('click', openWalkthroughModal);
wtPhoneBtn?.addEventListener('keydown', (e) => {
  if (e.key === 'Enter' || e.key === ' ') {
    e.preventDefault();
    openWalkthroughModal();
  }
});
wtCloseBtn?.addEventListener('click', closeWalkthroughModal);
wtModal?.addEventListener('click', (e) => {
  if (e.target === wtModal) closeWalkthroughModal();
});
document.querySelectorAll('.wt-close-jump').forEach((link) => {
  link.addEventListener('click', closeWalkthroughModal);
});
window.addEventListener('keydown', (e) => {
  if (e.key === 'Escape' && wtModal && !wtModal.hidden) {
    closeWalkthroughModal();
  }
});

// Always-visible manifest Template Library navigation
const tplDrawer = document.getElementById('tpl-library-drawer');
const browseOccasionBtn = document.getElementById('browse-occasion-btn');

if (tplDrawer) {
  tplDrawer.hidden = false;
}

browseOccasionBtn?.addEventListener('click', () => {
  document.querySelector('[data-tpl-format="all"]')?.click();
  tplDrawer?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
  window.setTimeout(() => document.getElementById('occasion-filter')?.focus(), 350);
});
document.querySelectorAll('[data-open-library]').forEach((card) => {
  card.addEventListener('click', () => {
    const fmt = card.dataset.openLibrary || 'all';
    document.querySelector(`[data-tpl-format="${fmt}"]`)?.click();
    tplDrawer?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
  });
});

// Expandable Plan Comparison & FAQ Panel
const plansExtraToggle = document.getElementById('plans-extra-toggle');
const plansExtraPanel = document.getElementById('plans-extra-panel');

function openFaqPanel() {
  if (!plansExtraPanel || !plansExtraToggle) return;
  plansExtraPanel.hidden = false;
  plansExtraToggle.setAttribute('aria-expanded', 'true');
}

plansExtraToggle?.addEventListener('click', () => {
  if (!plansExtraPanel) return;
  const open = plansExtraPanel.hidden;
  plansExtraPanel.hidden = !open;
  plansExtraToggle.setAttribute('aria-expanded', String(open));
});

document.querySelectorAll('#mobile-faq-link, #footer-faq-link').forEach((link) => {
  link.addEventListener('click', openFaqPanel);
});

// Optional Instagram/Website fields toggle inside compact registration card
const optToggle = document.getElementById('optional-fields-toggle');
const optWrap = document.getElementById('optional-fields-wrap');
optToggle?.addEventListener('click', () => {
  if (!optWrap) return;
  const open = optWrap.hidden;
  optWrap.hidden = !open;
  optToggle.setAttribute('aria-expanded', String(open));
  optToggle.textContent = open
    ? '− Hide Instagram & Website'
    : '+ Add Instagram or Website (Optional)';
});

const FORMAT_LABELS = {
  web: 'Web Invitation Preview',
  poster: 'Poster Preview · 4:5 (1080×1350)',
};

const BRAND_TIERS = {
  starter: {
    url: 'https://arshivi.in/invites/karthik-meenakshi',
    badge: 'Starter · ARSHIVI Branding',
    heading: 'ARSHIVI Partner Edition',
    desc: 'Share Web and Poster invitations under trusted ARSHIVI branding with zero domain setup.',
    chips: ['Shared ARSHIVI Link', 'Full Template Library', 'Web & Poster'],
    footerLine: 'Presented via ARSHIVI Partner Edition',
  },
  studio: {
    url: 'https://srilakshmicards.arshivi.in/karthik-meenakshi',
    badge: 'Studio · Co-Branded Subdomain',
    heading: 'Sri Lakshmi Cards × ARSHIVI',
    desc: 'Your printing shop name appears directly in the link subdomain and alongside ARSHIVI branding.',
    chips: ['Custom Subdomain', 'Co-Branded Links', 'Full Template Library'],
    footerLine: 'Co-branded · srilakshmicards.arshivi.in',
  },
  enterprise: {
    url: 'https://www.srilakshmicards.in',
    badge: 'Enterprise · White-Label',
    heading: 'Sri Lakshmi Cards',
    desc: 'Families browse your physical printed cards alongside ARSHIVI digital invitations under your own domain.',
    chips: ['Custom Domain', 'Physical + Digital Catalog', 'Custom Client Pricing', 'Exclusive Templates'],
    footerLine: 'White-label · www.srilakshmicards.in',
  },
};

export function initWalkthrough() {
  const tabs = Array.from(document.querySelectorAll('[data-wt-step]'));
  const panels = Array.from(document.querySelectorAll('.wt-panel'));
  if (!tabs.length || !panels.length) return;

  let activeFormat = 'web';
  let activeLang = 'bilingual';
  let activeTier = 'enterprise';

  function setStep(idx) {
    tabs.forEach((tab, i) => {
      const selected = i === idx;
      tab.classList.toggle('is-active', selected);
      tab.setAttribute('aria-selected', String(selected));
    });
    panels.forEach((panel, i) => {
      panel.classList.toggle('is-active', i === idx);
    });
  }

  tabs.forEach((tab) => {
    tab.addEventListener('click', () => setStep(Number(tab.dataset.wtStep)));
    tab.addEventListener('keydown', (e) => {
      const current = Number(tab.dataset.wtStep);
      if (e.key === 'ArrowRight') {
        const next = (current + 1) % tabs.length;
        setStep(next);
        tabs[next].focus();
      } else if (e.key === 'ArrowLeft') {
        const prev = (current - 1 + tabs.length) % tabs.length;
        setStep(prev);
        tabs[prev].focus();
      }
    });
  });

  document.querySelectorAll('[data-wt-goto]').forEach((btn) => {
    btn.addEventListener('click', () => {
      setStep(Number(btn.dataset.wtGoto));
      document.getElementById('walkthrough')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    });
  });

  // Step 2 live personalization refs
  const simCard = document.getElementById('sim-card');
  const simKicker = document.getElementById('sim-kicker');
  const simTamil = document.getElementById('sim-tamil');
  const simCouple = document.getElementById('sim-couple');
  const simDate = document.getElementById('sim-date');
  const simVenue = document.getElementById('sim-venue');
  const outCouple = document.getElementById('sim-out-couple');
  const outDate = document.getElementById('sim-out-date');
  const outVenue = document.getElementById('sim-out-venue');
  const simBrandline = document.getElementById('sim-brandline');

  function updateSimulator() {
    if (!simCard) return;
    simCard.classList.toggle('is-poster', activeFormat === 'poster');
    simCard.classList.remove('is-video');
    simKicker.textContent = FORMAT_LABELS[activeFormat] || FORMAT_LABELS.web;

    if (activeLang === 'bilingual') {
      simTamil.textContent = 'பெரியோர்களின் ஆசியுடன்';
      simTamil.hidden = false;
    } else {
      simTamil.textContent = '';
      simTamil.hidden = true;
    }

    outCouple.textContent = simCouple.value.trim() || 'Karthik & Meenakshi';
    outDate.textContent = simDate.value.trim() || 'Wedding Date & Time';
    outVenue.textContent = simVenue.value.trim() || 'Venue & City';
    simBrandline.textContent = BRAND_TIERS[activeTier].footerLine;
  }

  document.querySelectorAll('[data-sim-format]').forEach((btn) => {
    btn.addEventListener('click', () => {
      activeFormat = btn.dataset.simFormat;
      document.querySelectorAll('[data-sim-format]').forEach((b) =>
        b.classList.toggle('is-active', b === btn)
      );
      document.querySelectorAll('[data-wt-format-card]').forEach((card) =>
        card.classList.toggle('is-selected', card.dataset.wtFormatCard === activeFormat)
      );
      updateSimulator();
    });
  });

  document.querySelectorAll('[data-try-format]').forEach((btn) => {
    btn.addEventListener('click', () => {
      activeFormat = btn.dataset.tryFormat;
      document.querySelectorAll('[data-sim-format]').forEach((b) =>
        b.classList.toggle('is-active', b.dataset.simFormat === activeFormat)
      );
      document.querySelectorAll('[data-wt-format-card]').forEach((card) =>
        card.classList.toggle('is-selected', card.dataset.wtFormatCard === activeFormat)
      );
      updateSimulator();
      setStep(1);
    });
  });

  document.querySelectorAll('[data-sim-lang]').forEach((btn) => {
    btn.addEventListener('click', () => {
      activeLang = btn.dataset.simLang;
      document.querySelectorAll('[data-sim-lang]').forEach((b) =>
        b.classList.toggle('is-active', b === btn)
      );
      updateSimulator();
    });
  });

  [simCouple, simDate, simVenue].forEach((input) => {
    input?.addEventListener('input', updateSimulator);
  });

  // Step 3 branding preview switcher
  const brandUrl = document.getElementById('brand-url');
  const brandBadge = document.getElementById('brand-badge');
  const brandHeading = document.getElementById('brand-heading');
  const brandDesc = document.getElementById('brand-desc');
  const brandFeatures = document.getElementById('brand-features');

  function updateBranding(tierKey) {
    const tier = BRAND_TIERS[tierKey] || BRAND_TIERS.enterprise;
    activeTier = tierKey;
    brandUrl.textContent = tier.url;
    brandBadge.textContent = tier.badge;
    brandHeading.textContent = tier.heading;
    brandDesc.textContent = tier.desc;

    brandFeatures.textContent = '';
    for (const label of tier.chips) {
      const chip = document.createElement('span');
      chip.className = 'wt-chip';
      chip.textContent = label;
      brandFeatures.appendChild(chip);
    }

    document.querySelectorAll('[data-brand-tier]').forEach((btn) =>
      btn.classList.toggle('is-active', btn.dataset.brandTier === tierKey)
    );
    updateSimulator();
  }

  document.querySelectorAll('[data-brand-tier]').forEach((btn) => {
    btn.addEventListener('click', () => updateBranding(btn.dataset.brandTier));
  });

  updateBranding('enterprise');
}

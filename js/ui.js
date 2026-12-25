export function showToast(title, description, { type = 'success', durationMs = 3800 } = {}) {
  const container = document.getElementById('toast-container');
  if (!container) return;

  const toast = document.createElement('div');
  toast.className = `toast${type === 'error' ? ' is-error' : ''}`;
  toast.setAttribute('role', type === 'error' ? 'alert' : 'status');

  const body = document.createElement('div');
  const titleEl = document.createElement('div');
  titleEl.className = 'toast-title';
  titleEl.textContent = title;

  const descEl = document.createElement('div');
  descEl.className = 'toast-desc';
  descEl.textContent = description;

  body.appendChild(titleEl);
  body.appendChild(descEl);
  toast.appendChild(body);
  container.appendChild(toast);

  requestAnimationFrame(() => toast.classList.add('is-show'));
  window.setTimeout(() => {
    toast.classList.remove('is-show');
    window.setTimeout(() => toast.remove(), 280);
  }, durationMs);
}

export function initChrome() {
  const header = document.getElementById('site-header');
  if (header) {
    const updateScroll = () => {
      header.classList.toggle('is-scrolled', window.scrollY > 10);
    };
    window.addEventListener('scroll', updateScroll, { passive: true });
    updateScroll();
  }

  const menuBtn = document.getElementById('mobile-menu-btn');
  const drawer = document.getElementById('mobile-drawer');
  if (menuBtn && drawer) {
    const closeDrawer = () => {
      drawer.classList.remove('is-open');
      menuBtn.setAttribute('aria-expanded', 'false');
    };

    menuBtn.addEventListener('click', () => {
      const open = drawer.classList.toggle('is-open');
      menuBtn.setAttribute('aria-expanded', String(open));
    });

    drawer.querySelectorAll('a').forEach((link) => {
      link.addEventListener('click', closeDrawer);
    });

    window.addEventListener('keydown', (e) => {
      if (e.key === 'Escape' && drawer.classList.contains('is-open')) {
        closeDrawer();
        menuBtn.focus();
      }
    });
  }

  const yearEl = document.getElementById('copyright-year');
  if (yearEl) {
    yearEl.textContent = String(new Date().getFullYear());
  }

  // Progressive reveal: only hide elements once JS confirms support.
  document.documentElement.classList.add('js-ready');
  const revealEls = document.querySelectorAll('.reveal');
  if ('IntersectionObserver' in window) {
    const obs = new IntersectionObserver(
      (entries, observer) => {
        for (const entry of entries) {
          if (entry.isIntersecting) {
            entry.target.classList.add('is-visible');
            observer.unobserve(entry.target);
          }
        }
      },
      { threshold: 0.08, rootMargin: '0px 0px -24px 0px' }
    );
    revealEls.forEach((el) => obs.observe(el));
  } else {
    revealEls.forEach((el) => el.classList.add('is-visible'));
  }
}

export function initFaqAccordion() {
  const container = document.getElementById('faq-accordion');
  if (!container) return;

  const triggers = Array.from(container.querySelectorAll('.faq-trigger'));
  if (!triggers.length) return;

  function setItemState(trigger, open) {
    const panelId = trigger.getAttribute('aria-controls');
    const panel = panelId ? document.getElementById(panelId) : null;
    const item = trigger.closest('.faq-item');

    trigger.setAttribute('aria-expanded', String(open));
    item?.classList.toggle('is-open', open);

    if (panel) {
      panel.setAttribute('aria-hidden', String(!open));
      panel.classList.toggle('is-open', open);
    }
  }

  triggers.forEach((trigger, index) => {
    setItemState(trigger, false);

    trigger.addEventListener('click', () => {
      const isCurrentlyOpen = trigger.getAttribute('aria-expanded') === 'true';
      triggers.forEach((other) => {
        if (other !== trigger) setItemState(other, false);
      });
      setItemState(trigger, !isCurrentlyOpen);
    });

    trigger.addEventListener('keydown', (e) => {
      let targetIdx = null;
      if (e.key === 'ArrowDown') targetIdx = (index + 1) % triggers.length;
      else if (e.key === 'ArrowUp') targetIdx = (index - 1 + triggers.length) % triggers.length;
      else if (e.key === 'Home') targetIdx = 0;
      else if (e.key === 'End') targetIdx = triggers.length - 1;

      if (targetIdx !== null) {
        e.preventDefault();
        triggers[targetIdx].focus();
      }
    });
  });
}

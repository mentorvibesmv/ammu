function createEl(tag, className, text) {
  const el = document.createElement(tag);
  if (className) el.className = className;
  if (text !== undefined && text !== null) el.textContent = text;
  return el;
}

function detectFormat(tpl) {
  const f = String(tpl.format || '').toLowerCase();
  if (f === 'web' || f === 'poster' || f === 'video') return f;
  const src = String(tpl.previewSrc || tpl.htmlPath || '').toLowerCase();
  if (src.includes('/poster/')) return 'poster';
  if (src.includes('/video/')) return 'video';
  return 'web';
}

function detectPreviewType(tpl) {
  if (tpl.previewType === 'html_web' || tpl.previewType === 'image_poster' || tpl.previewType === 'mp4_video') {
    return tpl.previewType;
  }
  const src = String(tpl.previewSrc || tpl.htmlPath || '').toLowerCase().split('?')[0];
  if (src.endsWith('.html') || src.endsWith('.htm')) return 'html_web';
  if (/\.(png|jpe?g|webp|avif|gif)$/.test(src)) return 'image_poster';
  if (/\.(mp4|webm)$/.test(src)) return 'mp4_video';
  return 'unknown';
}

function getSafeAspectRatio(tpl, format) {
  if (typeof tpl.aspectRatio === 'string' && /^\d+\s*\/\s*\d+$/.test(tpl.aspectRatio.trim())) {
    return tpl.aspectRatio.trim();
  }
  if (format === 'video') return '9 / 16';
  if (format === 'poster') return '4 / 5';
  return '4 / 3';
}

function formatLabel(fmt) {
  if (fmt === 'poster') return 'Poster';
  if (fmt === 'video') return 'Video';
  return 'Web';
}

function parseRatio(ratioStr, fallback = 0.75) {
  const parts = String(ratioStr || '').split('/').map((n) => Number(n.trim()));
  if (parts.length === 2 && parts[0] > 0 && parts[1] > 0) return parts[0] / parts[1];
  return fallback;
}

export async function initTemplates({ onSelectForInquiry } = {}) {
  const grid = document.getElementById('tpl-grid');
  const toolbar = document.getElementById('tpl-toolbar');
  const countEl = document.getElementById('tpl-count');
  const occasionSelect = document.getElementById('occasion-filter');
  const formatTabBtns = Array.from(document.querySelectorAll('[data-tpl-format]'));

  const modal = document.getElementById('tpl-modal');
  const modalTitle = document.getElementById('tpl-modal-title');
  const modalMeta = document.getElementById('tpl-modal-meta');
  const modalStage = document.getElementById('tpl-modal-stage');
  const modalHint = document.getElementById('tpl-modal-hint');
  const btnMobile = document.getElementById('tpl-btn-mobile');
  const btnDesktop = document.getElementById('tpl-btn-desktop');
  const btnPrev = document.getElementById('tpl-prev-btn');
  const btnNext = document.getElementById('tpl-next-btn');
  const btnClose = document.getElementById('tpl-close-btn');
  const btnInquire = document.getElementById('tpl-inquire-btn');

  if (!grid || !modal) return { setFormat: () => {} };

  let uploadedTemplates = [];
  let activeFormat = 'all';
  let activeOccasion = 'all';
  let filtered = [];
  let activeIndex = 0;
  let lastTriggerEl = null;
  let webViewport = 'mobile';
  let previewObserver = null;

  try {
    const res = await fetch('data/templates.manifest.json', { cache: 'no-store' });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const manifest = await res.json();
    const rawList = Array.isArray(manifest.templates) ? manifest.templates : [];

    uploadedTemplates = rawList.filter((tpl) => {
      if (!tpl || typeof tpl !== 'object') return false;
      const displayStatus = String(tpl.displayStatus || 'Active').toLowerCase();
      if (displayStatus === 'inactive') return false;
      const status = String(tpl.status || 'production').toLowerCase();
      if (status === 'awaiting_production_asset' || status === 'placeholder' || status === 'draft') {
        return false;
      }
      return Boolean(tpl.title && (tpl.previewSrc || tpl.htmlPath || tpl.thumbnail));
    });
  } catch {
    grid.textContent = '';
    grid.appendChild(
      createEl(
        'div',
        'tpl-empty-state',
        'Unable to load the template library right now. Please refresh the page.'
      )
    );
    return { setFormat: () => {} };
  }

  // Update format tab counts dynamically from actual manifest
  const counts = {
    all: uploadedTemplates.length,
    web: uploadedTemplates.filter((t) => detectFormat(t) === 'web').length,
    poster: uploadedTemplates.filter((t) => detectFormat(t) === 'poster').length,
    video: uploadedTemplates.filter((t) => detectFormat(t) === 'video').length,
  };

  formatTabBtns.forEach((btn) => {
    const key = btn.dataset.tplFormat;
    const baseLabel = key === 'all' ? 'All' : formatLabel(key);
    btn.textContent = `${baseLabel} (${counts[key] ?? 0})`;
    btn.addEventListener('click', () => setFormat(key));
  });

  // Derive Occasion filter options automatically from manifest
  const occasions = Array.from(
    new Set(
      uploadedTemplates
        .map((t) => (typeof t.occasion === 'string' ? t.occasion.trim() : ''))
        .filter(Boolean)
    )
  ).sort((a, b) => a.localeCompare(b));

  if (occasionSelect) {
    occasionSelect.textContent = '';
    const allOpt = document.createElement('option');
    allOpt.value = 'all';
    allOpt.textContent = 'All Occasions';
    occasionSelect.appendChild(allOpt);

    for (const occ of occasions) {
      const opt = document.createElement('option');
      opt.value = occ;
      opt.textContent = occ;
      occasionSelect.appendChild(opt);
    }
    occasionSelect.hidden = occasions.length < 2;
  }

  function setupMiniPreviewObserver() {
    if (previewObserver) previewObserver.disconnect();
    const targets = grid.querySelectorAll('.tpl-mini-frame[data-preview-src]');
    if (!targets.length) return;

    const mountIframe = (host) => {
      if (host.dataset.mounted === 'true') return;
      host.dataset.mounted = 'true';
      const src = host.dataset.previewSrc;
      const fmt = host.dataset.format;
      const ratioStr = host.dataset.ratio;

      // Determine virtual canvas matching template's real layout
      const virtW = fmt === 'web' ? 430 : fmt === 'video' ? 390 : 520;
      const virtH = fmt === 'web' ? 573 : Math.round(virtW / parseRatio(ratioStr, 0.72));

      const iframe = document.createElement('iframe');
      iframe.className = 'tpl-mini-iframe';
      iframe.title = `${host.dataset.title || 'Template'} miniature preview`;
      iframe.setAttribute('sandbox', 'allow-scripts');
      iframe.setAttribute('scrolling', 'no');
      iframe.setAttribute('tabindex', '-1');
      iframe.setAttribute('aria-hidden', 'true');
      iframe.style.width = `${virtW}px`;
      iframe.style.height = `${virtH}px`;
      iframe.src = encodeURI(src);

      const scaleNow = () => {
        const w = host.clientWidth || 320;
        const scale = w / virtW;
        iframe.style.transform = `scale(${scale})`;
      };

      iframe.addEventListener('load', () => {
        host.classList.add('is-loaded');
        scaleNow();
      });

      host.appendChild(iframe);
      scaleNow();
    };

    if ('IntersectionObserver' in window) {
      previewObserver = new IntersectionObserver(
        (entries, obs) => {
          for (const entry of entries) {
            if (entry.isIntersecting) {
              mountIframe(entry.target);
              obs.unobserve(entry.target);
            }
          }
        },
        { rootMargin: '120px 0px', threshold: 0.01 }
      );
      targets.forEach((el) => previewObserver.observe(el));
    } else {
      targets.forEach(mountIframe);
    }
  }

  function renderEmptyState(message, { showCta = false } = {}) {
    const box = createEl('div', 'tpl-empty-state');
    const heading = createEl('h3', 'tpl-empty-title', showCta ? 'Templates Coming Soon' : 'No Matching Templates');
    const desc = createEl('p', 'tpl-empty-desc', message);
    box.appendChild(heading);
    box.appendChild(desc);

    if (showCta) {
      const cta = createEl('a', 'btn btn-outline-gold btn-sm', 'Request Live Sample Preview');
      cta.href = '#register';
      cta.style.marginTop = '1.15rem';
      box.appendChild(cta);
    }
    grid.appendChild(box);
  }

  function setFormat(fmt) {
    activeFormat = fmt || 'all';
    formatTabBtns.forEach((btn) => {
      const isMatch = btn.dataset.tplFormat === activeFormat;
      btn.classList.toggle('is-active', isMatch);
      btn.setAttribute('aria-selected', String(isMatch));
    });
    renderCards();
  }

  function renderCards() {
    filtered = uploadedTemplates.filter((tpl) => {
      const fmtOk = activeFormat === 'all' || detectFormat(tpl) === activeFormat;
      const occOk = activeOccasion === 'all' || String(tpl.occasion || '').trim() === activeOccasion;
      return fmtOk && occOk;
    });

    if (toolbar) {
      toolbar.hidden = uploadedTemplates.length === 0;
    }
    if (countEl) {
      const total = filtered.length;
      countEl.textContent = `${total} ${total === 1 ? 'template' : 'templates'}`;
    }

    grid.textContent = '';
    if (uploadedTemplates.length === 0) {
      renderEmptyState(
        'Our latest invitation templates are being uploaded. Submit your partnership inquiry below if you would like a direct walkthrough with our team.',
        { showCta: true }
      );
      return;
    }

    if (filtered.length === 0) {
      renderEmptyState('No uploaded templates match the selected format or occasion.');
      return;
    }

    filtered.forEach((tpl, idx) => {
      const fmt = detectFormat(tpl);
      const previewSrc = tpl.previewSrc || tpl.htmlPath || '';
      const ratio = getSafeAspectRatio(tpl, fmt);
      const card = createEl('article', `tpl-card is-format-${fmt}`);

      const mediaWrap = createEl('button', 'tpl-media-trigger');
      mediaWrap.type = 'button';
      mediaWrap.setAttribute('aria-label', `Preview ${tpl.title}`);
      mediaWrap.addEventListener('click', (e) => {
        lastTriggerEl = e.currentTarget;
        openModal(idx);
      });

      const frame = createEl('div', 'tpl-media-frame');
      frame.style.aspectRatio = fmt === 'poster' ? '4 / 5' : fmt === 'video' ? '4 / 5' : '4 / 3';

      if (tpl.thumbnail) {
        const img = document.createElement('img');
        img.src = encodeURI(tpl.thumbnail);
        img.alt = tpl.title;
        img.loading = 'lazy';
        img.addEventListener('error', () => {
          frame.textContent = '';
          frame.appendChild(createEl('span', 'tpl-media-fallback', 'Click to open live HTML preview'));
        });
        frame.appendChild(img);
      } else if (previewSrc && /\.html?$/i.test(previewSrc)) {
        // Real isolated HTML miniature preview (never fakes screenshots)
        const mini = createEl('div', 'tpl-mini-frame');
        mini.dataset.previewSrc = previewSrc;
        mini.dataset.format = fmt;
        mini.dataset.ratio = ratio;
        mini.dataset.title = tpl.title;
        mini.appendChild(createEl('span', 'tpl-mini-placeholder', `Loading live ${formatLabel(fmt)} preview…`));
        frame.appendChild(mini);
      } else {
        frame.appendChild(createEl('span', 'tpl-media-fallback', 'Open Live Preview'));
      }

      const badges = createEl('div', 'tpl-badge-row');
      badges.appendChild(createEl('span', 'badge badge-format', formatLabel(fmt)));
      if (tpl.status === 'sample') {
        badges.appendChild(createEl('span', 'badge badge-sample', 'Sample'));
      }
      if (tpl.planTier === 'enterprise_exclusive') {
        badges.appendChild(createEl('span', 'badge badge-enterprise', 'Enterprise'));
      }
      mediaWrap.appendChild(badges);
      mediaWrap.appendChild(frame);

      const body = createEl('div', 'tpl-body');
      const metaParts = [];
      if (tpl.occasion) metaParts.push(tpl.occasion);
      if (Array.isArray(tpl.languages) && tpl.languages.length) {
        metaParts.push(tpl.languages.join(' + '));
      }
      if (tpl.price) metaParts.push(`₹${tpl.price} base`);

      if (metaParts.length) {
        body.appendChild(createEl('div', 'tpl-meta-line', metaParts.join(' · ')));
      }

      body.appendChild(createEl('h3', 'tpl-title', tpl.title));

      if (tpl.description) {
        body.appendChild(createEl('p', 'tpl-desc', tpl.description));
      }

      const actions = createEl('div', 'tpl-actions');
      const previewBtn = createEl('button', 'btn btn-outline-gold btn-sm', 'Preview');
      previewBtn.type = 'button';
      previewBtn.addEventListener('click', (e) => {
        lastTriggerEl = e.currentTarget;
        openModal(idx);
      });

      const useBtn = createEl('button', 'btn btn-burgundy btn-sm', 'Use Template');
      useBtn.type = 'button';
      useBtn.addEventListener('click', () => {
        if (onSelectForInquiry) onSelectForInquiry(tpl);
      });

      actions.appendChild(previewBtn);
      actions.appendChild(useBtn);
      body.appendChild(actions);

      card.appendChild(mediaWrap);
      card.appendChild(body);
      grid.appendChild(card);
    });

    setupMiniPreviewObserver();
  }

  function renderModalStage(tpl) {
    modalStage.textContent = '';
    const fmt = detectFormat(tpl);
    const previewType = detectPreviewType(tpl);
    const previewSrc = tpl.previewSrc || tpl.htmlPath || '';
    const isHtml = previewType === 'html_web' && Boolean(previewSrc);
    const ratio = getSafeAspectRatio(tpl, fmt);

    btnMobile.hidden = !(isHtml && fmt === 'web');
    btnDesktop.hidden = !(isHtml && fmt === 'web');
    btnPrev.hidden = filtered.length <= 1;
    btnNext.hidden = filtered.length <= 1;

    modalTitle.textContent = tpl.title;
    const metaParts = [formatLabel(fmt)];
    if (tpl.id) metaParts.push(tpl.id);
    if (tpl.occasion) metaParts.push(tpl.occasion);
    if (Array.isArray(tpl.languages) && tpl.languages.length) {
      metaParts.push(tpl.languages.join(' + '));
    }
    if (tpl.dimensions) metaParts.push(tpl.dimensions);
    modalMeta.textContent = metaParts.join(' · ');

    if (isHtml) {
      const wrapClasses = ['modal-frame-wrap'];
      if (fmt === 'web' && webViewport === 'mobile') wrapClasses.push('is-mobile');
      if (fmt === 'poster') wrapClasses.push('is-poster');
      if (fmt === 'video') wrapClasses.push('is-video');

      const wrap = createEl('div', wrapClasses.join(' '));
      if (fmt === 'poster') {
        wrap.style.aspectRatio = ratio;
      }

      const iframe = document.createElement('iframe');
      iframe.title = `${tpl.title} live preview`;
      // Isolated sandbox — intentionally omits `allow-same-origin` so template cannot read parent cookies/data.
      iframe.setAttribute('sandbox', 'allow-scripts allow-forms');
      iframe.src = encodeURI(previewSrc);
      iframe.addEventListener('error', () => {
        modalStage.textContent = '';
        modalStage.appendChild(
          createEl('div', 'modal-error-card', 'This template preview could not be loaded.')
        );
      });
      wrap.appendChild(iframe);
      modalStage.appendChild(wrap);

      modalHint.textContent =
        fmt === 'web'
          ? 'Live isolated HTML preview. Toggle Mobile or Desktop above.'
          : fmt === 'poster'
            ? `Poster preview preserved at its original ${ratio.replace(/\s+/g, '')} aspect ratio.`
            : 'Animated HTML preview (9:16 vertical format).';
      return;
    }

    if (tpl.thumbnail) {
      const img = document.createElement('img');
      img.className = 'modal-media-img';
      img.src = encodeURI(tpl.thumbnail);
      img.alt = tpl.title;
      modalStage.appendChild(img);
      modalHint.textContent = 'Template thumbnail preview.';
      return;
    }

    modalStage.appendChild(
      createEl('div', 'modal-error-card', 'No preview file is linked for this template yet.')
    );
    modalHint.textContent = '';
  }

  function openModal(idx) {
    if (!filtered.length) return;
    activeIndex = (idx + filtered.length) % filtered.length;
    renderModalStage(filtered[activeIndex]);
    modal.hidden = false;
    modal.classList.add('is-open');
    document.body.style.overflow = 'hidden';
    btnClose.focus();
  }

  function closeModal() {
    if (modal.hidden) return;
    modal.classList.remove('is-open');
    modal.hidden = true;
    modalStage.textContent = '';
    document.body.style.overflow = '';
    if (lastTriggerEl && typeof lastTriggerEl.focus === 'function') {
      lastTriggerEl.focus();
    }
  }

  function setViewport(mode) {
    webViewport = mode;
    btnMobile.classList.toggle('is-active', mode === 'mobile');
    btnDesktop.classList.toggle('is-active', mode === 'desktop');
    const wrap = modalStage.querySelector('.modal-frame-wrap');
    if (wrap && !wrap.classList.contains('is-poster') && !wrap.classList.contains('is-video')) {
      wrap.classList.toggle('is-mobile', mode === 'mobile');
    }
  }

  occasionSelect?.addEventListener('change', () => {
    activeOccasion = occasionSelect.value;
    renderCards();
  });

  btnMobile.addEventListener('click', () => setViewport('mobile'));
  btnDesktop.addEventListener('click', () => setViewport('desktop'));
  btnPrev.addEventListener('click', () => openModal(activeIndex - 1));
  btnNext.addEventListener('click', () => openModal(activeIndex + 1));
  btnClose.addEventListener('click', closeModal);
  btnInquire.addEventListener('click', () => {
    const tpl = filtered[activeIndex];
    closeModal();
    if (tpl && onSelectForInquiry) onSelectForInquiry(tpl);
  });

  modal.addEventListener('click', (e) => {
    if (e.target === modal) closeModal();
  });

  window.addEventListener('keydown', (e) => {
    if (modal.hidden) return;
    if (e.key === 'Escape') {
      closeModal();
      return;
    }
    if (e.key === 'Tab') {
      const focusables = modal.querySelectorAll(
        'button:not([hidden]):not([disabled]), a[href], [tabindex]:not([tabindex="-1"])'
      );
      if (!focusables.length) return;
      const first = focusables[0];
      const last = focusables[focusables.length - 1];
      if (e.shiftKey && document.activeElement === first) {
        e.preventDefault();
        last.focus();
      } else if (!e.shiftKey && document.activeElement === last) {
        e.preventDefault();
        first.focus();
      }
    }
  });

  renderCards();
  return { setFormat };
}

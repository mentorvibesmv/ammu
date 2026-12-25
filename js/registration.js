import { showToast } from './ui.js';

const PARTNER_API_ENDPOINT = '/api/partner-register';
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

function validatePhoneClient(raw) {
  const digits = raw.replace(/\D/g, '');
  let core = digits;
  if (digits.length === 12 && digits.startsWith('91')) core = digits.slice(2);
  else if (digits.length === 11 && digits.startsWith('0')) core = digits.slice(1);
  return /^[6-9]\d{9}$/.test(core) || (digits.length >= 10 && digits.length <= 13);
}

export function initRegistration() {
  const form = document.getElementById('partner-form');
  const alertBox = document.getElementById('form-alert');
  const submitBtn = document.getElementById('submit-btn');
  const successCard = document.getElementById('submission-success');
  const resetBtn = document.getElementById('reset-form-btn');
  const planDropdown = document.getElementById('plan-dropdown');
  const registerSection = document.getElementById('register');

  const tplPill = document.getElementById('template-context-pill');
  const tplPillText = document.getElementById('template-context-text');
  const tplPillClear = document.getElementById('template-context-clear');

  if (!form || !planDropdown) return { setInterestedTemplate: () => {} };

  let interestedTemplate = '';

  const fields = {
    shopName: document.getElementById('shop-name'),
    ownerName: document.getElementById('owner-name'),
    contactNumber: document.getElementById('contact-number'),
    email: document.getElementById('email-address'),
    address: document.getElementById('shop-address'),
    instagramLink: document.getElementById('instagram-link'),
    shopWebsite: document.getElementById('shop-website'),
    companyTrap: document.getElementById('company-trap'),
  };

  function clearErrors() {
    alertBox.hidden = true;
    alertBox.className = 'form-alert';
    alertBox.textContent = '';
    Object.values(fields).forEach((el) => el?.classList.remove('is-invalid'));
  }

  function showAlert(message, { variant = 'error' } = {}) {
    alertBox.textContent = message;
    alertBox.className = `form-alert ${variant === 'duplicate' ? 'is-duplicate' : 'is-error'}`;
    alertBox.hidden = false;
  }

  function setInterestedTemplate(tpl) {
    if (!tpl) {
      interestedTemplate = '';
      tplPill.hidden = true;
      tplPillText.textContent = '';
      return;
    }
    const fmtTag = tpl.format ? ` · ${tpl.format.toUpperCase()}` : '';
    interestedTemplate = `${tpl.title} (${tpl.id}${fmtTag})`;
    tplPillText.textContent = `Selected template: ${interestedTemplate}`;
    tplPill.hidden = false;
    registerSection?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    window.setTimeout(() => fields.shopName?.focus({ preventScroll: true }), 450);
  }

  tplPillClear?.addEventListener('click', () => setInterestedTemplate(null));

  // Plan buttons jump cleanly to form and pre-select dropdown
  document.querySelectorAll('[data-select-plan]').forEach((btn) => {
    btn.addEventListener('click', () => {
      planDropdown.value = btn.dataset.selectPlan;
      registerSection?.scrollIntoView({ behavior: 'smooth', block: 'start' });
      window.setTimeout(() => fields.shopName?.focus({ preventScroll: true }), 450);
    });
  });

  // Clear field highlight on input
  Object.values(fields).forEach((input) => {
    input?.addEventListener('input', () => input.classList.remove('is-invalid'));
  });

  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    clearErrors();

    const shopName = fields.shopName.value.trim();
    const ownerName = fields.ownerName.value.trim();
    const contactNumber = fields.contactNumber.value.trim();
    const email = fields.email.value.trim();
    const address = fields.address.value.trim();
    const instagramLink = fields.instagramLink.value.trim();
    const shopWebsite = fields.shopWebsite.value.trim();
    const selectedPlan = planDropdown.value;
    const companyTrap = fields.companyTrap.value;

    if (shopName.length < 2) {
      fields.shopName.classList.add('is-invalid');
      fields.shopName.focus();
      showAlert('Please enter your printing shop name (at least 2 characters).');
      return;
    }
    if (ownerName.length < 2) {
      fields.ownerName.classList.add('is-invalid');
      fields.ownerName.focus();
      showAlert('Please enter the owner or primary contact name.');
      return;
    }
    if (!validatePhoneClient(contactNumber)) {
      fields.contactNumber.classList.add('is-invalid');
      fields.contactNumber.focus();
      showAlert('Please enter a valid 10-digit mobile or WhatsApp number.');
      return;
    }
    if (!EMAIL_RE.test(email)) {
      fields.email.classList.add('is-invalid');
      fields.email.focus();
      showAlert('Please enter a valid email address.');
      return;
    }
    if (address.length < 8) {
      fields.address.classList.add('is-invalid');
      fields.address.focus();
      showAlert('Please enter your street, area, and city.');
      return;
    }

    const payload = {
      shopName,
      ownerName,
      contactNumber,
      email,
      gmailId: email, // backward compatibility key
      address,
      instagramLink,
      shopWebsite,
      selectedPlan,
      interestedTemplate,
      source: 'Partnership Landing Page',
      companyTrap,
    };

    const labelEl = submitBtn.querySelector('.btn-label') || submitBtn;
    const originalLabel = labelEl.textContent;
    submitBtn.disabled = true;
    submitBtn.classList.add('is-loading');
    submitBtn.setAttribute('aria-busy', 'true');
    labelEl.textContent = 'Saving application...';

    try {
      const response = await fetch(PARTNER_API_ENDPOINT, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });

      const result = await response.json().catch(() => ({}));

      if (response.status === 409 && result.status === 'duplicate') {
        showAlert(
          result.error ||
            'A recent registration for this shop already exists. Our team will contact you for verification.',
          { variant: 'duplicate' }
        );
        return;
      }

      const confirmedId =
        typeof result.registrationId === 'string' ? result.registrationId.trim() : '';

      if (!response.ok || result.status !== 'success' || !confirmedId) {
        if (result.fieldErrors && typeof result.fieldErrors === 'object') {
          for (const key of Object.keys(result.fieldErrors)) {
            if (fields[key]) fields[key].classList.add('is-invalid');
          }
        }
        throw new Error(
          result.error ||
            'We could not save your application right now. Please retry in a moment.'
        );
      }

      // Only show the clean Thank You screen AFTER backend confirms registration.
      form.classList.add('is-hidden');
      setInterestedTemplate(null);
      successCard.classList.add('is-visible');
      resetBtn?.focus({ preventScroll: true });

      showToast('Thank You for Registering!', 'Your partnership registration has been received.');
    } catch (err) {
      // Never show false success; keep all user-entered values intact.
      const msg =
        err instanceof Error && err.message
          ? err.message
          : 'Could not reach the registration server. Your entered details are still here — please try again.';
      showAlert(msg, { variant: 'error' });
      showToast('Submission Failed', 'Your details are preserved. Please retry.', {
        type: 'error',
      });
    } finally {
      submitBtn.disabled = false;
      submitBtn.classList.remove('is-loading');
      submitBtn.removeAttribute('aria-busy');
      labelEl.textContent = originalLabel;
    }
  });

  resetBtn?.addEventListener('click', () => {
    form.reset();
    clearErrors();
    setInterestedTemplate(null);
    planDropdown.value = 'Enterprise Partner ₹699/month';
    successCard.classList.remove('is-visible');
    form.classList.remove('is-hidden');
    fields.shopName?.focus();
  });

  return { setInterestedTemplate };
}

/** Small pieces shared by the login and account pages. */

const METHOD_KEY = 'passmatric.loginMethod';

const METHODS = {
  phone: { label: 'Phone number', type: 'tel', inputmode: 'tel', placeholder: '0911 234 567' },
  email: { label: 'Email', type: 'email', inputmode: 'email', placeholder: 'name@gmail.com' },
};

/**
 * The Phone number / Email switch above a login input. Phones show a number pad for
 * "Phone number" and an email keyboard for "Email". The last choice is remembered.
 */
export function setupLoginField(field) {
  const input = field.querySelector('input[name="login"]');
  const label = field.querySelector(`label[for="${input.id}"]`);
  const radios = [...field.querySelectorAll('input[name="method"]')];
  const listeners = [];

  function setMethod(method, { silent = false } = {}) {
    const m = METHODS[method] ? method : 'phone';
    const info = METHODS[m];
    radios.forEach((r) => { r.checked = r.value === m; });
    label.textContent = info.label;
    input.type = info.type;
    input.inputMode = info.inputmode;
    input.placeholder = info.placeholder;
    if (!silent) {
      try { localStorage.setItem(METHOD_KEY, m); } catch { /* storage blocked */ }
      listeners.forEach((fn) => fn(m));
    }
  }

  radios.forEach((r) => r.addEventListener('change', () => {
    setMethod(r.value);
    // Clear an old error and anything typed for the other method.
    const error = field.querySelector('[data-error-for="login"]');
    if (error) error.textContent = '';
    input.removeAttribute('aria-invalid');
    input.value = '';
    input.focus();
  }));

  let saved = 'phone';
  try { saved = localStorage.getItem(METHOD_KEY) || 'phone'; } catch { /* storage blocked */ }
  setMethod(saved, { silent: true });

  return { setMethod, onChange: (fn) => listeners.push(fn) };
}

/**
 * Fills a recovery-code box (.recovery-code with [data-code], [data-copy-code],
 * [data-copy-status], and optionally [data-code-saved] + [data-code-continue]).
 */
export function showRecoveryCode(container, code, { intro } = {}) {
  container.querySelector('[data-code]').textContent = code;
  const introEl = container.querySelector('[data-code-intro]');
  if (intro && introEl) introEl.textContent = intro;

  const copy = container.querySelector('[data-copy-code]');
  const status = container.querySelector('[data-copy-status]');
  if (copy) {
    copy.hidden = !navigator.clipboard;
    copy.onclick = async () => {
      try {
        await navigator.clipboard.writeText(code);
        status.textContent = 'Copied. Still write it on paper: a copied code is lost if you lose this phone.';
      } catch {
        status.textContent = 'Couldn’t copy. Write the code down instead.';
      }
    };
  }

  const saved = container.querySelector('[data-code-saved]');
  const go = container.querySelector('[data-code-continue]');
  if (saved && go) {
    saved.checked = false;
    go.disabled = true;
    saved.onchange = () => { go.disabled = !saved.checked; };
  }
}

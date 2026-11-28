(() => {
  'use strict';
  const form = document.getElementById('verify-form');
  const code = document.getElementById('verify-code');
  const result = document.getElementById('verify-result');
  const submit = form.querySelector('button');
  const pattern = /^[a-f0-9]{32}(?:[a-f0-9]{4})?$/;
  const candidate = new URLSearchParams(location.hash.slice(1)).get('code');
  if (candidate && pattern.test(candidate)) {
    code.value = candidate;
    history.replaceState(null, '', location.pathname + location.search);
  }

  form.addEventListener('submit', async event => {
    event.preventDefault();
    const value = code.value.trim().toLowerCase();
    if (!pattern.test(value)) {
      result.textContent = 'Check the verification code and try again.';
      return;
    }
    submit.disabled = true;
    result.textContent = 'Checking the certificate registry…';
    try {
      const config = window.BDS_ACADEMY_CONFIG;
      const response = await fetch(config.supabaseUrl + '/rest/v1/rpc/academy_verify_certificate', {
        method: 'POST',
        headers: { apikey: config.supabasePublishableKey, 'Content-Type': 'application/json' },
        body: JSON.stringify({ p_code: value })
      });
      if (response.status === 429) {
        result.textContent = 'The registry is busy. Try again in a minute.';
        return;
      }
      if (!response.ok) throw Error('Lookup unavailable');
      const [record] = await response.json();
      result.textContent = record?.is_valid
        ? 'BDS Academy certificate verified. Issue date: ' + record.issued_on + '.'
        : 'No publicly verifiable certificate matches this code.';
    } catch {
      result.textContent = 'The certificate registry could not be reached. Please try again.';
    } finally { submit.disabled = false; }
  });
})();

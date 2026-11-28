(() => {
  'use strict';

  const productionReset = 'https://jofforka.github.io/BDS-CREATIVE-STUDIO/reset-password.html';
  const recoveryMessage = 'If an account can receive a reset email, check your inbox and spam folder. Wait before requesting another link.';
  const strengthMessage = 'Use at least 12 characters with at least three of these groups: uppercase, lowercase, numbers and symbols.';

  function validate(password, confirmation) {
    const length = new TextEncoder().encode(password).length;
    const groups = [/[A-Z]/, /[a-z]/, /[0-9]/, /[^A-Za-z0-9\s]/].filter(rule => rule.test(password)).length;
    if (Array.from(password).length < 12 || groups < 3) throw Error(strengthMessage);
    if (length > 72) throw Error('Use a password no longer than 72 bytes.');
    if (password !== confirmation) throw Error('The new passwords do not match.');
  }

  async function request(path, { method = 'POST', body, token } = {}) {
    const config = window.BDS_ACADEMY_CONFIG;
    const response = await fetch(config.supabaseUrl + '/auth/v1/' + path, {
      method,
      headers: {
        apikey: config.supabasePublishableKey,
        'Content-Type': 'application/json',
        ...(token ? { Authorization: 'Bearer ' + token } : {})
      },
      body: body === undefined ? undefined : JSON.stringify(body),
      cache: 'no-store',
      referrerPolicy: 'no-referrer'
    });
    if (!response.ok) {
      const failure = await response.json().catch(() => ({}));
      throw Object.assign(Error('Authentication request failed.'), {
        status: response.status, code: failure.error_code || failure.code
      });
    }
    if (response.status === 204) return null;
    return response.json().catch(() => null);
  }

  function recover(email) {
    return request('recover?redirect_to=' + encodeURIComponent(productionReset), { body: { email } });
  }

  async function verifyRecovery(tokenHash) {
    if (!/^[a-f0-9]{56,128}$/i.test(tokenHash)) throw Error('Invalid recovery link.');
    const session = await request('verify', { body: { type: 'recovery', token_hash: tokenHash } });
    if (!session?.access_token || !session.user?.id) throw Error('Invalid recovery session.');
    const user = await request('user', { method: 'GET', token: session.access_token });
    if (user?.id !== session.user.id) throw Error('Invalid recovery session.');
    return session.access_token;
  }

  async function reauthenticate(activeToken, currentPassword) {
    const user = await request('user', { method: 'GET', token: activeToken });
    if (!user?.id || !user.email || user.is_anonymous) throw Error('Sign in with your email first.');
    let session;
    try {
      session = await request('token?grant_type=password', {
        body: { email: user.email, password: currentPassword }
      });
    } catch (error) {
      if (error.status === 400 || error.status === 401) throw Error('The current password could not be verified.');
      if (error.status === 429) throw Error('Too many attempts. Wait and try again.');
      throw Error('Password verification is temporarily unavailable. Try again.');
    }
    if (!session?.access_token || session.user?.id !== user.id) throw Error('The signed-in account could not be verified.');
    return session.access_token;
  }

  function updatePassword(token, password) {
    return request('user', { method: 'PUT', token, body: { password } });
  }

  function revoke(token) {
    return request('logout?scope=global', { token });
  }

  function localSignOut(token) {
    return request('logout?scope=local', { token });
  }

  function toggleVisibility(root) {
    for (const toggle of root.querySelectorAll('[data-password-toggle]')) {
      const input = document.getElementById(toggle.dataset.passwordToggle);
      toggle.addEventListener('click', () => {
        const visible = toggle.getAttribute('aria-pressed') === 'true';
        input.type = visible ? 'password' : 'text';
        toggle.textContent = visible ? 'Show' : 'Hide';
        toggle.setAttribute('aria-pressed', String(!visible));
      });
    }
  }

  const sessionChannel = typeof BroadcastChannel === 'function' ? new BroadcastChannel('bds-password-session') : null;
  const shareSignOut = () => sessionChannel?.postMessage('password-changed');
  function onPasswordChanged(callback) {
    sessionChannel?.addEventListener('message', event => {
      if (event.data === 'password-changed') callback();
    });
  }

  window.BDSPasswordAuth = Object.freeze({
    validate, strengthMessage, recoveryMessage, recover, verifyRecovery, reauthenticate,
    updatePassword, revoke, localSignOut, toggleVisibility, shareSignOut, onPasswordChanged
  });
})();

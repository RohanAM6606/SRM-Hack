const params = new URLSearchParams(window.location.search);
const requestedMode = params.get("mode");
const defaultView = requestedMode === "organizer" ? "organizer" : "participant";

const tabs = [...document.querySelectorAll('.auth-tab')];
const panels = [...document.querySelectorAll('.auth-tab-panel')];

function setTab(name) {
  tabs.forEach(tab => tab.classList.toggle('active', tab.dataset.authTab === name));
  panels.forEach(panel => panel.classList.toggle('active', panel.dataset.authPanel === name));
}

tabs.forEach(tab => tab.addEventListener('click', () => setTab(tab.dataset.authTab)));
setTab(defaultView);

function setMessage(targetId, text, isError = false) {
  const node = document.getElementById(targetId);
  if (!node) return;
  node.textContent = text;
  node.classList.toggle('error', isError);
}

async function handleFetchJson(url, options, messageId) {
  const response = await fetch(url, options);
  const body = await response.json().catch(() => ({}));
  if (!response.ok) {
    throw new Error(body.message || body.error || 'Request failed.');
  }
  return body;
}

document.getElementById('participantLoginForm').addEventListener('submit', async event => {
  event.preventDefault();
  const form = event.currentTarget;
  const payload = Object.fromEntries(new FormData(form).entries());
  setMessage('participantLoginMessage', 'Signing in…');
  try {
    const result = await handleFetchJson('/api/v1/auth/login', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ ...payload, expectedRole: 'PARTICIPANT' })
    }, 'participantLoginMessage');
    setMessage('participantLoginMessage', result.message || 'Signed in. Redirecting…');
    window.location.href = '/dashboard.html';
  } catch (error) {
    setMessage('participantLoginMessage', error.message || 'Could not sign in.', true);
  }
});

document.getElementById('participantRegisterForm').addEventListener('submit', async event => {
  event.preventDefault();
  const form = event.currentTarget;
  const payload = Object.fromEntries(new FormData(form).entries());
  setMessage('participantRegisterMessage', 'Creating your team account…');
  try {
    const result = await handleFetchJson('/api/v1/auth/register', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload)
    }, 'participantRegisterMessage');
    setMessage('participantRegisterMessage', result.message || 'Account created. Redirecting…');
    window.location.href = '/dashboard.html';
  } catch (error) {
    setMessage('participantRegisterMessage', error.message || 'Could not create account.', true);
  }
});

document.getElementById('organizerLoginForm').addEventListener('submit', async event => {
  event.preventDefault();
  const form = event.currentTarget;
  const payload = Object.fromEntries(new FormData(form).entries());
  setMessage('organizerLoginMessage', 'Signing in…');
  try {
    const result = await handleFetchJson('/api/v1/auth/login', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ ...payload, expectedRole: 'ORGANIZER' })
    }, 'organizerLoginMessage');
    setMessage('organizerLoginMessage', result.message || 'Organizer signed in.');
    window.location.href = '/admin.html';
  } catch (error) {
    setMessage('organizerLoginMessage', error.message || 'Organizer sign-in failed.', true);
  }
});

'use strict';

const DEFAULT_API_BASE = 'https://my-learning-hub-steel.vercel.app';

const statusDot = document.getElementById('statusDot');
const setupView = document.getElementById('setupView');
const connectedView = document.getElementById('connectedView');
const tokenInput = document.getElementById('tokenInput');
const apiUrlInput = document.getElementById('apiUrlInput');
const setupError = document.getElementById('setupError');
const connectBtn = document.getElementById('connectBtn');
const handleText = document.getElementById('handleText');
const lastSyncText = document.getElementById('lastSyncText');
const lastVideoRow = document.getElementById('lastVideoRow');
const lastTitleText = document.getElementById('lastTitleText');
const classBadge = document.getElementById('classBadge');
const catBadge = document.getElementById('catBadge');
const runtimeError = document.getElementById('runtimeError');
const openMonitorLink = document.getElementById('openMonitorLink');
const disconnectBtn = document.getElementById('disconnectBtn');

function formatRelTime(iso) {
  if (!iso) return 'Waiting...';
  const diffSec = Math.max(0, Math.floor((Date.now() - Date.parse(iso)) / 1000));
  if (Number.isNaN(diffSec)) return '—';
  if (diffSec < 10) return 'Just now';
  if (diffSec < 60) return `${diffSec}s ago`;
  const min = Math.floor(diffSec / 60);
  if (min < 60) return `${min}m ago`;
  const hr = Math.floor(min / 60);
  return `${hr}h ago`;
}

async function render() {
  const data = await chrome.storage.local.get([
    'apiBaseUrl',
    'extToken',
    'connectedHandle',
    'lastSyncedAt',
    'lastTitle',
    'lastClassification',
    'lastCategoryName',
    'lastError',
  ]);

  const base = data.apiBaseUrl || DEFAULT_API_BASE;
  apiUrlInput.value = base;
  openMonitorLink.href = `${base.replace(/\/+$/, '')}/u/${encodeURIComponent(data.connectedHandle || '')}`;
  if (!data.connectedHandle) {
    openMonitorLink.href = `${base.replace(/\/+$/, '')}/monitor`;
  }

  if (data.extToken && data.connectedHandle) {
    setupView.classList.add('hidden');
    connectedView.classList.remove('hidden');
    statusDot.classList.add('connected');
    handleText.textContent = `@${data.connectedHandle}`;
    lastSyncText.textContent = formatRelTime(data.lastSyncedAt);

    if (data.lastTitle) {
      lastVideoRow.classList.remove('hidden');
      lastTitleText.textContent = data.lastTitle;
      const cls =
        data.lastClassification === 'study' ||
        data.lastClassification === 'shorts' ||
        data.lastClassification === 'entertainment'
          ? data.lastClassification
          : 'entertainment';
      classBadge.className = `badge ${cls}`;
      classBadge.textContent = cls === 'shorts' ? 'Short' : cls === 'study' ? 'Study' : 'Entertainment';
      catBadge.textContent = data.lastCategoryName || '';
    } else {
      lastVideoRow.classList.add('hidden');
    }

    if (data.lastError) {
      runtimeError.textContent = data.lastError;
      runtimeError.classList.remove('hidden');
    } else {
      runtimeError.classList.add('hidden');
    }
  } else {
    connectedView.classList.add('hidden');
    setupView.classList.remove('hidden');
    statusDot.classList.remove('connected');
  }
}

connectBtn.addEventListener('click', () => {
  setupError.classList.add('hidden');
  const extToken = tokenInput.value.trim();
  const apiBaseUrl = apiUrlInput.value.trim() || DEFAULT_API_BASE;
  if (!extToken) {
    setupError.textContent = 'Please paste your Sync Token from /monitor.';
    setupError.classList.remove('hidden');
    return;
  }

  connectBtn.disabled = true;
  connectBtn.textContent = 'Verifying...';

  chrome.runtime.sendMessage(
    { type: 'VERIFY_AND_SAVE', extToken, apiBaseUrl },
    (resp) => {
      connectBtn.disabled = false;
      connectBtn.textContent = 'Connect & Verify';
      if (chrome.runtime.lastError || !resp?.ok) {
        setupError.textContent =
          resp?.error || chrome.runtime.lastError?.message || 'Unable to verify token.';
        setupError.classList.remove('hidden');
        return;
      }
      tokenInput.value = '';
      void render();
    }
  );
});

disconnectBtn.addEventListener('click', () => {
  chrome.runtime.sendMessage({ type: 'DISCONNECT' }, () => {
    void render();
  });
});

void render();

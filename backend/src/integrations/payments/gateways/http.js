'use strict';
/**
 * Backend-only HTTP helper for real gateway adapters: HTTPS enforced in production mode, hard timeout,
 * JSON in/out, and errors classified for the payment lifecycle. Credentials never appear in thrown messages.
 */
const env = require('../../../config/env');
const { ProviderError } = require('./errors');

async function requestJson(url, { method = 'POST', body, headers = {}, mode = 'test', timeoutMs = env.PAYMENT_HTTP_TIMEOUT_MS, stateChanging = true } = {}) {
  const u = new URL(url);
  if ((mode === 'production' || env.isProd) && u.protocol !== 'https:') throw new ProviderError('config', 'gateway URL must use HTTPS');
  let res;
  try {
    res = await fetch(u, {
      method, signal: AbortSignal.timeout(timeoutMs), redirect: 'error',
      headers: { accept: 'application/json', ...(body !== undefined ? { 'content-type': 'application/json' } : {}), ...headers },
      body: body !== undefined ? JSON.stringify(body) : undefined,
    });
  } catch (err) {
    const isTimeout = err && (err.name === 'TimeoutError' || err.name === 'AbortError');
    // A state-changing request may have reached the bank before the connection failed → outcome unknown.
    throw new ProviderError(isTimeout ? 'timeout' : 'network', isTimeout ? 'gateway timeout' : 'gateway unreachable', { uncertain: stateChanging });
  }
  let data = null;
  try { data = await res.json(); } catch { throw new ProviderError('invalid_response', `gateway answered HTTP ${res.status} without JSON`, { uncertain: stateChanging && res.status >= 500 }); }
  if (res.status === 401 || res.status === 403) throw new ProviderError('auth', 'gateway rejected the credentials');
  if (res.status >= 500) throw new ProviderError('invalid_response', `gateway error HTTP ${res.status}`, { uncertain: stateChanging });
  return { status: res.status, data };
}

module.exports = { requestJson };

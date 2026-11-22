'use strict';
/**
 * Errors raised by gateway adapters. `uncertain` means the bank MAY have acted (timeout / connection lost
 * after sending): callers must never treat it as success or failure — the payment goes to "processing" and
 * is resolved later by server-side verification.
 */
class ProviderError extends Error {
  /** kind: timeout | network | rejected | auth | invalid_response | not_implemented | config */
  constructor(kind, message, { uncertain = false, code } = {}) {
    super(message);
    this.kind = kind; this.uncertain = uncertain; this.providerCode = code;
  }
}
const timeout = (what) => new ProviderError('timeout', `${what}: no answer from the payment gateway in time`, { uncertain: true });
const notImplemented = (gateway) => new ProviderError('not_implemented',
  `${gateway}: the adapter is waiting for the bank's official API specification and has not been implemented`);

module.exports = { ProviderError, timeout, notImplemented };

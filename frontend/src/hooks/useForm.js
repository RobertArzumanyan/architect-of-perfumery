/** Tiny form state + zod validation (ADR-002). Errors are i18n keys from zod issue codes or server details. */
import { useCallback, useEffect, useState } from 'react';

export function useForm(schema, initial) {
  const [values, setValues] = useState(initial);
  const [errors, setErrors] = useState({});
  const [submitting, setSubmitting] = useState(false);

  const set = (name, value) => { setValues((v) => ({ ...v, [name]: value })); setErrors((e) => ({ ...e, [name]: undefined })); };
  const bind = (name) => ({
    name, value: values[name] ?? '', error: errors[name],
    onChange: (e) => set(name, e && e.target ? (e.target.type === 'checkbox' ? e.target.checked : e.target.value) : e),
  });
  const applyServerErrors = (err) => {
    if (err && err.code === 'VALIDATION_FAILED' && Array.isArray(err.details)) {
      setErrors(Object.fromEntries(err.details.map((d) => [d.path, `validation.${d.code}`])));
      return true;
    }
    return false;
  };
  const handleSubmit = (onValid) => async (e) => {
    if (e) e.preventDefault();
    const r = schema.safeParse(values);
    if (!r.success) {
      setErrors(Object.fromEntries(r.error.issues.map((i) => [i.path.join('.'), i.message.startsWith('validation.') ? i.message : `validation.${i.code}`])));
      return;
    }
    setSubmitting(true);
    try { await onValid(r.data); } finally { setSubmitting(false); }
  };
  /** Fills only the fields that are still empty (never overwrites what the visitor typed). */
  const prefill = useCallback((data) => setValues((v) => {
    const next = { ...v };
    for (const [k, val] of Object.entries(data)) if ((next[k] === '' || next[k] == null) && val) next[k] = val;
    return next;
  }), []);
  return { values, errors, set, bind, prefill, handleSubmit, submitting, setErrors, applyServerErrors, reset: () => setValues(initial) };
}

/**
 * Prefills contact fields from the signed-in user. The session loads asynchronously, so a form mounted
 * before /auth/me resolves would otherwise keep empty values for a logged-in customer.
 */
export function useUserPrefill(form, user, { email = true } = {}) {
  const { prefill } = form;
  useEffect(() => {
    if (!user) return;
    prefill({ firstName: user.firstName, lastName: user.lastName, phone: user.phone, ...(email ? { email: user.email } : {}) });
  }, [user, prefill, email]);
}

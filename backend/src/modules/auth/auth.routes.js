'use strict';
const v = require('./auth.validators');
const c = require('./auth.controller');
const limits = require('../../middleware/rateLimit');
const { createModuleRouter } = require('../../utils/route');

const api = createModuleRouter('Auth', { mountPath: '/auth' });
const { z } = api;
const Session = z.object({ user: z.any(), csrfToken: z.string(), token: z.string().optional().describe('Only for X-Client: mobile') });

api.post('/register', { summary: 'Create a customer account and sign in', body: v.register, response: Session, middleware: limits.auth }, c.register);
api.post('/login', { summary: 'Sign in (web: cookie; mobile: bearer token)', body: v.login, response: Session, status: 200, middleware: limits.auth }, c.login);
api.post('/logout', { summary: 'Sign out (revokes the session)', status: 204 }, c.logout);
api.get('/me', { summary: 'Current user, permissions and CSRF token (null user when anonymous)', auth: 'optional' }, c.me);
api.post('/forgot-password', { summary: 'Email a password reset link (always 204, no account enumeration)', body: v.forgotPassword, status: 204, middleware: limits.auth }, c.forgotPassword);
api.post('/reset-password', { summary: 'Set a new password with a reset token; signs out all sessions', body: v.resetPassword, status: 204, middleware: limits.auth }, c.resetPassword);
api.post('/verify-email', { summary: 'Confirm the e-mail address with the link from the verification e-mail', body: z.object({ token: z.string().min(20).max(200) }), status: 200, middleware: limits.auth }, c.verifyEmail);
api.post('/resend-verification', { summary: 'Send a new verification e-mail to the signed-in user (once a minute)', auth: 'user', status: 200, middleware: limits.auth }, c.resendVerification);
api.post('/accept-invite', { summary: 'Accept an admin invitation (A5) and sign in', body: v.acceptInvite, response: Session, status: 200, middleware: limits.auth }, c.acceptInvite);

module.exports = api.router;

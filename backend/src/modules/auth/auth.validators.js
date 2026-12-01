'use strict';
const { z } = require('zod');

const email = z.string().trim().toLowerCase().email().max(254);
const password = z.string().min(8).max(200); // effective minimum comes from business rule D19

module.exports = {
  register: z.object({
    email,
    password,
    firstName: z.string().trim().min(1).max(100),
    lastName: z.string().trim().min(1).max(100),
    phone: z.string().trim().max(40).optional(),
    locale: z.enum(['en', 'hy', 'ru']).optional(),
  }),
  login: z.object({ email, password: z.string().min(1).max(200) }),
  forgotPassword: z.object({ email }),
  resetPassword: z.object({ token: z.string().min(20).max(200), password }),
  acceptInvite: z.object({
    token: z.string().min(20).max(200), password,
    firstName: z.string().trim().min(1).max(100), lastName: z.string().trim().min(1).max(100),
  }),
};

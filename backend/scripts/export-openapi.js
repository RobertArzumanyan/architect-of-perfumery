#!/usr/bin/env node
'use strict';
/** Writes docs/api/openapi.json from the live route registry (ADR-001 §3). */
process.env.DATABASE_URL = process.env.DATABASE_URL || 'postgres://unused/unused';
const fs = require('fs');
const path = require('path');
const env = require('../src/config/env');
require('../src/app').createApp(); // registers every route
const doc = require('../src/docs/openapi').generate(env);
const out = path.resolve(__dirname, '../../docs/api/openapi.json');
fs.writeFileSync(out, JSON.stringify(doc, null, 2));
console.log(`✓ ${out} (${Object.keys(doc.paths).length} paths)`);

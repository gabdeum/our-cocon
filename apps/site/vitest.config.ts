import { defineProject } from 'vitest/config';

// Spec 090: the website's build (node) and its page scripts (jsdom, per file).
export default defineProject({ test: { name: 'site', environment: 'node', testTimeout: 20_000 } });

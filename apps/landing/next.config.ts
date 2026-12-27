import type { NextConfig } from 'next';

import { cspReportOnlyHeaders, GOOGLE_ANALYTICS } from '../cspReportOnly.js';

const nextConfig: NextConfig = {
  // `next dev` non deve scrivere AGENTS.md: le regole del progetto stanno in CLAUDE.md e .claude/rules/.
  agentRules: false,
  experimental: { agentUpgrade: false },
  poweredByHeader: false,

  headers() {
    return Promise.resolve(cspReportOnlyHeaders(GOOGLE_ANALYTICS));
  },
};

export default nextConfig;

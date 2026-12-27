import type { NextConfig } from 'next';

import { cspReportOnlyHeaders } from '../cspReportOnly.js';

const nextConfig: NextConfig = {
  // `next dev` non deve scrivere AGENTS.md: le regole del progetto stanno in CLAUDE.md e .claude/rules/.
  agentRules: false,
  experimental: { agentUpgrade: false },
  poweredByHeader: false,

  headers() {
    return Promise.resolve(cspReportOnlyHeaders({ frame: 'https://documenti.tenpennynovels.com' }));
  },
};

export default nextConfig;

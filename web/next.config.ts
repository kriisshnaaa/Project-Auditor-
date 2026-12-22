import type { NextConfig } from 'next';
import {resolve} from 'node:path';
const nextConfig: NextConfig = { transpilePackages: ['@auditor/shared'], poweredByHeader: false, devIndicators: false, output: 'standalone', outputFileTracingRoot: resolve(process.cwd(),'..') };
export default nextConfig;

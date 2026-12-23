import type { NextConfig } from 'next';
import {resolve} from 'node:path';
import {applicationHeaders} from './lib/responseHeaders';
const nextConfig: NextConfig = { transpilePackages: ['@auditor/shared'], poweredByHeader: false, devIndicators: false, output: 'standalone', outputFileTracingRoot: resolve(process.cwd(),'..'), headers:async()=>applicationHeaders() };
export default nextConfig;

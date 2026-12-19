import type { NextConfig } from 'next';
const nextConfig: NextConfig = { transpilePackages: ['@auditor/shared'], poweredByHeader: false, devIndicators: false };
export default nextConfig;

import type { NextConfig } from "next";
import { MAX_REQUEST_BODY_BYTES } from "./lib/upload-limits";

const nextConfig: NextConfig = {
  experimental: {
    // proxy.ts runs on every /api/* request, so Next.js buffers each request
    // body in memory, by default only up to 10 MB. Bodies beyond the buffer
    // are silently truncated, which made req.formData() throw (HTTP 500) for
    // any upload over 10 MB. Size the buffer to the largest legitimate body
    // (a full 5 × 10 MB chat upload batch) so the routes' own per-file limit
    // checks run and return clear errors.
    proxyClientMaxBodySize: MAX_REQUEST_BODY_BYTES,
  },
};

export default nextConfig;

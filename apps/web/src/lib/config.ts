/** Public runtime configuration for the web app. */
export const config = {
  apiBaseUrl: (process.env.NEXT_PUBLIC_API_BASE_URL ?? 'http://localhost:4000/api').replace(/\/+$/, ''),
  dealershipName: 'Demo Motors',
  dealershipLocation: 'Pune, Maharashtra',
} as const;

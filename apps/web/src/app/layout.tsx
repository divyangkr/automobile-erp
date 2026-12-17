import type { Metadata, Viewport } from 'next';
import type { ReactNode } from 'react';
import { AuthGate } from '@/components/auth/AuthGate';
import { ConfirmProvider } from '@/components/ui/ConfirmDialog';
import { AuthProvider } from '@/lib/auth/AuthProvider';
import { config } from '@/lib/config';
import './globals.css';

export const metadata: Metadata = {
  title: {
    default: `${config.dealershipName} ERP`,
    template: `%s · ${config.dealershipName} ERP`,
  },
  description: 'Dealer management ERP for a manufacturer-authorised new car dealership.',
};

export const viewport: Viewport = {
  width: 'device-width',
  initialScale: 1,
};

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en-IN">
      <body>
        <AuthProvider>
          <ConfirmProvider>
            <AuthGate>{children}</AuthGate>
          </ConfirmProvider>
        </AuthProvider>
      </body>
    </html>
  );
}

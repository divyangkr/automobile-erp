'use client';

import type { ReactNode } from 'react';
import { ChatLauncher } from '@/components/chat/ChatLauncher';
import { usePhone } from '@/lib/hooks/usePhone';
import { BottomBar } from './BottomBar';
import { Sidebar } from './Sidebar';
import { TopBar } from './TopBar';
import styles from './AppShell.module.css';

/** Overall page frame. Wide screens: the sections in a sidebar on the left, a slim top bar and the page to its right. Narrower: the sections in the top bar (phones: at the bottom). */
export function AppShell({ children }: { children: ReactNode }) {
  const phone = usePhone();
  return (
    <div className={styles.shell}>
      <a href="#main-content" className={styles.skipLink}>
        Skip to content
      </a>
      <Sidebar />
      <TopBar />
      <main id="main-content" className={styles.content}>
        {children}
      </main>
      {phone && <BottomBar />}
      {!phone && <ChatLauncher />}
    </div>
  );
}

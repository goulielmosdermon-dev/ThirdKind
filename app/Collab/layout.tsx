import { CollabNav } from './CollabNav';
import { CollabFrame } from './CollabFrame';

import type { Metadata } from 'next';
import type { ReactNode } from 'react';

export const metadata: Metadata = {
  title: 'ThirdKind — Collaborations',
  robots: { index: false, follow: false },
};

export default function CollabLayout({ children }: { children: ReactNode }) {
  return <CollabFrame navigation={<CollabNav />}>{children}</CollabFrame>;
}

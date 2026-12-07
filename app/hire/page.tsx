import type { Metadata } from 'next';

import { FilmPlayer } from '@/components/sheet/FilmPlayer';

const VIMEO_ID = '1212308055';

export const metadata: Metadata = {
  title: 'Hire',
  robots: { index: false, follow: false },
};

export default function HirePage() {
  return (
    <main className="box-border flex h-dvh items-center justify-center bg-white p-[5rem]">
      <FilmPlayer
        vimeoId={VIMEO_ID}
        title="Selected work"
        className="aspect-video w-[min(100%,calc((100dvh-10rem)*16/9))]"
      />
    </main>
  );
}

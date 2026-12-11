import type { Metadata } from 'next';

import { HeaderTrail } from '@/components/canvas/HeaderTrail';
import { getSiteContent } from '@/lib/content/queries';

export const metadata: Metadata = {
  title: 'Header trail · Third Kind',
  robots: { index: false, follow: false },
};

export default async function HeaderTrailPage() {
  const content = await getSiteContent();
  const images = content.projects.map((project) => {
    const sameName = project.client.trim() === project.title.trim();
    return {
      ...project.thumbnail,
      title: project.title,
      label: sameName ? project.title : `${project.client} ${project.title}`,
      alt: project.thumbnail.alt || project.title,
    };
  });

  return <HeaderTrail images={images} />;
}

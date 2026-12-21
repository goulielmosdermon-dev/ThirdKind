import type { Company } from '../Collab/companies';
import type { Part } from './PartsSlider';

export const parts: Part[] = [
  {
    title: 'Pure storytelling',
    body: 'Films with characters and a plot, where Dyania’s work shapes the story without taking it over.',
    image: {
      src: '/dyania/parts/pure-storytelling.webp',
      w: 2000,
      h: 1350,
      alt: 'A baby’s foot with a hospital name band',
    },
  },
  {
    title: 'Proof',
    body: 'Testimonials from patients and doctors. Real people talking about what it means when a patient gets the right care sooner.',
    image: {
      src: '/dyania/parts/proof.webp',
      w: 2000,
      h: 1500,
      alt: 'A doctor in a white coat smiles in his office',
    },
  },
  {
    title: 'Technology',
    body: 'Stories for people who want to know how Dyania reads millions of medical records, and what it finds there.',
    image: {
      src: '/dyania/parts/technology.webp',
      w: 2000,
      h: 1125,
      alt: 'A Dyania screen showing a patient’s clinical note and risk estimate',
    },
  },
  {
    title: 'Leadership',
    body: 'Stories about the team behind Dyania and why they built it.',
    image: {
      src: '/dyania/parts/leadership.webp',
      w: 2000,
      h: 1500,
      alt: 'A woman speaks to camera in an interview setup',
    },
  },
  {
    title: 'Partnerships',
    body: 'Every new partnership and agreement, like the one with NVIDIA, announced with a film people actually watch, not just a press release.',
    image: {
      src: '/dyania/parts/partnerships.webp',
      w: 2000,
      h: 2000,
      alt: 'NVIDIA logo',
    },
  },
];

// The WHY, one short sentence at a time.
export const whySentences = [
  'Dyania’s communication has huge room to grow. In many ways, it hasn’t started yet.',
  'That matters now. Dyania is raising more money, and AI in healthcare gets more crowded by the second.',
  'Everyone claims accuracy, scale and safety. Very few make you feel something.',
  'In healthcare, a human-first approach isn’t optional. Behind every record Dyania reads, there is a patient.',
  'What Dyania does is hard to explain in one sentence. The right people need to hear about it in the right way.',
  'One body of work can open a conference, run across every social profile and announce every new partnership.',
  'It can go straight to the health systems Dyania wants to win over.',
  'It can be used in all sorts of ways, and it lasts forever.',
];

export const company: Company = {
  id: 'dyania',
  name: 'Dyania',
  plainProposal: true,
  proposalHeading:
    'Dyania needs a way of telling its story. We’d start __by dividing its communication into five parts.__',
  quote: [],
  proposalImage: {
    src: '/dyania/proposal.webp',
    alt: 'Saudi Commission for Health Specialties, Hope Lives On',
    w: 3840,
    h: 2012,
  },
  observations: [],
  referencesHeading: 'Not another corporate health video',
  referencesIntro:
    'You know the one. Soft piano. A doctor nodding at a tablet. A glowing brain made of dots. We’d sooner walk into an MRI with our keys in our pocket than make it. You don’t want sameness. You want to stand out, with work that builds trust and feels real.',
  // Shown as a two-row strip in page.tsx rather than CompanyPage's grid.
  references: [],
};

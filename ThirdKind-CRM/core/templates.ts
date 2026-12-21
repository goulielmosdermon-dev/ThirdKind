import type { Contact, Step } from './types';

export const DEFAULT_ACCOUNT = 'goulielmos@thirdkindcreative.com';
export const ACCOUNTS = [DEFAULT_ACCOUNT, 'goulielmosdermon@gmail.com'];

export const LETTER_SUBJECT = 'did you get my letter?';

/** The letters sequence, word for word. Nothing may be added, not a signature. */
export const LETTER_BODIES = {
  email1: `Hi [Name]

Was wondering if my letter reached you, was in a red envelope.`,
  email2: `Following up on this. Thanks!`,
  email3: `Please let me know [Name]

Thank you`,
  images: `Hi [Name], below is the letter itself for your consideration, very curious to hear your thoughts.`,
} as const;

export type LetterStep = keyof typeof LETTER_BODIES;
export const LETTER_STEPS: LetterStep[] = [
  'email1',
  'email2',
  'email3',
  'images',
];

export const STEP_NAMES: Record<Step, string> = {
  email1: 'Email 1',
  email2: 'Email 2',
  email3: 'Email 3',
  images: 'Letter images',
  kind: 'Kind email',
  custom: 'Email',
};

/** The name used in a greeting: what was set by hand, or the first name. */
export function greetingName(
  contact: Pick<Contact, 'greeting' | 'name'>,
): string {
  const set = contact.greeting.trim();
  if (set) return set;
  // Two people on one row need a greeting written for both.
  if (/[,&/]|\band\b/i.test(contact.name)) return '';
  return contact.name.trim().split(/\s+/)[0] ?? '';
}

export function letterBody(step: LetterStep, name: string): string {
  return LETTER_BODIES[step].replaceAll('[Name]', () => name);
}

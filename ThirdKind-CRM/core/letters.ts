import { greetingName } from './templates';

import type { Contact, Letter, LetterItem } from './types';

/** A letter to nobody in particular is a template. Approving it writes the rest. */
export const isTemplate = (letter: Pick<Letter, 'contact_id'>) =>
  !letter.contact_id;

const GAP = '(?:\\s|&nbsp;)';
const FIELD = new RegExp(
  `\\{${GAP}*(first${GAP}+name|name|company)${GAP}*\\}`,
  'gi',
);

const escape = (text: string) =>
  text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

/** What is unknown stays in braces, to be filled in by hand. */
export function fillLetter(
  body: string,
  contact: Pick<Contact, 'name' | 'company' | 'greeting'>,
): string {
  return body.replace(FIELD, (_, field: string) => {
    const key = field.toLowerCase();
    if (key === 'name') return escape(contact.name.trim()) || '{Name}';
    if (key === 'company') return escape(contact.company.trim()) || '{Company}';
    return escape(greetingName(contact)) || '{First name}';
  });
}

/** Anything still in braces. */
export function blanksIn(body: string): string[] {
  return [
    ...new Set(
      (body.match(/\{[^{}<>]{1,40}\}/g) ?? []).map((one) =>
        one.replace(/&nbsp;/g, ' '),
      ),
    ),
  ];
}

/** A letter as listed: without its words. */
export function letterItem(letter: Letter): LetterItem {
  const { id, title, contact_id, list_id, version } = letter;
  return {
    id,
    title,
    contact_id,
    list_id,
    template_id: letter.template_id ?? null,
    version,
    edited: !isTemplate(letter) && letter.body !== letter.written,
    blank: !isTemplate(letter) && blanksIn(letter.body).length > 0,
  };
}

export const personLabel = (person: Pick<Contact, 'name' | 'company'>) =>
  [person.name, person.company].filter(Boolean).join(', ');

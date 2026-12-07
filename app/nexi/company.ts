import { vivaReferences, type Company, type Story } from '../Collab/companies';

const XPAY = 'https://www.nexi.gr/el/xpay/ecommerce-platform/';

/**
 * The three VIVA films, retold for Nexi XPay: the same people and feeling,
 * but each payment now happens online, through Click to Pay, Pay-by-Link
 * and an e-shop's checkout.
 */
const stories: Story[] = [
  {
    title: 'Sleep Tight',
    tag: 'Click to Pay',
    tagHref: XPAY,
    paragraphs: [
      'A family trip, seen through the eyes of a young girl slowly falling asleep in the back seat. From her POV we watch her mother plan the road ahead on her phone: the room by the sea, tomorrow’s ferry tickets, a birthday present for grandma. One tap each, no card typed out, never a reason to look away from the road or from her.',
      'The whole emotional weight of the film sits in that: it’s seen through her comfortable eyes. Soft, safe, familiar. The film ends with her tucked into bed in the room by the sea, exactly as it was booked.',
    ],
  },
  {
    title: 'The Taxi Driver',
    tag: 'Pay-by-Link',
    tagHref: XPAY,
    paragraphs: [
      'A man gets into a taxi. It’s pouring rain outside, moody but atmospheric. The driver says hello, the man replies, they start talking. The driver starts telling his story.',
      '“I grew up in the Peloponnese. 1955 was the year I was born, a decade after the war. I saw my father die right in front of my own eyes. I used to walk barefoot to school and back. Tough life, tough life… Then I came to Athens, made a life of my own, married the woman of my dreams, had the kids of my dreams, heck, bought the car of my dreams. I never complained. Driving a taxi is not as easy as you might think… There are good times and bad times. You stay at the wheel and you keep going, that’s all you can do… isn’t it? Keep going, keep driving, keep living.”',
      'The taxi stops. “We’re here.” The man pats his pockets: no wallet. The driver just smiles and sends a link to his phone. The man opens it and pays with one click. “You’re doing great, Stelios. Keep living, I’ll do the same…”',
      'They both smile. The man steps out and walks away. The driver turns the music up and drives off.',
    ],
  },
  {
    title: 'The Order',
    tag: 'XPay checkout',
    tagHref: XPAY,
    paragraphs: [
      'This is the story of a ceramicist in a small Athens workshop who has the best day her e-shop has ever had. The whole film is a fast-paced montage: wheel, kiln, packing tape, and the ping of a new order. Lyon, Thessaloniki, Toronto. Apple Pay, Google Pay, Click to Pay, each one landing while her hands are still covered in clay.',
      'On the last order of the night there is a note at checkout: “Bought one for my mother. She cried. Make more.” She reads it twice, switches off the lights and cycles home with a smile on her face. The money is in her account by morning.',
    ],
  },
];

export const company: Company = {
  id: 'nexi',
  name: 'Nexi XPay',
  quote: ['ThirdKind proposes three films about what happens after you pay.'],
  observations: [],
  stories,
  references: vivaReferences,
};

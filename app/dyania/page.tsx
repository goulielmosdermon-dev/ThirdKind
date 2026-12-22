import Image from 'next/image';

import { CompanyPage } from '../Collab/CompanyPage';
import { company, parts, whySentences } from './company';
import { PartsSlider } from './PartsSlider';
import { WhySection } from './WhySection';
import { ToneShift } from './ToneShift';
import { CursorTrail } from './CursorTrail';
import { HeadingUnderline } from './HeadingUnderline';
import { ResultGraph } from './ResultGraph';
import { SummaryList } from './SummaryList';
import { ReferenceStrip } from '../lifestyle/ReferenceStrip';
import btsImages from '../lifestyle/bts.json';
import references from './references.json';

// Everything above, in brief, ahead of the close.
const summary = [
  'Dyania needs a way of telling its story. We’d divide it into five parts: pure storytelling, proof, technology, leadership and partnerships.',
  'Now is the moment. Dyania is raising, and AI in healthcare is crowded and sounds the same.',
  'Human first. The patients, and the people behind Dyania, deserve to be seen.',
  'Not another corporate health video. Work that feels real and stands out.',
  'One body of work for conferences, social, partnerships and the health systems Dyania wants to win over, made to last.',
  'The result is a company that sells, reaches everyone it needs to, and has a presence that matches its product and technology.',
];

// Team portraits from dyaniahealth.com/about-us, leadership first, then
// advisors. 16 so the grid stays even: 8 across, 4 across on phones.
// (Helaine Catalano is left out to make 16.)
const people: [string, string][] = [
  ['eirini-schlosser', 'Eirini Schlosser'],
  ['matt-fates', 'Matt Fates'],
  ['jason-cannavale', 'Jason Cannavale'],
  ['weiqi-sun', 'Weiqi Sun'],
  ['daniel-kadin', 'Daniel Kadin'],
  ['olga-tasopoulou', 'Olga Tasopoulou'],
  ['katerina-karathanasopoulou', 'Katerina Karathanasopoulou'],
  ['joaquin-pujol', 'Joaquin Pujol'],
  ['stephanie-cicatiello', 'Stephanie Cicatiello'],
  ['cassandra-kosmidou', 'Cassandra Kosmidou'],
  ['lisheng-fu', 'Lisheng Fu'],
  ['tom-pike', 'Tom Pike'],
  ['dimitrios-iliopoulos', 'Dimitrios Iliopoulos'],
  ['allan-pantuck', 'Allan Pantuck'],
  ['john-chelico', 'John Chelico'],
  ['bill-theofilou', 'Bill Theofilou'],
];

export default function Page() {
  return (
    <>
      <CursorTrail />
      <HeadingUnderline />
      <CompanyPage
        company={company}
        afterProposal={<PartsSlider parts={parts} />}
        whySection={<WhySection id="dyania-why" sentences={whySentences} />}
        beforeReferences={
          <ToneShift className="collab-character" labelledBy="dyania-character">
            <div className="collab-section">
              <h2 id="dyania-character">The people</h2>
              <p className="collab-copy">
                Behind Dyania are clinicians, engineers, researchers and a
                founder who set out to save patients by reading what nobody has
                time to read. They deserve to be seen. This is also the best way
                to build trust.
              </p>
            </div>
            <div className="dyania-people-grid">
              {people.map(([file, name]) => (
                <Image
                  key={file}
                  className="block h-auto w-full"
                  src={`/dyania/people/${file}.webp`}
                  alt={name}
                  width={546}
                  height={860}
                  unoptimized
                />
              ))}
            </div>
          </ToneShift>
        }
        afterReferences={
          <>
            <section
              className="collab-reference-section dyania-references"
              aria-labelledby="dyania-references"
            >
              <h2 id="dyania-references">
                Not another
                <br />
                corporate health video
              </h2>
              <p className="collab-copy collab-reference-intro">
                {company.referencesIntro}
              </p>
            </section>
            <ReferenceStrip
              title="Not another corporate health video"
              images={references}
              lazy
            />
            <ToneShift
              className="dyania-closing"
              labelledBy="dyania-result"
              to="dark"
            >
              <section
                className="collab-section dyania-service dyania-result"
                aria-labelledby="dyania-result"
              >
                <h2 id="dyania-result">The result</h2>
                <p className="collab-copy">
                  The result is a company that sells, communicates effectively
                  to all the different people it needs to reach, and has a
                  presence that matches its product and technology.
                </p>
                <ResultGraph />
              </section>
              <div className="collab-section dyania-service">
                <h2 id="dyania-service">
                  <a
                    className="dyania-tk-link"
                    href="https://thirdkindcreative.com"
                    target="_blank"
                    rel="noopener noreferrer"
                  >
                    ThirdKind.
                    <span className="dyania-tk-visit" aria-hidden="true">
                      Visit site
                      <svg viewBox="0 0 12 12" fill="none">
                        <path
                          d="M3 9 9 3M4 3h5v5"
                          stroke="currentColor"
                          strokeWidth="1.4"
                          strokeLinecap="round"
                          strokeLinejoin="round"
                        />
                      </svg>
                    </span>
                  </a>
                </h2>
                <p className="collab-copy">
                  We help extraordinary companies communicate effectively to the
                  right audiences, in order to build trust, increase customer
                  lifetime value, customer conversion, and be top of mind in
                  their market.
                </p>
              </div>
              <ReferenceStrip
                title="Behind the scenes"
                images={btsImages}
                singleRow
                lazy
              />
              <section
                className="collab-section dyania-service dyania-sum-section"
                aria-labelledby="dyania-sum"
              >
                <h2 id="dyania-sum">
                  <span className="dyania-rough-underline">To sum up</span>
                </h2>
                <SummaryList points={summary} />
              </section>
            </ToneShift>
          </>
        }
      />
    </>
  );
}

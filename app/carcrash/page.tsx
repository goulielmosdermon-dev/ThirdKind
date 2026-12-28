import Image from 'next/image';

export const metadata = {
  title: 'Car Crash | Third Kind',
  description: 'Simulation brief for airbag deployment and a side impact.',
  robots: { index: false, follow: false },
};

const references = [
  { title: 'Airbag Front', clip: 'front' },
  { title: 'Airbag Side', clip: 'side' },
  {
    title: 'Crash Reference',
    src: '/HasScytalesCarSafety/references/Securite-Routiere_Onde-De-Choc.gif',
    alt: 'Overhead view of two cars colliding head-on',
  },
  {
    title: 'Current Scene Pre Sim',
    src: '/carcrash/pre-sim.png',
    alt: 'Blender preview with the grey vehicle facing the left side of the black car',
  },
] as const;

export default function CarCrashPage() {
  return (
    <main className="min-h-screen bg-[#1e1e1e] px-4 py-8 font-sans text-white sm:px-8 sm:py-12">
      <div className="mx-auto max-w-6xl">
        <div className="grid grid-cols-2 gap-x-3 gap-y-6 sm:gap-x-6 sm:gap-y-8">
          {references.map((item) => (
            <figure key={item.title}>
              {'clip' in item ? (
                <video
                  aria-label={item.title}
                  className="aspect-video w-full bg-black"
                  controls
                  playsInline
                  muted
                  loop
                  preload="metadata"
                  poster={`/carcrash/${item.clip}.jpg`}
                  src={`/carcrash/${item.clip}.mp4`}
                />
              ) : (
                <a
                  className="relative block aspect-video bg-black"
                  href={item.src}
                >
                  <Image
                    unoptimized
                    fill
                    className="object-contain"
                    src={item.src}
                    alt={item.alt}
                  />
                </a>
              )}
              <figcaption className="mt-2 text-sm sm:text-lg">
                {item.title}
              </figcaption>
            </figure>
          ))}
        </div>
        <section className="mt-10 grid gap-6 pb-10 md:grid-cols-[1fr_2fr]">
          <h1 className="font-sans text-2xl tracking-tight">
            Simulation brief
          </h1>
          <div className="max-w-prose space-y-6 text-lg leading-relaxed text-zinc-200">
            <div>
              <h2 className="mb-2 font-sans font-semibold text-white">
                Three shots
              </h2>
              <p className="mb-3">
                I’d love your help with three shots. I want to slow the moment
                of impact down enough to see how the airbags unfold as the cars
                make contact.
              </p>
              <ol className="list-decimal space-y-1 pl-6 marker:text-zinc-400">
                <li>
                  The driver’s front airbag deploying from the steering wheel.
                </li>
                <li>
                  The side curtain airbag unfolding from the roof lining over
                  the side window.
                </li>
                <li>
                  The front of the grey vehicle striking the left side of the
                  black car.
                </li>
              </ol>
              <p className="mt-3">
                For the collision, I’d like to keep the vehicle positions and
                impact angle from the Blender preview. The crash GIF is just a
                visual reference.
              </p>
            </div>
            <div>
              <h2 className="mb-2 font-sans font-semibold text-white">
                Timing
              </h2>
              <p>
                Each shot covers just 0.05 seconds (50 milliseconds) of real
                time. I kept the previews short to save render time, so the
                action looks much faster than I have in mind. Could you render
                enough frames for smooth playback in extreme slow motion? I’ll
                fine-tune the speed ramps in DaVinci Resolve.
              </p>
            </div>
            <div>
              <h2 className="mb-2 font-sans font-semibold text-white">
                Airbag motion
              </h2>
              <p>
                What I’d really like to see is the fabric unfolding and pulling
                tight as each airbag fills. I tried using shape keys and bones
                in Blender, but the fabric still looked stiff, and the cloth
                simulation took too long to run. I’d love to hear how you’d
                approach getting that movement to feel natural.
              </p>
              <p className="mt-3">
                My only concern is how the fabric will look up close. I’m
                planning close-ups of both airbags, and the meshes in your
                simulations look a little low-poly to me. How would you suggest
                getting the finer folds and creases to show as the bags inflate?
                Would I need to subdivide the meshes in Blender and sculpt in
                some of that detail, or could you build it into the simulation?
              </p>
            </div>
            <div>
              <h2 className="mb-2 font-sans font-semibold text-white">Glass</h2>
              <p>
                I’ll handle the glass shattering in a separate simulation, so it
                would help if you could keep the glass intact in your render.
              </p>
            </div>
            <div>
              <h2 className="mb-2 font-sans font-semibold text-white">
                Workflow and files
              </h2>
              <p>
                Could you walk me through how you usually work? What files would
                you need from me to get started? What file format do you need
                for the 3D models? What would you send back once the simulations
                are ready?
              </p>
              <p className="mt-3">
                For the front airbag, I could send you just the steering wheel
                model if that makes things easier. Would that give you enough to
                work with, or would you need more of the car interior?
              </p>
              <p className="mt-3">
                I’d like to move the camera, try different angles and reframe
                each shot in Blender without having to run the simulations
                again.
              </p>
            </div>
          </div>
        </section>
      </div>
    </main>
  );
}

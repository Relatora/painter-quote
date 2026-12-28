import { useState, type ReactNode } from 'react'
import { BRAND } from '../../shared/brand'
import { ButtonLink } from '../components/ui'
import { Bathroom } from './Bathroom'
import { PaintedWall } from './PaintedWall'
import { PAINTS } from './paint'
import './site.css'
import scope from './img/scope.webp'
import line from './img/line.webp'
import customer from './img/customer.webp'
import home from './img/home.webp'

const DEMO_VIDEO = 'https://youtu.be/YYbrPnLfbTI'

/**
 * The public website, at the front door of the app it describes.
 *
 * It says only what the app does today. There is no price, because there is no way to pay
 * yet, and no customer quotes, because there are no customers yet.
 */
export default function Site() {
  // The colour picked for the wall carries on into the room and the last section.
  const [paint, setPaint] = useState<string>(PAINTS[0].color)
  return (
    <div className="overflow-x-clip">
      <header className="pt-safe">
        <div className={`${WIDE} flex min-h-20 items-center justify-between gap-4`}>
          <span className="sign text-[1.375rem]">{BRAND}</span>
          <ButtonLink to="/quotes" variant="secondary">
            Open the app
          </ButtonLink>
        </div>
      </header>

      <main>
        <PaintedWall paint={paint} onPaint={setPaint}>
          <div>
            <p className="max-w-[36rem] text-[1.25rem] leading-snug sm:text-[1.375rem]">
              Photograph the job. {BRAND} looks for the caulking, patching and priming that painters
              forget to charge for, and you send the quote before you leave.
            </p>
            <ButtonLink to="/quotes" variant="primary" size="lg" className="mt-6 w-full sm:w-auto">
              Quote a job
            </ButtonLink>
          </div>
        </PaintedWall>

        <Bathroom paint={paint} />

        <section className="bg-plaster py-20 lg:py-28">
          <div className={WIDE}>
            <h2 className={`${HEADING} max-w-[16ch]`}>From photos to a quote they can open</h2>

            <div className="mt-14 grid items-center gap-x-16 gap-y-8 lg:grid-cols-[1fr_24rem]">
              <Step title="It lists the prep first">
                Each suggestion says what it saw and shows your rate beside it. Keep what’s right
                and untick the rest. Anything it isn’t sure of starts unticked.
              </Step>
              <Shot src={scope} width={780} height={1260} className="max-w-96" alt="A list headed Prep to charge for: patch and sand, re-caulk around the tub, spot prime the water stain. The uncertain one is unticked." />
            </div>

            <div className="mt-20 grid items-center gap-x-16 gap-y-8 lg:mt-28 lg:grid-cols-[1.7fr_1fr]">
              <Shot src={line} width={1400} height={973} className="lg:-ml-16" alt="A bathroom quote on a tablet. Three lines are covered in blue tape, and a number pad is open beside them." />
              <Step title="You settle every number">
                Blue tape covers any amount or price you haven’t agreed to. The quote can’t go out
                until the last piece is off.
              </Step>
            </div>

            <div className="mt-20 grid items-center gap-x-16 gap-y-8 lg:mt-28 lg:grid-cols-[1fr_30rem]">
              <Step title="They get a real quote">
                Text or email a link. Your customer sees your name, the price, the photos and every
                line of work, with buttons to call you or write back. They don’t need an account.
              </Step>
              <Shot src={customer} width={900} height={1112} alt="The page a customer opens: the painter's name and contact details, a price of $1,946.34, call and email buttons, and a photo of the room." />
            </div>
          </div>
        </section>

        <section className={`${WIDE} py-20 lg:py-28`}>
          <h2 className={`${HEADING} max-w-[18ch]`}>It never guesses your numbers</h2>
          <div className="mt-8 grid gap-x-16 gap-y-6 text-[1.25rem] leading-snug md:grid-cols-2">
            <p className="max-w-[34rem]">
              <strong>It doesn’t measure photos.</strong> A phone photo has no scale, so any square
              footage read from one is a guess. Pick a typical room size, or type in what you
              measured.
            </p>
            <p className="max-w-[34rem]">
              <strong>It doesn’t set prices.</strong> It starts with example rates and asks you
              about each one. Once you set a price, your next quote uses it.
            </p>
          </div>
        </section>

        <section className={`${WIDE} pb-20 lg:pb-28`}>
          <div className="border-t-3 border-ink pt-12 lg:pt-16">
            <h2 className={`${HEADING} max-w-[17ch]`}>The whole app, right in your browser</h2>
            <p className="mt-5 max-w-[38rem] text-[1.25rem] leading-snug">
              This website is the app. Open it on a phone, a tablet or a computer and your quotes
              are there. Add it to your home screen to open it like any other app.
            </p>
          </div>
          <Shot src={home} width={1400} height={973} className="mt-10" alt="The home screen on a tablet: a wall of job photos, each with its price, grouped by what to finish and who to hear from." />
          <dl className="mt-10 grid gap-x-12 gap-y-7 sm:grid-cols-2 lg:grid-cols-3">
            <Feature name="Room sizes">Choose a typical bathroom or bedroom and the painting lines fill in together.</Feature>
            <Feature name="Weak signal">If you lose signal while editing, your changes save when it comes back.</Feature>
            <Feature name="Tax and job minimum">Set them once. Every new quote uses them.</Feature>
            <Feature name="Who to chase">See what’s unfinished, who you’re waiting on, and who said yes.</Feature>
            <Feature name="Six currencies">US, Canadian, Australian and New Zealand dollars, pounds and euros.</Feature>
            <Feature name="Sun and evenings">Black on white for outdoors, with a dark mode for later.</Feature>
          </dl>
        </section>

        <section className="py-24 text-white transition-colors duration-700 lg:py-36" style={{ background: paint }}>
          <div className={WIDE}>
            <h2 className={`${HEADING} max-w-[15ch]`}>Send the next one from the driveway</h2>
            <div className="mt-8 flex flex-wrap items-center gap-x-8 gap-y-3">
              <ButtonLink to="/quotes" variant="secondary" size="lg" className="!border-white !bg-white !text-black">
                Quote a job
              </ButtonLink>
              <a href={DEMO_VIDEO} className="inline-flex min-h-11 items-center text-[1.0625rem] font-semibold underline underline-offset-4">
                Watch the demo (1:33)
              </a>
            </div>
          </div>
        </section>
      </main>

      <footer className={`${WIDE} pb-safe pt-8 text-[0.9375rem] text-body`}>
        <p>{BRAND}. The jobs, businesses and customers shown here are made up, and the photos are illustrations.</p>
      </footer>
    </div>
  )
}

const WIDE = 'mx-auto w-full max-w-[96rem] px-5 sm:px-8'
const HEADING = 'sign text-[clamp(2.125rem,5vw,4rem)]'

function Step({ title, children }: { title: string; children: ReactNode }) {
  return (
    <div className="max-w-[32rem]">
      <h3 className="sign text-[1.75rem] lg:text-[2.25rem]">{title}</h3>
      <p className="mt-3 text-[1.1875rem] leading-snug">{children}</p>
    </div>
  )
}

function Shot({ className = '', ...img }: { src: string; alt: string; width: number; height: number; className?: string }) {
  return (
    <img
      loading="lazy"
      {...img}
      className={`h-auto w-full max-w-none rounded-[var(--radius-sheet)] border border-line ${className}`}
    />
  )
}

function Feature({ name, children }: { name: string; children: ReactNode }) {
  return (
    <div>
      <dt className="text-[1.1875rem] font-bold">{name}</dt>
      <dd className="mt-1 max-w-[26rem] text-[1.0625rem] text-body">{children}</dd>
    </div>
  )
}

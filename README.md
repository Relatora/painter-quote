# Painter Quote

Photo and description to a professional painting quote in under a minute.

AI assisted estimating for residential painting contractors running 1 to 10 person
businesses. It owns exactly one workflow, job info to scope to price to quote, and does not
try to be a contractor management platform.

![The quote editor on an iPad: the quote on the left, a number pad settling one line on the right, and blue painter's tape over every price that isn't settled yet](docs/screenshots/tablet-line.png)

The screens here are from the running app in `DEMO_MODE=1`, so the AI step returns a sample
result. The photos are illustrated stand-ins, and the business and customers are made up.

## Watch it

<table>
<tr>
<td width="50%" valign="top"><a href="https://youtu.be/YYbrPnLfbTI"><img src="docs/videos/demo.jpg" alt="The demo video, 1 minute 33 seconds"></a><br><b>The demo</b> (1:33)<br>A bathroom job from photos to a finished quote, on a phone and an iPad.</td>
<td width="50%" valign="top"><a href="https://youtu.be/6K917kHWmXM"><img src="docs/videos/how-its-built.jpg" alt="The how it's built video, 2 minutes 9 seconds"></a><br><b>How it's built</b> (2:09)<br>Seven short stops through the code, with real excerpts and line numbers.</td>
</tr>
</table>

Both are on YouTube, or play them in order as a [playlist](https://www.youtube.com/playlist?list=PLD-DoxCDWq_g).
To watch offline, download the MP4s and `.srt` captions from the
[v0.6.0 release](https://github.com/Relatora/painter-quote/releases/tag/v0.6.0). They were recorded
on that version, so they don't show [dark mode or the currency setting](#light-dark-and-currency).

## The website

![The website: the headline has been masked in tape and painted over, and the letters are peeling off to leave crisp white type](docs/screenshots/site-wall.png)

The front page is the pitch, done the way a painter would do it. The headline is masked in blue
tape, a roller paints the wall over it, and the letters peel off to leave a crisp edge. Pick another
colour and it's repainted. Then scrolling walks you through a 3D bathroom, to the split caulk,
the ceiling stain and the nail holes. Tape comes off each one, and the quote goes up by what it was missing.

![A 3D bathroom with tape peeling off a split caulk line at the tub, above a running quote total](docs/screenshots/site-room.png)

The website and the app are one deployment: the site is at `/` and the painter's quotes are at
`/quotes`, in any browser on a phone, tablet or computer.

- **The total is real.** It uses the same pricing code and starting rates as the app.
- **The 3D code loads for the website only**, when the room is about to scroll into view. The app
  and the customer's quote never download it.
- **It works without 3D.** With reduced motion set, or no WebGL, the same prep is found by peeling
  tape off three photos.
- **Link previews are added for `/` alone**, so a quote texted to a homeowner never arrives under
  a sales pitch for painters.

## The idea: painter's tape

Blue tape means *not settled yet*. It covers every quantity and price the painter hasn't
agreed to, on the home screen, in the quote and on the number pad. Settling a line peels its
tape off. When the last piece is gone the button turns from **Finish 3 lines** to **Send
quote**, and not before.

That one rule does the work of a validation message, a progress bar and a review screen. The
server holds the same line: if a sent quote is edited back into an unfinished state, the
customer sees that it's being updated, never a half-priced offer.

## How it works

The painter is standing in the customer's house. Everything below is that one flow.

### 1. Photograph the job, and see what you'd forget to charge for

<table>
<tr>
<td valign="top"><img src="docs/screenshots/phone-quote.png" alt="A quote on a phone: photos, room size, and the work with taped prices" width="300"></td>
<td valign="top"><img src="docs/screenshots/phone-scope.png" alt="What we found: prep to charge for, each with a reason, and the uncertain ones left unticked" width="300"></td>
</tr>
</table>

This is the product. Painters lose money on prep they don't bill for: the split caulk line
at the tub, the water stain that will bleed through new paint, the nail holes by the towel
bar. Prep comes first in the list, each item with the reason it was flagged and the painter's
own rate beside it.

Only high-confidence findings start ticked. Anything the model is unsure about takes a
deliberate tap, and it says what it **could not** determine, such as whether a stain is an
active leak. Checking again later never adds the same work twice.

### 2. Pick a room, not a tape measure

<table>
<tr>
<td valign="top"><img src="docs/screenshots/phone-rooms.png" alt="Room sizes as small floor plans drawn to scale" width="300"></td>
<td valign="top">

Rooms are small floor plans drawn to scale, so the right one can be picked without reading.
Wall, ceiling and trim sizes fill in the painting, with coats multiplied in.

**The AI never measures from a photo.** An uncalibrated phone camera can't give reliable
square footage, and area is the number that sets the price.

**Rooms never size prep, either.** Priming one water stain isn't priming every wall. Those
lines ask *How much?*, with the room's figure one tap away for when it does fit.

</td>
</tr>
</table>

### 3. Settle each line

<table>
<tr>
<td valign="top"><img src="docs/screenshots/phone-line.png" alt="Settling one line on a large number pad" width="300"></td>
<td valign="top">

One button walks through everything unfinished, on a number pad with keys big enough for
paint-covered hands. A suggested rate takes one tap to keep.

A new account starts with a seeded price book, so a complete quote is possible on day one.
**The AI never sets a price.** Whatever the painter settles on is saved, and that rate is
never asked for again.

The total comes from the same `shared/pricing.ts` module the server uses, so the editor and
the sent quote can't disagree.

</td>
</tr>
</table>

### 4. Send a link

<table>
<tr>
<td valign="top"><img src="docs/screenshots/customer-tablet.png" alt="The customer's quote on a tablet: the painter's name, the price, buttons to call or email" width="430"></td>
<td valign="top">

Text it, share it or copy the link. The customer gets something that reads as sent by a real
business: the painter's name, the price, a button to call, then the itemized work and the
*"estimate, subject to on-site verification"* terms every quote carries.

It needs no sign-in, prints to a clean PDF, and says so once the price has expired.

</td>
</tr>
</table>

## On an iPad

![Home on an iPad: each job is a photo with its price stuck on it, taped in blue if it isn't finished](docs/screenshots/tablet-home.png)

A tablet isn't a big phone. With room for two panes, everything that slides over the quote on
a phone opens **beside** it instead, so the list, the total and the photos stay in view while
a line is settled, and any other line is one tap away. Home becomes a wall of job photos with
the price stuck on each one.

It works in both orientations. Half of a split screen, or a phone on its side, gets the phone
layout, because a number pad wouldn't fit. See `src/client/lib/use-tablet.ts`.

## Light, dark and currency

![Settling a line on an iPad in dark mode](docs/screenshots/tablet-dark.png)

Both are in Settings, behind the gear on the home screen.

**Light is the default, and the app never follows the phone's own setting**, because a dark
screen is hard to read in the sun. Dark is there for evenings, and each device remembers its own
choice. The customer's quote, and anything printed, is always light.

**Currency** can be US, Canadian, Australian or New Zealand dollars, pounds or euros. Each
quote keeps its own copy, so changing the setting updates quotes that haven't been sent and
never one a customer already has. Amounts aren't converted, and two currencies are never added
together.

## What it actually sells

Not "an app that formats your quote nicely." Painters lose money by **under scoping prep**:
wallpaper that has to come off, popcorn ceiling, water damage behind a stain, a stairwell
that needs staging, trim that needs caulk before it can be coated. Those are the line items
that get forgotten, and each one is real margin.

The product is a checklist that catches what you would forget to charge for.

## Two rules that shape everything

**The AI never estimates square footage from a photo.** A vision model cannot measure
reliably from an uncalibrated phone camera, and area is the number that sets the price. The
AI supplies surfaces, condition, and prep flags. The contractor supplies dimensions. A
deterministic engine does the arithmetic.

**The AI never sets a final price.** Seeded rates render as clearly marked suggestions that
the contractor confirms, and every confirmation writes back to their price book. A new user
can produce a complete quote on day one without first entering forty line items, and the
price book fills itself in through use.

## Stack

| Layer | Choice |
| --- | --- |
| Client | React, Vite, TypeScript, Tailwind, PWA, Three.js on the website |
| Platform | Cloudflare Workers |
| Framework | Hono |
| Database | Cloudflare D1 |
| Object storage | Cloudflare R2 |
| Vision | Cloudflare Workers AI, behind a provider-neutral adapter |

Cloudflare throughout because its free tier permits commercial use and has no cold starts.
Running cost is zero until there is revenue.

## Running it

```bash
npm install
npx wrangler d1 migrations apply painter-quote --local
npm run dev
```

`npm run dev` starts Vite and the Worker together on one origin against the real workerd
runtime, so bindings behave as they do in production. No separate wrangler process.

`DEMO_MODE=1` (the default) stubs the vision call, so the whole UI runs with no API key, no
quota burn, and no network.

Which model reads the photos is configuration. `AI_PROVIDER` selects Workers AI (through
the Worker's own binding, no key), any OpenAI-compatible endpoint (`AI_BASE_URL` plus an
`AI_API_KEY` secret), or the demo stub, and `AI_MODEL` names the model. The prompt, the
output validation and the merging of multi-photo results are shared, so a provider is
only a transport. All settings are listed in `src/server/ai/index.ts`.

The current choice is Gemma 4 26B on Workers AI. It costs the least of the four candidates that read
images, so the free daily allowance goes furthest, and it is openly licensed. Its accuracy on
real job photos hasn't been measured yet.

`eval/` holds the photo test that will confirm it: it runs real job photos through each
candidate and scores the answers against what a painter would charge for. See
[eval/README.md](eval/README.md).

```bash
npm test          # unit tests: money, room sizes, line rules, saving, sessions, AI output
npx tsc -b        # typecheck every project
npm run build

npx playwright install webkit chromium   # once
npm run test:e2e  # whole flows, in a real browser
```

The browser tests build the app and drive it the way a painter would, on a phone, two iPad
sizes in Safari's engine, an iPad mini squeezed by Safari's own bars, and an Android tablet.
They run on a throwaway database, and fail on any console error, sideways scroll, control too
small for a thumb, or text too faint to read in light or dark mode.

## Money

Stored as integer cents, and tax as integer basis points, everywhere. Binary floating point
cannot represent 0.1 exactly and a quote is a document someone pays against.

`src/shared/pricing.ts` is the single definition of what a quote costs. It sits in `shared`
rather than `server` because the editor computes live totals from the same code, and two
implementations of money math would eventually give two answers.

## Status

Photo to quote works end to end: capture job photos, let the AI find the work, confirm what
applies, settle quantities and prices, share a link, and the customer opens a real document.
The latest version is [v0.8.0](https://github.com/Relatora/painter-quote/releases/tag/v0.8.0),
which added the website.

Sign-in is by magic link, with no password to choose or forget. While `DEMO_MODE=1` an
unauthenticated visitor falls back to a shared demo account, so a painter can still be
handed a phone during validation with nothing in the way.

With `DEMO_MODE` off, sign-in refuses to run until `SESSION_SECRET` is set, because the
development key is in this repository.

`DEMO_MODE=1` is also the default for the AI step, which returns a realistic sample rather
than calling a model, so a demo never depends on a live API call.

See the [open issues](https://github.com/Relatora/painter-quote/issues) for what is next.

## License

Copyright (c) 2026 Amr Abdallah. All rights reserved.

The source is public to read, not to use. You may view it to evaluate my work, but you may not run, copy, modify, redistribute or train AI models on it. See [LICENSE](LICENSE) for the full terms.

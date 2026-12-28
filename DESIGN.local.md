# Design adaptation: field conditions

`DESIGN.md` (Uber-derived) is the base system. This file records where this product's
constraints override it, and why. Read both.

## Why Uber and not the alternatives

The user is a painter holding a phone **outdoors in direct sunlight**, often with paint on
their hands or gloves on, standing in a customer's house and wanting to leave. That single
fact decided the system:

- **Uber**: `#000000` on `#ffffff` is a 21:1 contrast ratio, the highest available. Display
  type at 36-52px. Pill-shaped interactive elements give large, unambiguous tap targets.
  Built for exactly this: one-handed mobile utility under bad conditions.
- **Linear**: rejected. Its canvas is `#010102`, a near-black dark UI. Dark interfaces in
  direct sunlight are the worst possible choice for outdoor phone use.
- **Stripe**: rejected as a base. Its display type is 300-weight with negative
  letter-spacing, which disappears in glare. But see below.

## The idea: painter's tape

Blue tape covers anything on a quote that is not settled: a price the painter has not
confirmed, or an area or length nobody has entered. Settling it peels the tape off. When the
last piece is off, the quote can be sent. One rule carries the whole app, and it is a rule
the user already works by.

- **Blue means unsettled, and only that.** The button that works through taped lines is blue
  because it leads there. Links are black and underlined. Nothing decorative is blue, with one
  exception: the masking line on the sign-in screen, which peels when the link is sent.
- **Black commits**: Send quote, Set price, Add lines.
- **Tape never appears on the customer's quote.** Nothing there is unsettled.
- **Tape is the only showpiece.** Everything around it stays flat: no shadows, no cards, no
  second accent colour.
- **Motion answers a tap.** Tape peels, sheets slide, the total counts. With reduced motion
  set, all of it is instant.

The code is `components/tape.tsx`; what counts as unsettled is `shared/lines.ts`.

## The website

The page at `/` sells the app, so it is allowed what the app is not. These exceptions stop at
`src/client/site/`.

- **Colour.** The wall takes one of four paint colours, and the room and the last section follow it.
  None is blue: tape still means unsettled, here a piece of work nobody has priced.
- **Depth.** The roller casts a shadow and the bathroom is lit, because they are objects.
- **One performance.** The wall paints itself once, on arrival. After that, everything moves
  because someone scrolled or tapped, and scrolling is never taken over.
- **Never "the only app that".** Claims are limited to what the app does today.

## Dark mode

Light is the default and the app never follows the phone's own setting, because of the
sunlight above. Dark is a choice in Settings, for evenings and dim rooms, kept per device.

- **Only the colour tokens change**, in one block in `index.css`. Ink still commits and blue
  still means unsettled. Never write a raw colour in a component.
- **The customer's quote is always light**, and so is anything printed. It is a document, and
  the customer has no switch.

## Currency

The setting is the default. Each quote keeps its own copy, like its tax rate, so a sent quote
never changes. Unsent quotes follow the setting. Amounts are never converted or added across
currencies.

## Tablets

A tablet has room for two things at once, so it stops hiding the quote.

- **Sheets dock.** Whatever slides over the quote on a phone opens in a panel beside it. Same
  component, same content: a screen offers a dock (`components/dock.ts`) and `Sheet` uses it.
- **The list is live.** The line being settled is highlighted, and tapping another one moves to
  it, even while tape is still coming off the first.
- **Home is a wall of photos** with the price stuck on each, taped if the job isn't finished.
  The picture is what a painter remembers a job by.
- **Height counts as much as width.** Two panes need room for the number pad, so a phone on its
  side keeps the phone layout. On a short screen the photo strip gives up its space first.

## Type

Archivo, self-hosted, one variable file of about 90 KB cached after the first visit. The
wide, heavy cut (`.sign`) is for headings and totals, and the regular cut is for everything
else. The system stack is the fallback, so a price is readable before the font arrives.

## Borrowed from Stripe: tabular figures

Stripe's system uses tabular-figure type wherever money and numerics matter. That rule is
correct and is adopted here for **all currency columns**: line item prices, subtotal, tax,
total, both in the app and in the customer-facing quote.

```css
font-variant-numeric: tabular-nums;
```

Without it, proportional digits make price columns fail to align vertically, which reads as
sloppy on a document a contractor is asking someone to pay against.

## Overrides on the base system

| Base | Override | Reason |
| --- | --- | --- |
| Decorative 4:3 editorial illustration | Drop entirely | No brand photography exists, and it costs load time on a truck's cell connection |
| Display type at 52px | Cap at 36px on the app surface | 52px wastes vertical space on a 390pt viewport where every field matters |
| `#5e5e5e` body text | `#3d4241` | Stays readable in glare, on white and on plaster |
| Link blue `#0000ee` | Black, underlined | Blue is reserved for tape |
| Pill radius (999px) | 6px | Reads as a tool rather than an app-store template; the full-width size makes the target obvious |

## Minimum touch target

44×44 CSS pixels absolute floor. Primary actions are 60px and number pad keys are 52px.

## Two surfaces, one system

- **App UI** (contractor, phone, daylight): maximum contrast, big targets, tape.
- **Quote document** (customer, any device, often desktop email): same palette, but
  document-like: tighter type scale, tabular figures throughout, generous margins. It must
  read as something a real business sent, not as an app screen.

## Safe areas

`index.html` sets `viewport-fit=cover`, which is required for `env(safe-area-inset-*)` to
report real values. Every fixed-position element must respect the insets, or content sits
under the notch and the home indicator. This cannot be verified on Windows: it is on the
pre-pilot real-iOS checklist.

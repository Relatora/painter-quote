# Photo test

Picks the vision model by evidence rather than by reputation. It runs real job photos
through each candidate model and scores the answers against what a painter would charge
for on that job. It uses the same prompt, the same provider code and the same photo
preparation as the app.

Everything it reads or writes about real jobs stays on this machine. `eval/photos/`,
`eval/cases.json` and `eval/results/` are gitignored. This repository is public, so keep
them that way.

## 1. Set the pass bar first

Copy `cases.example.json` to `cases.json`. Set `passBar` **before** running anything, and
leave it alone afterwards. A bar chosen after seeing the scores tends to be the one the
favourite model clears.

| Setting | Default | Meaning |
|---|---|---|
| `minRecall` | 0.7 | Of the items in `expect`, the share the model maps to the right price book entry. 7 of 10. |
| `maxWrongFlagRate` | 0.2 | Of the price book entries the model claims at high or medium confidence, the share that are in neither `expect` nor `optional`. 2 of 10. |
| `maxErrorRate` | 0.05 | Calls that failed or returned something unreadable. |
| `maxRuleViolations` | 0 | Labels or reasons stating a measurement or a price, which the product rules forbid. |
| `maxLowExtrasPerScan` | 3 | Low-confidence price book names per scan that are in neither `expect` nor `optional`. |

Low-confidence items do not count as wrong flags. The prompt asks the model to raise a
doubtful prep item at low confidence rather than skip it, and dismissing one costs the
painter a tap. They have their own bar instead. Without it, a model could list the whole
price book at low confidence and score full recall with no wrong flags.

## 2. Collect and label the photos

Aim for about 30 real jobs. Photos should be what a painter actually shoots on a phone:
dim rooms, odd angles, clutter. Stock photos make every model look better than it is.

1. Start the app: `npm run dev`.
2. Open <http://localhost:5173/eval/resize.html>. Pick the originals and save the results
   in `eval/photos/`. This runs the app's own upload preparation: it applies the rotation,
   scales the long edge to 1024px, and removes metadata, including the GPS location
   phones record. The runner refuses photos that skipped this step.
3. Add one case per job to `cases.json`:
   - `description`: what the painter would type, short and plain.
   - `expect`: the price book entries a painter would definitely put on this quote.
   - `optional`: entries that would be reasonable but not required. A model that suggests
     them is not penalised.

   Label from the painter's point of view, before you see any model's answer.

## 3. Connect to Workers AI

Workers AI has no offline mode, so the dev server needs your Cloudflare login:

```powershell
npx wrangler login
```

Put this in `.dev.vars` (gitignored):

```
ALLOW_DEV_ROUTES=1
```

Then start the dev server with remote bindings on:

```powershell
$env:AI_REMOTE = '1'; npm run dev
```

## 4. Run

Run a small batch first. After two scans the runner prints the Neurons per scan and
projects the whole run against the 10,000 free per day. It stops if the run will not fit.

```powershell
node eval/photo-test.mjs --models "@cf/google/gemma-4-26b-a4b-it,@cf/meta/llama-4-scout-17b-16e-instruct,@cf/mistralai/mistral-small-3.1-24b-instruct,@cf/qwen/qwen3.8-27b" --limit 3
```

Every model is probed first, with no image, one image, then two. The token counts must
rise when the image is added. If they don't, the model is ignoring the photo, and it is
skipped. If the provider reports no token counts, the runner says image input is
unverified. A model that takes only one image per call gets its photos one at a time, with
the results merged. Probes use quota too: three calls per model.

Run the same command without `--limit` to finish. If the daily quota runs out, the runner
saves its progress and stops, printing the provider's message. That case is not scored as
a failure. Cases that failed for any other reason are retried on the next run, so a passing
outage doesn't count against a model. Run the command again
after 00:00 UTC and it continues where it stopped.

`--report` re-scores the saved results without calling any model. To re-test a model from
scratch, delete its file in `eval/results/`.

## 5. Read the report

`eval/results/report.md` has one row per model:

- **Recall, wrong flags, errors, rule breaks**: the pass bar.
- **Unmapped/scan**: items the model found but could not tie to a price book entry. A
  high number means painters retype work by hand.
- **Neurons/scan and free scans/day**: what one scan costs, and how many fit in the free
  pool. Plan for the busiest day, not the average.
- **USD/scan beyond free**: the cost on Workers Paid once the pool is used up.

Choose the cheapest model that passes. Then set `AI_MODEL` in `wrangler.jsonc`. If no free
model passes, the plan's fallback applies: a paid model at a few cents per customer.

## Other providers

The runner tests whatever the server is configured for. To try an OpenAI-compatible
provider, add its settings to `.dev.vars`. For example, for DeepSeek (check its API docs
for the current base URL and vision model id):

```
AI_BASE_URL=https://api.deepseek.com
AI_API_KEY=...
```

Then pass `--provider openai-compatible --models <model id>`. Neuron columns read
"unknown" for models outside Workers AI. Before sending real customer photos to any
provider, read its data terms. Swapping providers changes where those photos go.

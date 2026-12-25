# The owner's coach's lessons — how they bind EngT

Source PDFs (link, don't copy): `/home/kofibeatz/clief/clief-20261209T074636Z-1-001/clief/`
- [`Layer 1 2 3.pdf`](</home/kofibeatz/clief/clief-20261209T074636Z-1-001/clief/Layer 1 2 3.pdf>) — **the most critical**
- [`Identity Lesson 1.3.pdf`](</home/kofibeatz/clief/clief-20261209T074636Z-1-001/clief/Identity Lesson 1.3.pdf>)
- [`The Lesson 3.1.pdf`](</home/kofibeatz/clief/clief-20261209T074636Z-1-001/clief/The Lesson 3.1.pdf>) / [`Custom Lesson 3.2.pdf`](</home/kofibeatz/clief/clief-20261209T074636Z-1-001/clief/Custom Lesson 3.2.pdf>)

## In our own words

**Three layers of AI use (Layer 1 2 3).** A story as a book is cheap and identical for everyone; as a movie it is a
produced flow; as a video game it responds to each player and is hardest to copy. AI work has the same layers:
(1) prompts in, outputs out — commodity, the same for everyone; (2) flows wired into *our* process, which take real
knowledge to build; (3) systems that **learn**, where the flows produce data and the data improves the prompts, agents
and decisions. Value moves up; the layer below becomes infrastructure. So: don't automate what the next model will
give you for free, give away what AI made cheap, and invest in (and charge for) what is specific to our context.

**How to structure any prompt (Lesson 1.3).** Five parts: Identity, Task, Context, Constraints, Output format. Not every
prompt needs all five, but when output is off, one of them is missing. Chunk big projects into one clear ask per step,
with a review between steps. "The folder is memory. The prompt is direction."

**One structure for every use case (Lessons 3.1 / 3.2).** `CLAUDE.md` at the top routes everything; each workspace has
its own `CONTEXT.md`; skills plug in where needed (a Skills column in the routing table). The layers don't change, the
labels do. Context files are living documents — update them in the same change as the code.

## The layer test (run it on every feature before building)

1. Which layer am I on? 2. Will this be a feature in someone else's tool soon? 3. What do we know that only exists in
our context?

| Ask | Book layer — rent it or give it away, never build | Movie layer — EngT flows, build well | Video-game layer — the system learns |
|---|---|---|---|
| Voice ("Say it!") | Speech-to-text engines (Groq Whisper, on-device Vosk, the browser recogniser) behind `use-speech-check.ts` / `on-device-stt.ts` | Tap/hold talk, mic priming, the fallback chain, matching against the target | `spoken` events carry `engine`, `mode`, `browser` → `learning-run` voice-reliability section proposes the engine order; heard text feeds the phoneme-confusion model |
| Words in any direction | — | 8-direction Word Burst in the engine | `resolved.direction` → which directions each player finds → coach tip / director seeds a diagonal |
| Bonus words | The dictionary (SCOWL word list), downloaded, never generated | Detection, blocklist, rewards, popup, voice | `bonus_word` events = discovered vocabulary → coach memory line, director challenge, word-list proposals |
| Music | — | The owner's own songs | (only if it informs a decision) |
| itch.io | Hosting, the page, butler | The static build that keeps every fallback | The free game is the book layer that brings people in; the learning model, coach and teacher tools are the layer above |

Rules that follow:
- Commodity modules sit behind one small interface each, so a better one is a one-file swap.
- Every new feature emits an event whose fields name the decision they inform, and has a path into `npm run learning-run`.
  A feature with no data path is Layer 2 only — say so in the build log.
- Coach prompts (`app/api/coach/prompts/`) carry all five prompt parts; a new arm is measured by the existing A/B.

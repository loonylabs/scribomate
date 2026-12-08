# 5. Adventure Mode: the model narrates, the engine decides

| | |
|---|---|
| **Area** | LLM output contracts, game state, Zod |
| **When** | 13 May 2026, two days after Adventure Mode's first commit |
| **Code** | [`turnEngine.ts`](../../scribomate-nextjs/src/lib/services/adventure/turnEngine.ts), [`eventApplier.ts`](../../scribomate-nextjs/src/lib/services/adventure/eventApplier.ts), [`diceRoller.ts`](../../scribomate-nextjs/src/lib/services/adventure/diceRoller.ts), [`skeletonPostProcessor.ts`](../../scribomate-nextjs/src/lib/services/adventure/skeletonPostProcessor.ts), [`skeletonValidator.ts`](../../scribomate-nextjs/src/lib/services/adventure/skeletonValidator.ts), `playTurnLLMOutputSchema` in [`adventure.schemas.ts`](../../scribomate-nextjs/src/lib/api/schemas/adventure.schemas.ts) |
| **Tests** | [`playTurnSchema.test.ts`](../../scribomate-nextjs/tests/unit/adventure/playTurnSchema.test.ts), [`eventApplier.test.ts`](../../scribomate-nextjs/tests/unit/adventure/eventApplier.test.ts), [`turnEngine.test.ts`](../../scribomate-nextjs/tests/unit/adventure/turnEngine.test.ts), [`diceRoller.test.ts`](../../scribomate-nextjs/tests/unit/adventure/diceRoller.test.ts), live: [`adventure-walkthrough.live.test.ts`](../../scribomate-nextjs/tests/integration/llm-routes/routes/adventure-walkthrough.live.test.ts) |

## Context

Adventure Mode turns a finished children's book into a small playable text adventure: six verbs (look,
talk, take, give, use, dare), a six-sided die, characters, items, places and "beats", the story
milestones that unlock the next part of the map. A build pipeline of several model passes (beats, cast,
map, items, interactable objects, dares, the player character, an intro) produces a JSON skeleton; code
then assembles it, fills gaps and checks that the adventure can actually be won before it is saved. If it
cannot, the pipeline regenerates from the deepest phase that needs it.

During play, each turn goes through a turn engine in a fixed order: validate the verb and target, serve
cached descriptions, apply pre-generated outcomes for objects, check whether a beat's requirements are
met, roll the die for dares and fights, and only then call the model to narrate.

## Problem

The first play-turn contract let the model return state changes alongside its narration: an NPC's
attitude, facts learned, items gained, a change of location, combat progress, a completed beat, the end
of the adventure. The engine applied them, and the schema for those events was a passthrough for
anything with a `type` field.

A playtest the same week reported an adventure that could be finished in about ninety seconds. One
friendly conversation could turn an NPC into an ally, satisfy a beat's trigger and complete the beat.
The model was not malfunctioning; it was being helpful. The contract had made the storyteller the
referee.

## Investigation

The question was whether the model's authority over state was needed at all. Going through every state
transition the game has showed that each one already had a source in code or in the skeleton:

- **code-emitted:** the combat counter, the fast path for taking items, the player's own actions, and the
  beat-completion check at the end of each turn;
- **pre-generated in the skeleton:** what looking at an object reveals, the success, partial and failure
  outcomes of every dare, item combinations.

Post-processing passes (`materialiseOrphanFacts`, `materialiseOrphanNpcStatuses`) already guaranteed that
every fact and NPC state a beat requires can be reached. A live solver test, which plays an adventure
through code and pre-generated outcomes alone, reached the win in 17 actions. The model's authority was a
convenience, and it had become the main exploit.

## Fix

1. **The output schema shrank to narration.** `playTurnLLMOutputSchema` is now
   `z.object({ narration: z.string() })`. The prompt lost its rules about events and outcomes and gained
   a single "you only narrate" rule. Zod strips unknown keys by default, so a provider that still sends
   the old fields has them discarded before the engine sees the response.
2. **The last model-derived game hint moved into the engine** the same day. The "new route" hints that
   used to come from the model's list of mentioned places are now computed in `turnEngine.finalize()`
   from which beat requirement just changed and which places connect.
3. **References became markers, not guesses.** The narration marks clickable things inline as
   `[[id|display text]]`. The earlier approach matched item names with a regular expression, which failed
   on German inflection: an item called "Altes Tagebuch" did not match "das alte Tagebuch" in the story.
   The marker lets the model use the natural word form while the ID stays exact.
4. **Randomness belongs to code.** `diceRoller.ts` rolls a d6 on the server, and difficulty only shifts
   which faces count as fail, partial or success. It uses `Math.random()` in production; tests inject a
   seeded generator (Mulberry32) to make rolls reproducible. The model learns the result and narrates
   it; it never decides it.
5. **Defence in depth.** `applyEvents` checks every event, including pre-generated ones, against the
   skeleton; an item, NPC or location ID that does not exist there is dropped with a warning.

A side effect, estimated in the commit rather than measured: roughly 90 to 160 fewer output tokens per
turn, because the model no longer writes event arrays.

## Guard that keeps it fixed

- `playTurnSchema.test.ts` pins the narration-only contract: legacy fields are stripped, a response
  without narration is rejected.
- `eventApplier.test.ts` asserts that unknown items and locations are dropped.
- `turnEngine.test.ts` drives the engine with an injected model stub and a seeded die, so complete turns
  are deterministic in tests.
- The live walkthrough test proves on a real generated adventure that code and pre-generated outcomes
  alone can win it. It costs money and runs only on demand.

One leftover: the header comment of `diceRoller.ts` still says the model may *request* a roll through a
`requestRoll` field. No such field exists any more; only the engine triggers rolls.

## Lesson

Give the model the work it is good at, prose, and keep rules, state and randomness in code. Enforce the
boundary in the output schema, not in prompt instructions: a field the schema does not have cannot be
misused, whereas an instruction not to use a field is a request.

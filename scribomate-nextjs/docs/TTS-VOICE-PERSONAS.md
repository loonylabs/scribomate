# TTS Voice Personas (ElevenLabs v3)

**Meta voice library for multi-voice casting.** Axes, clearly separated:

| Axis | Value | Where |
|---|---|---|
| **Gender** | f / m | per voice (profiles come **in pairs**) |
| **Age** | **Young** (kid/teen) · **Adult** · **Old** | per voice |
| **Timbre** | bright, warm, noble, rough, cool, … (the **variety**) | per voice |
| **Temperament/emotion** | cheeky, curious, empathetic, calm, … | **inline tags per sentence** (parser), NOT the voice |

> **Voice = stable identity** (gender + age + timbre). **Temperament =
> delivery per turn** via audio tags — the same voice sounds cheeky *or*
> empathetic line by line.

**Age bands = 3** (previously 4): kid + teen are merged into "Young". The
voice descriptions name no age but the timbre ("youthful-sounding,
light, petite") — the provider restricts voices that are described as minors.

## Source of truth
- **Design prompts + catalog descriptions:** `scripts/voice-design/personas.data.ts`
- **Live catalog for casting:** `ELEVENLABS_VOICES` in `src/lib/voice/adminProviderVoices.ts`
- **Generator:** `scripts/voice-design/design-voices.ts` (design-first workflow, see below)

## Slot budget
ElevenLabs custom voice slots: Creator **30**, Pro **160**. Premade/library voices
do **not** count. This library = **30 slots = 26 profiles + 4 narrators**.
(`ju4-cool` f/m and `s2-riesig` f/m deliberately struck to make room for the narrators.)

## Temperament → tags (parser, not voice)
| Character | Tags |
|---|---|
| cheeky (frech) | `[mischievously]` `[cheeky]` `[teasing]` |
| curious (neugierig) | `[curious]` `[excited]` |
| empathetic (einfühlsam) | `[gently]` `[warmly]` `[softly]` |
| calm (ruhig) | `[calm]` `[softly]` |
| extroverted (extrovertiert) | `[excited]` `[boldly]` `[laughs]` |
| anxious (ängstlich) | `[nervously]` `[trembling]` |
| proud (stolz) | `[proudly]` `[firmly]` |
| haughty (hochnäsig) | `[smugly]` `[condescending]` `[scoffs]` |
| sleepy (verschlafen) | `[yawns]` `[sleepily]` `[muttering]` |

**Lasting attitude vs. moment:** momentary emotion → tag. A lasting attitude
(haughty, dreamy) additionally has its **own base timbre** (disposition profiles).

---

## Grid — final voices (30 slots)

`✓` = live in `ELEVENLABS_VOICES`. Timbre + use: see `description` in `personas.data.ts`.

### Young (youthful timbre, without age statement)
| Profile | Timbre | id (f) | id (m) |
|---|---|---|---|
| JU1 lebhaft (lively) | bright, fast, bubbly | `8af5uzf6OVEY4m46D2Iq` | `j6jr05keFIBdNsVXJkoI` |
| JU2 sanft (gentle) | soft, shy, breathy | `NYRPRF4HXRf3pUf2As9a` | `1y5jz3CjRTfwVIVuILOl` |
| JU3 frech (cheeky) | bright with an edge, saucy | `dKNj2GNVYFREEQ0Sl1hk` | `qiioqdejmAnODuatWXgv` |
| ~~JU4 cool~~ | ~~lower, smoky, casual~~ | — *(struck)* | — *(struck)* |

### Adult
| Profile | Timbre | id (f) | id (m) |
|---|---|---|---|
| E1 warm | soft, round, calm | `L1UMquuFaXsWxefZQ2tk` | `M9Kk6nBfW12jfhCQMd6h` |
| E2 edel (noble) | sonorous, elegant, dignified | `KQlu9Up7kC677RNoDeUt` | `xCHTC5srbN77bcovA7Az` |
| E3 markant (distinctive) | strong, rough, weathered | `eZweJRMR5iiRQfwLPD9D` | `P7d4psdCrvoycO6PbF2I` |
| E4 spritzig (sparkling) | bright, lively, energetic | `ZAtpxNiWKxkFrBDbvvEt` | `wtOJKiv4cTX76sM6aDhv` |

### Old
| Profile | Timbre | id (f) | id (m) |
|---|---|---|---|
| O1 weise (wise) | deep, deliberate, wise | `6rbMluYJV4358AMTu8VG` | `FOcPZLJT61CnHlzaJ2IO` |
| O2 liebevoll (loving) | soft, brittle-warm, tender | `NXVO1iB85BidfPONCPlO` | `C2CAuuUZKeUEG1HMLZCM` |

### Special (ageless)
| Profile | Timbre | id (f) | id (m) |
|---|---|---|---|
| S1 winzig (tiny) | very high, squeaky, nimble | `GpoJ8VjJ2mdv6FpuUGP1` | `DOvgGWfe3ICkLe7G6tKD` |
| ~~S2 riesig (giant)~~ | ~~very deep, rumbling, heavy~~ | — *(struck)* | — *(struck)* |

### Disposition (own base timbre)
| Profile | Band | id (f) | id (m) |
|---|---|---|---|
| H1·jung hochnäsig (young, haughty) | Young | `pMm75acixcxt19FBs9Pl` | `UBbZejkT14KsHf3NtIXs` |
| H1·erw hochnäsig (adult, haughty) | Adult | `ZHuTmvLL09FjW1YQr54F` | `0DytlbHfKl4Q1uEqfFaR` |
| H2·jung verträumt (young, dreamy) | Young | `4FInpBAnvrvcracnYL37` | `XePvKlN1D3laDOm4eUzU` |

### Narrator (dedicated narrator timbres)
| Name | Timbre | id |
|---|---|---|
| Narrator markant (m) | strong, rough (picked from the E3-markant-m role) | `BuQkdzsinXOLUGcCA7r4` |
| Narrator warm (f) | warm, full, alto with an edge, 40s | `g06wu8jXpJviM87qSpjb` |
| Narrator warm II (f) | warm, full, alto with an edge, 40s (alt take) | `hYTKvMlAZ9Ff2yuZNJWF` |
| Narrator warm jung (f) | warm, husky, younger (20s/30s) | `zaWVppmszfZgBlsOhQ2k` |

**Default narrator:** `DEFAULT_NARRATOR_VOICE_ID = M9Kk6nBfW12jfhCQMd6h` (E1 warm m).

**"Adult vs. young unicorn":** adult → **E2 edel**, young →
**JU1** + tags `[proudly]`/`[curious]`. Sleepy child → **JU2** + `[sleepily]`.

---

## Generator workflow (design-first)

`design()` is **slot-free** (returns several previews); only `create()` occupies one
of the 30 slots. Hence separated:

```bash
# 1. Design previews (slot-free) → previews/<key>-pN.mp3 + pending.json
npx tsx scripts/voice-design/design-voices.ts --design <key>
# 2. Listen, choose the best → real voice (1 slot) → results.json
npx tsx scripts/voice-design/design-voices.ts --pick <key> <n>
#    --as <k2>: 2nd voice from the same role (e.g. narrator) without consuming the source
# Utilities
npx tsx scripts/voice-design/design-voices.ts --status   # done / pending / open / slots
npx tsx scripts/voice-design/design-voices.ts --tidy     # keep only <key>.mp3 per used voice
npx tsx scripts/voice-design/design-voices.ts --remove <key>   # free the slot
npx tsx scripts/voice-design/design-voices.ts --purge    # authoritative cleanup (all app=scribomate)
```

`previews/<key>.mp3` = one reference MP3 per used voice (committed).

---

## Learnings (ElevenLabs Voice Design, eleven_ttv_v3)

1. **The `quality` param does NOT work for v3** (API 400: "only supported for
   eleven_multilingual_ttv_v2"). The quality lever is **best-of-N previews** — listen to all
   previews and pick the best, do not blindly take `previews[0]`. Optional
   v3 levers: `guidanceScale` (lower = more natural), `shouldEnhance`, `seed`.
2. **No age terms in voice descriptions.** The provider restricts the design of
   voices described as minors (response 403 `blocked_generation`).
   The "Young" profiles therefore describe only the timbre ("youthful-sounding,
   light … spirit"). `ju2-sanft-m` is described as a "soft young-adult tenor" because the
   provider rejected the wording of the female twin for the male voice.
3. **German sample text = top quality, German-native.** Do NOT use `autoGenerateText`
   (produces an English sample → "German voice reads English"). Instead
   `text: GERMAN_SAMPLE`. Synthesis delivers German anyway via `language_code:'de'`.
4. **The 30-slot limit is hard (Creator).** When striking + re-picking ALWAYS
   `--remove` first (slot free), then `--pick` — a `create()` beyond 30 is rejected by the API.
5. **Zombie process trap:** Run the generator in the **foreground**, never
   `run_in_background` — a spawned `tsx` child process survives `TaskStop` and
   races on `results.json`.
6. **API key:** can do voice design + voices, but **not** `user_read` → the slot limit
   cannot be read programmatically. `voices.getAll()` works (for `--purge`/`--list`).

---

## Catalog mapping (`ELEVENLABS_VOICES`)
One entry per voice; `name` (chosen by the cast LLM) + `gender` (pool filter) +
`description` (timbre + cross-use, drives the LLM matching). The full entry set
is in `src/lib/voice/adminProviderVoices.ts`.

---
dies-when: speak's smart features are picked and its voices heard, FRM-282
---

Ticket: FRM-282

# voices for speak: what else could read aloud on dima’s Mac

job 3, read 25 Dec 2026 by Duet, second version, with the smart features list. card text: yes. his Mac: M4 Pro, 48 GB, macOS 27.2.1.

nothing was installed, run or listened to. a speed is its maker’s own number unless a line says otherwise. «not measured» = I found nobody who did. «?» = my inference, not proven.


## the answer

- **English: keep Kokoro.** Phonon is the one new voice worth ten minutes of listening. The surer win is the same Kokoro voice on a faster engine.
- **Ukrainian: yes, try HolosTTS.** Today speak has no local Ukrainian voice but the Mac’s own Lesya.
- **Russian: yes, try GigaEdge.** It handles numbers, stress and English words by itself.
- **One voice for a mixed line: try Pokka Mini.** Very fast on this same kind of Mac, but two weeks old and weak on Ukrainian stress.
- **Tools before the voice: yes, and small ones exist.** The best is a 14 MB model that says Ukrainian numbers in the right case. For English, speak’s own rules already do most of the work.
- **Smart features: fifteen ideas in part 3.** The first three are one sentence back, «fix this word», and continue where he stopped. Nearly all of them can run on plain rules, free and offline.
- 📌 I found no listening test by people for any of these Ukrainian or Russian voices. Their scores below come from machines, so a blind listen by dima decides.
- 📌 how much it matters by use: 11,614 reads since 26 Nov, 11,460 of them by Kokoro alone, about 70 touched ElevenLabs or the Mac’s voice (`~/.local/share/x-speak/reads.jsonl`). Ukrainian and Russian are rare today. That may be because they sound worse «?».

## 1. five to try


### 🇺🇦 HolosTTS: Ukrainian

- first sound: 66 ms on an Apple M2 through MLX; the step that places stress is not counted ([card](https://huggingface.co/patriotyk/HolosTTS), 4 Nov 2026). On an M4 Pro: not measured
- size: 538 MB for MLX ([files](https://huggingface.co/patriotyk/HolosTTS/tree/main/mlx)). Memory: not measured
- how it sounds: the highest machine score for naturalness in a Ukrainian test of 1,198 sentences, 3.96 of 5, with 1.22% of letters wrong ([OpenTTS-UK](https://egorsmkv.github.io/opentts-paper/), 2026). By people: not measured
- licence: model MIT. ⚠️ its built-in voices were taken «without the consent of their owners», its author writes ([card](https://huggingface.co/patriotyk/HolosTTS)). For a published app use the free pack made from Mozilla’s recordings: 29 voices, CC0 ([pack](https://huggingface.co/datasets/Morkon/holos-voices-uk-cc0))
- on Apple silicon: MLX, ONNX. Python only, no Swift seen. Streams ([readme](https://github.com/patriotyk/HolosTTS/blob/main/holos_mlx/README.md)). Word times: none documented, so the pill would light no word
- needs in front of it: a stress tool and a number tool (part 2). It takes sounds, not text
- last release: package 0.4, 1 Nov 2026 ([PyPI](https://pypi.org/project/holos-tts/)); MLX build 0.1, 2 Nov 2026 ([PyPI](https://pypi.org/project/holos-tts-mlx/))

### 🇷🇺 GigaEdge, by Sber: Russian

- first sound: not measured. 7–10 s of speech takes 1.2–1.7 s on an M2, loading included ([an app that ships it](https://github.com/drakulavich/kesha-voice-kit/blob/main/docs/tts.md), read 25 Dec)
- size: 280 MB ([card](https://huggingface.co/ai-sage/GigaEdge-Models)). Memory: not measured
- how it sounds: not measured, by its makers or anyone I found
- licence: MIT for the voice; two word lists inside are CC BY-SA, the rest is permissive ([card](https://huggingface.co/ai-sage/GigaEdge-Models)). An app may ship it with the notices. Whose recordings trained it: not stated
- what stands out: it says numbers and units, places stress and «ё», picks between words spelled alike, and reads English words ([readme](https://github.com/salute-developers/giga-edge-sdk/blob/main/giga_edge/modules/tts/README.md))
- on Apple silicon: ONNX through a C++ kit that builds for the Mac ([kit](https://github.com/salute-developers/giga-edge-sdk)). Streams. One female voice. Word times: none mentioned
- trap: it drops Ukrainian letters, so the language must be told first ([same app](https://github.com/drakulavich/kesha-voice-kit/blob/main/docs/tts.md))
- last release: 26 Nov 2026 ([card](https://huggingface.co/ai-sage/GigaEdge-Models))

### 🌍 Pokka Mini: one voice for English, Ukrainian and Russian

- first sound: 15 ms on an **M4 Pro with 48 GB**, against 223 ms for Kokoro in the same table ([benchmarks](https://github.com/bgub/pokka/blob/v1.0.5/docs/benchmarks.md), 23 Dec 2026)
- size: 162 MB on disk, 943 MB of memory at its peak (same page)
- how it sounds: in English its machine score is below Kokoro’s, 4.06 against 4.40, and af_heart alone gets 4.53. Words wrong: Ukrainian 1.16%, Russian 5.63% (same page). By people: not measured
- licence: Apache-2.0. The Ukrainian female voice is Apache-2.0 too, the Russian female one CC-BY, so credit is due ([voices](https://github.com/bgub/pokka/blob/v1.0.5/docs/voice-attribution.md)). An app may ship it
- mixed line: any voice speaks any of its languages, but each part goes in alone ([languages](https://github.com/bgub/pokka/blob/v1.0.5/docs/languages.md)). speak already cuts lines that way
- weak spots: its code has no stress step for Ukrainian and no number rules for it ([frontend.rs](https://github.com/bgub/pokka/blob/v1.0.5/rust/pokka-core/src/frontend.rs), [normalizer](https://github.com/bgub/pokka/blob/v1.0.5/rust/pokka-core/src/normalizer/mod.rs)). Word times: none mentioned in its docs
- on Apple silicon: its own Rust engine on the graphics chip. Not in mlx-audio
- last release: 1.0.5, 23 Dec 2026 ([PyPI](https://pypi.org/project/pokka-tts/)). The model page is from 11 Dec

### 🇬🇧 Phonon 31M: English

- first sound: about 20 ms on an M5 Pro, measured by FluidAudio, who ported it ([page](https://github.com/FluidInference/FluidAudio/blob/main/Documentation/TTS/PocketTTS.md)). On an M4 Pro: not measured
- size: 64.5 MB ([card](https://huggingface.co/gradium/phonon-31m-en)). Memory on a Mac: not measured
- how it sounds: the only new one that people’s votes put above Kokoro: 1105 (place 52) against 1060 (place 75) on [Artificial Analysis](https://artificialanalysis.ai/text-to-speech/leaderboard), read 25 Dec. The gap is small
- licence: Apache-2.0, voices too ([voices](https://huggingface.co/gradium/phonon-voices)). An app may ship it. ⚠️ its 40M sisters are non-commercial ([card](https://huggingface.co/gradium/phonon-31m-en))
- on Apple silicon: Core ML in Swift through FluidAudio, MLX in [mlx-audio](https://github.com/Blaizzy/mlx-audio), the engine speak already uses. Streams
- what it lacks: word times («not today») and any way to fix how a word is said ([readme](https://github.com/gradium-ai/xn-ptts)). So the pill’s lit word would go, and so would a fix by sound
- last release: weights 20 Oct 2026 ([post](https://gradium.ai/blog/release-phonon-open-weight))

### ⚡ Kokoro again, on FluidAudio: the same voice, sooner

- first sound: 66–75 ms for the first sentence on an M5 Pro ([page](https://github.com/FluidInference/FluidAudio/blob/main/Documentation/TTS/KokoroAne.md)). speak’s own is 268 ms from the key press (playbook, 19 Nov); the two are not timed the same way. A long first sentence still takes 0.4–0.6 s. On an M4 Pro: not measured
- the voice is af_heart itself, so his favourite stays. Swift, no Python server. It gives the timing of each sound, which can be joined into word times (same page)
- size: about 700 MB on disk on macOS 27 (same page). Licence: Apache-2.0
- ⚠️ its graphics-chip route crashed on an M4 Max with macOS 27.0.1, so on macOS 27 it takes a slower one that is still marked beta (same page). Whether 27.2.1 is better: not checked
- 📌 any change of Kokoro’s engine goes through the backup rule and his own ear first (the playbook)

### where Kokoro stands

- no new Kokoro since April 2025 ([history](https://huggingface.co/hexgrad/Kokoro-82M/commits/main))
- still the best open voice on TTS Arena V2, now 29th; it was 27th in November ([its data](https://tts-agi-tts-arena-v2.hf.space/api/models)). None of the four new voices above is on that board

### one name, two things

- **Superwhisper S2** can’t read aloud. It came out on 16 Dec 2026, and S1-Voice is now called S2-Voice ([changelog](https://superwhisper.com/changelog)). Their voice models «turn your recorded audio into text» ([docs](https://superwhisper.com/docs/models/voice))
- **Fish Audio S2 Pro** is a reading voice, and its weights are open. It fits this Mac but is slow: about as fast as speech on an M5 Max, with 16–18 GB of memory ([one tester](https://zackproser.com/blog/local-tts-studio), Jul 2026). Personal use is free. «Any use … for a Commercial Purpose requires a separate written license agreement» ([licence](https://huggingface.co/fishaudio/s2-pro/blob/main/LICENSE.md))
- **S2.1 Pro**, the one speak uses today, is cloud only: I found no weights on [Fish’s page](https://huggingface.co/fishaudio)
- **Fish Drama 3** is stronger, and about 26 GB of memory ([card](https://huggingface.co/mlx-community/fish-audio-drama-3-4bit)). Its licence shuts out an app «whose primary purpose is text-to-speech» for other people’s text ([licence, III(c)](https://huggingface.co/fishaudio/drama-3/blob/main/LICENSE)). speak, once published, looks like exactly that «?»

### looked at and cut

- Gemini’s and Google’s voices: left out, dima tried them and dropped them
- NeuTTS Mini 1: English, gives word times while it streams, one female voice; free below $1M a year, no test by people, ten days old ([readme](https://github.com/neuphonic/neutts)). The next one to watch
- Supertonic 3: speaks all three languages, but «Development and support have ended» ([repo](https://github.com/supertone-inc/supertonic))
- ZONOS3-Mini: already in mlx-audio, but it has no Ukrainian or Russian voice of its own ([voices](https://huggingface.co/Zyphra/ZONOS3-Mini/blob/main/voices/voices.json))
- kokoro-ru: Kokoro retrained for Russian, two female voices; its maker calls the main one «noticeably darker» ([card](https://huggingface.co/zaakirio/kokoro-ru)). Second choice for Russian
- Silero v5 Russian: the full one is non-commercial ([readme](https://github.com/snakers4/silero-models))
- Piper `tetiana`: a free Ukrainian voice, but the engine is GPL ([PyPI](https://pypi.org/project/piper-tts/)). It is at 1.9.2 now, not 1.8 as our playbook says

## 2. free tools that prepare the text

speak’s rules clean the English parts. A Ukrainian or Russian part gets only the markdown rules, the dictionary and the symbols (`daemon/core/normalize.swift`), so its numbers and dates go to the voice as they stand. **That is the biggest hole a tool can fill.**


### worth taking

- **lilnormalizer-uk**: numbers, dates, money, units and Latin words into spoken Ukrainian

- what rules can’t do: the right case («на 2 поверсі» → «на другому поверсі»)
- adds 6.3 ms a sentence on an Apple M4, 14 MB ([Rust build](https://github.com/skypro1111/lilnormalizer-uk-rs), Dec 2026)
- 83% of test sentences fully right, 67% where the English word was new to it; it changed none of the clean ones ([card](https://huggingface.co/skypro1111/lilnormalizer-uk))
- licence: MIT code, Apache-2.0 model ([repo](https://github.com/skypro1111/lilnormalizer-uk)). Ukrainian only
- its rival [marian-uk-verbalizer-spans](https://huggingface.co/aloudreader/marian-uk-verbalizer-spans-ct2-int8) (MIT, 54 MB, 9.6 ms on a desktop) reports 88% on its own test but 62% on real audiobook lines
- **ukrainian-word-stress**, or **naholos**: stress for HolosTTS

- the first knows 2.9 million word forms, and its light mode leaves unclear words unmarked ([readme](https://github.com/lang-uk/ukrainian-word-stress)). naholos reads the sentence as well: 0.935 right against 0.889, by its own test, but 830 MB ([readme](https://github.com/MykhailoMS/naholos))
- naholos adds 4.5–5 ms on a big Nvidia card. On a Mac: not measured, for both. Both MIT ([1](https://pypi.org/project/ukrainian-word-stress/), [2](https://github.com/MykhailoMS/naholos))
- **a sound for a word, through the dictionary he has**: Kokoro already takes a word in square brackets with its sounds in round ones ([misaki](https://github.com/hexgrad/misaki)). By the code, a dictionary entry comes back after every rule has run, so it should arrive whole «?» not run. Adds about nothing. It fixes for good each name Kokoro says wrong

### worth a trial, never before the first sound

- **TontaubeV1 Verbalizer**: a small language model trained for this one job, English. It reads meaning: «Dr.» as doctor or drive. Apache-2.0. 4–84 ms a sentence on an RTX 3090; on a Mac not measured, and I found no ready Mac build but a converted copy ([card](https://huggingface.co/TontaubeAI/TontaubeV1-Verbalizer), Dec 2026)
- **text-processing-rs**: Nvidia’s number rules with a Swift build, 1–25 ms, English but no Ukrainian or Russian ([repo](https://github.com/FluidInference/text-processing-rs)). Safe, but it repeats much of what speak does

### only when a need shows up

- **Russian stress**: `silero-stress`, MIT, 50 MB, about 30 ms for 400 characters on its makers’ machine ([readme](https://github.com/snakers4/silero-stress)); or [RUAccent in Swift](https://github.com/iliasaz/ruaccent-coreml), MIT. GigaEdge needs neither
- **sentence ends in text with no stops**: SaT, 85 languages with all three of his ([readme](https://github.com/segment-any-text/wtpsplit)); on a Mac not measured
- **Ukrainian or Russian?** the best free tool gets one word right 84% and 77% of the time, two words 97% and 95% ([uk](https://github.com/pemistahl/lingua-rs/blob/main/accuracy-reports/lingua-high-accuracy/Ukrainian.txt), [ru](https://github.com/pemistahl/lingua-rs/blob/main/accuracy-reports/lingua-high-accuracy/Russian.txt)). speak’s rule by letters (і ї є ґ, ы э ъ ё) stays first; ask a tool only when no letter tells
- **the text out of a web page**: Mozilla’s [Readability](https://github.com/mozilla/readability) or [Defuddle](https://github.com/kepano/defuddle), free. Needed only for «read this page»

### a no

- **Apple’s built-in model**: neither Ukrainian nor Russian is listed ([Apple](https://support.apple.com/121115), 14 Dec 2026), and one rewrite took 10.1 s on an M4 Pro ([a test](https://flaviocopes.com/macos-local-ai/), 16 Dec 2026)
- **any general small model with only a prompt**: 0.49 against 0.79 for plain rules; the same model trained for the job got 0.89, and took 213 ms on a big Nvidia card. Chinese text only ([StreamTN](https://arxiv.org/pdf/2609.24267), Sep 2026)

### how the good chains look

- **VoiceInk** writes its order down in code: hear → filter → your words → format → replace → language model → deliver ([file](https://github.com/Beingpax/VoiceInk/blob/83c3e45cfc01/VoiceInk/Features/Recording/Workflows/TranscriptionPipeline.swift)). Only the first step and the language model are models «?»
- **Superwhisper**: your replacements run «with no AI interpretation» ([docs](https://superwhisper.com/docs/get-started/interface-vocabulary.md))
- **Wispr Flow** aims at 700 ms in all, on its servers: 200 to hear, 200 for the language model, 200 for the network ([post](https://wisprflow.ai/post/technical-challenges)). That is too long before a read
- **abogen**, an open book reader built on Kokoro, has the best guard: its model may only hand back small replacements, «Do not rewrite the sentence directly» ([code](https://github.com/denizsafak/abogen/blob/6ee5bfd46eff/abogen/kokoro_text_normalization.py))
the order I’d build for speak «?», my own reading of all this:

- rules: markdown, code, links, paths, ids (speak has it)
- rules: his dictionary, sounds included (has it)
- rules: the language of each part, by letters (has it)
- small model: Ukrainian numbers and Latin words, about 6 ms, only for a part that holds them. **new**
- small model: Ukrainian stress, if HolosTTS reads. **new**
- the voice
- from the second sentence on, while the first one plays: a language model for the unclear bits. It hands back replacements only, no number may change, and a late answer is dropped. **new, a trial**

## 3. smart features, the best first

each line says what the listener hears change. «known» = already in the playbook’s ideas to borrow, «new» = not there. a longer pause after a title and tables row by row are decided already, so they are not here. none needs a paid service. the order is my judgement «?».


### 1. one sentence back, and once more slower (known, the slower repeat is new)

- hears: «…set the limit to 3, not 5» → one key → the same sentence again → the key once more → the same, slower, and then the speed returns by itself
- who has it: Zotero 10 has buttons for a sentence back and forward ([post](https://www.zotero.org/blog/zotero-10/)). The slower repeat: found nowhere
- users: «I don’t always hear every word correctly and need to be able to go back» (Voice Dream, [App Store](https://itunes.apple.com/us/rss/customerreviews/page=1/id=496177674/sortby=mostrecent/json), 3 Dec 2026)
- the work: plain rules. speak keeps the last sentences’ sound in memory, about 11 minutes, and speed is not part of it (`daemon/core/sound-cache.swift`), so a repeat plays at once
- first sound: 0. Languages: all

### 2. fix this word, from the pill (the dictionary is known, the quick way in is new)

- hears: «kubectl» said badly → a key while the word is lit → he types how it sounds and hears it → right from then on
- who has it: Voice Dream, NaturalReader and ElevenReader have word lists; Voice Dream’s can also skip a word ([help](https://www.voicedream.com/support/reader-help/))
- users: 47 of 1,300 reviews touch on how a word is said, the most common complaint after price and crashes
- the work: plain rules over his dictionary; for an exact sound, misaki, Apache-2.0 (part 2)
- first sound: 0. Languages: all by a spelling; an exact sound in English only

### 3. continue where I stopped (known)

- hears: a call cuts the answer at sentence 14 → F4 on the same text → it goes on from sentence 14, not from the first
- who has it: NaturalReader starts from any click ([help](https://help.naturalreaders.com/en/articles/8823808-features))
- users: people who listen to ChatGPT keep asking: «Coworkers come into my office, the phone rings» ([26 Sep 2026](https://community.openai.com/t/1401110)), and a wish named «Listen From Here» ([26 Aug 2026](https://community.openai.com/t/1392722))
- the work: plain rules, the sentence number and a fingerprint of the text. He can already start in the middle by selecting from there, so the gain is the return after a stop
- first sound: 0. Languages: all

### 4. the voice gives way to the mic (new)

- hears: he starts to dictate → speak goes quiet → the mic closes → it goes on from the start of that sentence
- who has it: claude-voice, its dictation key cuts the voice ([readme](https://github.com/jvosloo/claude-voice)). No reading app I found
- users: none on this very thing. On music they ask for the opposite, «allow for music to be played in the background» (ElevenReader, [App Store](https://itunes.apple.com/us/rss/customerreviews/page=1/id=6479373050/sortby=mostrecent/json), 21 Dec 2026), so leave music alone
- the work: a macOS call that tells when an app uses the mic; [MicPause](https://github.com/ruanmartinelli/mic-pause) does it without asking for the mic. Trap: a call app can hold the mic while he is muted
- first sound: 0. Languages: all. It ranks high because he dictates most of his prompts

### 5. what’s skipped is one press away (new)

- hears: «a code block. skipped.» → a key in the next seconds → the block is read, then the text goes on
- who has it: Audeus, a tap on the skipped text plays it ([help](https://www.audeus.com/help/smart-skips-bypass-urls-citations))
- users: they hate silent skipping: «most of the information was left unread» (Speechify, [App Store](https://itunes.apple.com/us/rss/customerreviews/page=1/id=1209815023/sortby=mostrecent/json), 28 Sep 2026)
- the work: plain rules; speak already knows where each block sits
- first sound: 0. Languages: all

### 6. code told in one line (known)

- hears: «a code block. skipped.» → «twelve lines of Swift, function keep»
- who has it: the maker of a Claude Code reader says «32 lines of TypeScript» ([post](https://dev.to/cesarnml/stop-reading-claude-listen-instead-39i1))
- users: «I’d only want prose and explanations read aloud, never source code read literally» ([31 May 2026](https://github.com/anthropics/claude-code/issues/58429#issuecomment-4588496853))
- the work: plain rules for the language, the line count and the first name. [tree-sitter](https://github.com/tree-sitter/tree-sitter), MIT, where rules miss. What the code does needs a language model, so not now
- first sound: 0. Languages: all, the spoken line is translated once

### 7. Ukrainian numbers and Latin words said properly (new)

- hears: «на 2 поверсі» → «на другому поверсі»
- who has it: no reading app says so
- users: nothing found. The hole is in speak’s own code: its number rules pass Cyrillic by
- the work: lilnormalizer-uk, MIT and Apache-2.0, 14 MB (part 2)
- first sound: about 6 ms, on an Apple M4, only for a part with a number or Latin in it. Language: Ukrainian. For Russian, GigaEdge does it inside the voice

### 8. what’s coming, in one line (new)

- hears: a long answer opens with «four points, about two minutes», and only a long one
- who has it: no reading app I found
- users: nothing found. A study: sentences that announce what follows helped listeners, with a computer voice too ([Lorch and others, 2012](https://scholars.uky.edu/en/publications/communicating-headings-and-preview-sentences-in-text-and-speech/)). It tested content, not counts, so naming the headings may serve better
- the work: plain rules, counting headings, points and words
- first sound: 0, but the content starts a second or two later. Languages: all

### 9. an agent’s answer reads itself when it lands (new)

- hears: a silent finish → «vellum: tests pass, one question for you». Two at once wait in line, each with its name
- who has it: aloud puts questions before finished work ([readme](https://github.com/softcane/aloud)); Audio Recap queues sessions by name ([readme](https://github.com/leonidb/claude-code-audio-recap))
- users: the wish for answers read back has 115 reactions ([issue](https://github.com/anthropics/claude-code/issues/42700), Apr 2026), many of them about phones. Against: it gets «chatty fast» ([post](https://dev.to/souliane/text-to-speech-for-claude-code-hear-what-the-agent-is-doing-3mom))
- the work: Claude Code’s Stop hook hands over the final text ([docs](https://code.claude.com/docs/en/hooks)), and speak’s own socket reads it
- first sound: no press to slow down. Languages: all. Off by default, on per session

### 10. quotes in a second voice, headings a touch slower (new)

- hears: a pasted message comes in another female voice, then the usual one returns
- who has it: VoiceOver can change the pitch for links and formatting ([Apple](https://support.apple.com/en-au/guide/voiceover/cpvouverbtext/10/mac/27)); ElevenReader gives each character a voice, on a paid plan
- users: «Dialogue is easier to follow» (ElevenReader, 28 Nov 2026). For work texts: nothing found
- the work: Kokoro itself, one voice per piece. Not for bold or links in the middle of a sentence: a stress mark changes nothing in a word that is stressed already ([misaki’s code](https://github.com/hexgrad/misaki/blob/main/misaki/en.py))
- first sound: 0 when both voices are loaded «?». Language: English

### 11. the same word, said by its meaning (new)

- hears: «a lead pipe» said as «leed» → said as «led»
- who has it: Listen2 says it does this for read, lead and record ([App Store](https://apps.apple.com/us/app/listen2-text-to-speech-reader/id6755753624))
- users: «does NOT allow proper pronunciation based on the sentence» (Voice Dream, 22 Nov 2026)
- the work: Kokoro’s front end already tells apart live, read and close; «lead» and «resume» have one sound ([its word list](https://github.com/hexgrad/misaki/blob/main/misaki/data/us_gold.json)). A phrase in the dictionary is the cheap fix; Pokka’s word tagger, Apache-2.0, 1.3 MB, is the full one ([its test](https://github.com/bgub/pokka/blob/v1.0.5/tests/test_en_pos_heteronyms.py))
- first sound: 0.005 ms by its author. Language: English

### 12. the short spoken version (new)

- hears: 600 words → «Fixed the login bug, tests pass, it needs your yes on the migration», and the whole on a second press
- who has it: Yap, where the agent writes that part itself ([readme](https://github.com/latent-variable/Yap)); claude-voice, with a small local model
- users: split. Its makers like it; «I don’t value AI summarization … at all» (Voice Dream, 9 Aug 2026)
- the work: a few lines in `AGENTS.md`, no tool at all. A local model is the heavy way: Gemma 4 E4B on an M4 Pro needs about 2 s a summary «?», my count from [one user’s run](https://omlx.ai/benchmarks/wt380lfx)
- first sound: 0 the first way. Languages: whatever the agent writes

### 13. shorter silences (new)

- hears: half a second between short lines → a quarter, set once by a slider
- who has it: Overcast shortens silences ([its maker](https://marco.org/2015/01/23/smart-speed-test)); SayBrain, a Mac reader, sets extra pauses for sentences, lines and paragraphs ([App Store](https://apps.apple.com/us/app/saybrain/id6828350663))
- users: «unpleasant pauses between each paragraph» (of Safari’s voice, in a Speechify review, 30 Nov 2026)
- the work: plain rules; speak makes most of these pauses itself
- first sound: 0. Languages: all. Keep the long pause after a title, already decided

### 14. read what can’t be selected: a screenshot (known)

- hears: «nothing selected» → the text in the picture
- who has it: Speechify on the Mac reads a screenshot ([page](https://speechify.com/mac/))
- users: 78 reviews mention scans and photos, 57 of them with low stars: wanted, and often badly done
- the work: Apple’s Vision, inside macOS, free ([docs](https://developer.apple.com/documentation/vision/recognizedocumentsrequest)). ⚠️ one developer saw it mix Cyrillic look-alikes into Latin words on iOS 27 ([forum](https://developer.apple.com/forums/thread/851862)); on the Mac not checked
- first sound: its own key, so the usual one stays; its time is not measured. Languages: English, Ukrainian and Russian for plain text ([a tool’s list](https://github.com/mkyt/OCRmyPDF-AppleOCR))

### 15. save this sentence (new)

- hears: a key → a soft confirmation → the reading goes on, and the sentence is in his Obsidian with its app and time
- who has it: Readwise, by a headphone tap ([docs](https://docs.readwise.io/reader/docs/faqs/text-to-speech))
- users: «such a valuable feature», of the same button in Zotero ([19 Mar 2026](https://forums.zotero.org/discussion/comment/509998/))
- the work: plain rules, a line added to a note
- first sound: 0. Languages: all

### if a turn picks only a few

- together and cheap: 1, 3 and 5. All three only move among sentences speak already holds
- the one he’d use for years: 2
- a trial, each on its own switch: 4, 8 and 9
- 📌 a sound in place of a word splits people: some Overcast users love its new seek sounds, others «can’t stand» them ([App Store](https://itunes.apple.com/us/rss/customerreviews/page=1/id=888422857/sortby=mostrecent/json), Dec 2026). So a cue is an option, never the default

### left out, and why

- slower on dense parts: nobody asks for it
- pausing music: users ask for the opposite
- a whole article or PDF: the most wanted thing in reading apps, but a second product, not a better F4
- skim by headings: only screen reader users speak of it
- the word lit inside the app’s own text: known, already an experiment in `FTR.md`, and nothing changes by ear
- translate, then read: nobody asks. Apple’s own translation could do it offline
- math as words: a few rules for signs like ≥ and ² are enough for his texts «?»

## 4. hard text: what the best apps do

they mostly **skip** by rules, and seldom rewrite:

- citations, headers, tables: Zotero skips them all since summer ([post](https://forums.zotero.org/discussion/132831/available-for-beta-testing-smarter-read-aloud), 20 Jul 2026). OpenReader skips headers, footers, footnotes, tables and charts by default ([code](https://github.com/richardr1126/openreader/blob/67f9c81ce2c2/src/types/document-settings.ts))
- skipped, yet not lost: in **Audeus** the skipped text stays on screen, and a tap plays it ([help](https://www.audeus.com/help/smart-skips-bypass-urls-citations))
- links: OpenReader says «link to example.com» ([code](https://github.com/richardr1126/openreader/blob/67f9c81ce2c2/packages/tts/src/audio-text.ts)). Readwise spelled short links letter by letter until this month ([changelog](https://docs.readwise.io/changelog))
- lists with no full stops: abogen adds the missing stop ([code](https://github.com/denizsafak/abogen/blob/6ee5bfd46eff/abogen/kokoro_text_normalization.py)). speak’s line ends do the same
- a word said wrong: Voice Dream keeps a dictionary per language, and an entry can say another word or skip it ([help](https://www.voicedream.com/support/reader-help/))
- several languages in one line, and hashes: I found no app that explains how it handles either. speak is ahead here
- code answers: Yap gives a block for `AGENTS.md`, so the agent ends a long reply with a short part written for the ear ([readme](https://github.com/latent-variable/Yap)). Free, and no model to run
**what people say**, from 1,300 App Store reviews of Speechify, NaturalReader, Voice Dream and ElevenReader, counted by word search, so rough:

- wrong words, or a word they want to fix: 47. My own recount over 850 of them found 30, the same share
- words or lines skipped: 24. The recount found 14, half of them in 1–2 star reviews
- back, forward, rewind: 16
- citations read aloud: 2. Code or hashes: none. App Store users seldom read such text, so this says little about dima’s
- the sharpest voices are people who read papers: «It reads the in-text parenthetical citations in full» ([Zotero](https://forums.zotero.org/discussion/comment/508663/), Mar 2026)

## 5. what speak has, and what a listener would notice first

**has already**: paths, links, ids, units, times and versions as words; a code block skipped and said so; line ends as pauses; list numbers; a voice per language inside one line; his dictionary; the spoken word lit.

**others have, speak doesn’t**:

- back and forward by a sentence or a paragraph
- fix a word from the player, by ear
- whole articles and PDFs, not only a selection
- a kept place, and «read from here»
- skipped text he can play with one press
- tables and headings told apart from plain text
**the two he’d notice first** «?», my pick: features 1 and 2 of part 3, **one sentence back** and **fix this word**. He listens all day while doing other things, and a missed sentence now costs a new selection.


## 6. what I could not confirm

- how any voice sounds. Nobody listened
- any first-sound time on his Mac. Only Pokka’s was taken on the same kind of chip
- HolosTTS with its stress step: slower than 66 ms, by how much is unknown
- whether Pokka obeys a stress mark in Ukrainian, and what it does with Ukrainian digits
- whose recordings trained HolosTTS and GigaEdge
- whether a sound in the dictionary passes through speak whole, and what the pill then lights
- whether a language model beside Kokoro slows Kokoro down
- how a second Kokoro voice sounds next to af_heart, and whether two loaded voices really cost nothing
- Apple Vision on this Mac: its speed, and whether the Cyrillic fault is there
- not opened: Reddit, and the DOU review of Ukrainian models
- the licence lines are my plain reading, not a lawyer’s
- Exa and Parallel were not run, because the brief says no key

## 7. for our own notes, clio’s to write

- the playbook says Piper 1.8 and «no small local model» for uk and ru. Both are out of date
- the research log needs its line for this run. I left it, since the start page says nothing in a repo changes
six readers worked on this. I opened the sources of the main facts here myself. Some side facts (memory in use, review counts, parts of the cut list, a few quotes in part 3) were opened by a reader only. The readers’ own files, with every candidate they saw, are kept in Duet’s project files; ask and I’ll pass any of them on.

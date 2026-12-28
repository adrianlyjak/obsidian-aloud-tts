# Aloud Text To Speech Obsidian Plugin

Highlight and speak text from your Obsidian notes. Converts text to audio using lifelike voices from various providers.

<video src="https://github.com/adrianlyjak/obsidian-aloud-tts/assets/2024018/6e673350-0cf2-4820-bca1-3f36cd3a24f6" ></video>

Just add your API key from a supported provider. Choose from available voices.

<img alt="Settings View" src="./docs/public/settings-example.png" width="400p" ></img>

### Supported TTS Models:

*   **OpenAI:** (e.g., `tts-1`, `tts-1-hd`, `gpt-4o-mini`). OpenAI charges Audio at [$0.015 per 1,000 characters](https://openai.com/pricing).
*   **Google Gemini:** (Gemini 2.5 series)
*   **Hume AI:** (Hume voices with customization)
*   **ElevenLabs:** (Model selection, voice selection, stability/similarity options)
*   **Fish Audio:** (S2 Pro/S1 models with custom voice model IDs)
*   **Azure Speech Services:** (Region, voice and output format selection)
*   **MiniMax:** (speech-2.6-hd, speech-2.6-turbo, speech-02-hd, speech-02-turbo, speech-01-hd, speech-01-turbo)
*   **AWS Polly:** (Region, voice, neural/standard engine, output format)

You can also configure a custom API endpoint if you have an OpenAI compatible API server that has an `/v1/audio/speech` endpoint. For example [openedai-speech](https://github.com/matatonic/openedai-speech).

### Features:

**Visual Feedback:** Active sentence is highlighted and updated as playback progresses.

**Listen immediately:** Audio is streamed sentence-by-sentence. Jump back and forth by skipping by sentence.

**Variable Speeds:** Adjust playback from 0.5× to 5× on your device.

<img src="docs/public/variable-speeds.png" width="200" ></img>

**Caching:** Audio is cached in your vault to reduce costs, and automatically removed. Cache duration is configurable. Audio may be cached device local or in a vault directory.

<img src="docs/public/cache-settings.png" width="400" ></img>

**Export and Embed Audio:** Quickly export to audio files: export audio files from selection, or embed audio by pasting text from your clipboard.

<img src="docs/public/right-click-menu.png" max="300" ></img>

**Play text from anywhere:** Lots of commands. Play text to speech directly from your clipboard.

<img src="docs/public/commands.png" width="300" ></img>

**OS Integration:** Integrates with your mobile phone to play while locked. Pause/Play with OS controls on desktop.

### Focus Reader

Select text and choose **Aloud → Read selection silently in Focus Reader** from the command palette. Press Play to read without an API key. The pace menu controls words per minute, with extra time for punctuation. Opening silent reading pauses any active narration.

For audio, click the **target** beside the autoscroll eye in the player toolbar, or use **Toggle Focus Reader** from the command palette. The reader takes the place of the note in that pane. Click the target again to return to your note. With a supported provider, switch between **Word**, **Phrase** and **Sentence** while listening. Word and Phrase show only the current word or phrase. Sentence shows the current sentence with the spoken word highlighted. Pause and use the arrow keys to step through timed units. Escape closes the reader and leaves narration running.

Choose **ORP** to highlight one letter as a focus point. Word aligns that letter with the center guides. Phrase keeps one cue near the middle of the group. Sentence highlights a letter in the current word without moving the sentence. If text needs more room, the guides disappear so you can read the whole line. ORP starts off and the reader remembers your choice.

The line above the passage shows the note name and current heading path. On narrow panes, parent headings collapse to their level labels. Hover over the path to see the full titles.

Providers that include word timestamps with audio support all three views automatically. ElevenLabs and AWS Polly users can enable **Focus Reader Timing** in their provider settings. Polly makes an extra billable request for each new playback chunk when enabled. Exports skip those timing requests. When enabled, Focus Reader uses provider timestamps first. For older cached audio or sections without usable timestamps, it estimates pacing locally from punctuation and section duration. Highlights and sentence jumps can be approximate in these sections. Other providers show the current section. Opening the reader does not regenerate audio.

### Alternate TTS Models

You can also run alternate models if you have an OpenAI‑compatible API server that exposes `/v1/audio/speech` (for example, `openedai-speech`). Configure the URL and API key in the plugin settings under “OpenAI Compatible (Advanced)”.

### Support

If you find this plugin useful, you can [support development on Ko-fi](https://ko-fi.com/adrianlyjak). Donations help cover API keys for testing provider integrations.

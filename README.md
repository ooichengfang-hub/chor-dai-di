# 锄大D Chor Dai Di — Big Two (4 players)

**Play now:** https://ooichengfang-hub.github.io/chor-dai-di/

A polished browser version of **Chor Dai Di (Big Two / 锄大D)** played with **Malaysian / Hong Kong Cantonese rules**. Play solo against 3 smart bots, or open an online room for 1–4 friends (empty seats are filled by bots). No install, no sign-up, no server: just static files plus peer-to-peer WebRTC.

![Table](screenshots/table.png)

## Features
- Full 52-card deck, 4 seats (South = you, East, North, West). Play goes **counter-clockwise** (South → East → North → West).
- Rules engine (`engine.js`): Single, Pair, Triple and all 5-card hands (Straight, Flush, Full House, Four of a Kind + 1, Straight Flush), the 3♦ opening rule, passing and free control, and itemised scoring.
- **Smart AI bots**: always open with 3♦ inside a combo, prefer shedding 5-card hands when leading, beat with the lowest winning combo, avoid breaking pairs, save 2♠ / 2s / bombs early, and block a player who is down to their last card.
- **Easy card selection**: tap a card, or drag across several. A live preview badge shows what your selection makes (for example `Full House (9s)`) or why it can't be played (`does not beat Pair of Jacks`, `opening play must include 3♦`).
- Buttons: **Play, Pass, Clear, Hint** (cycles through legal plays, starting with the bot's recommended move), **Sort: Rank / Suit**, **Rules**, **Sound**. Keyboard: Enter = play, P = pass, H = hint, S = sort, Esc = clear.
- **"1 card left!" / "2 cards left"** warning badges on opponents.
- Crisp custom SVG cards (no image files) and a felt table with a wooden rim. Synthesised Web Audio effects: deal riffle, select tick, card slap, a heavy slam with shimmer for bombs, straight flushes and 2♠, a pass whoosh and a win fanfare. Sound can be muted.
- Responsive on desktop and mobile. Landscape works best on phones.

## Ruleset defaults
| Topic | Rule |
|---|---|
| Rank | 3 < 4 < 5 < 6 < 7 < 8 < 9 < 10 < J < Q < K < A < 2 |
| Suit | ♦ < ♣ < ♥ < ♠ (lowest card 3♦, highest card 2♠) |
| Opening | The 3♦ holder leads each round, and the first play must include 3♦ |
| Following | Same number of cards, higher combo, or Pass. A pass does not lock you out of the trick |
| Free control | After 3 passes in a row, the last player to play leads anything. You can't pass with free control |
| Pair | Higher rank wins. On equal rank, the pair holding the higher suit wins (K♠K♦ beats K♥K♣) |
| 5-card order | Straight < Flush < Full House < Four of a Kind + 1 < Straight Flush |
| Straights | 3-4-5-6-7 is the lowest … 10-J-Q-K-A, then A-2-3-4-5, then 2-3-4-5-6 is the highest. No J-Q-K-A-2 wrap. A tie goes to the suit of the top card (the 2 in A-2-3-4-5 and 2-3-4-5-6) |
| Flush | Compare the highest rank, then the next, down all 5 cards. If all 5 ranks tie, the higher suit wins |
| Full House / 4+1 | Compare the rank of the triple / the four |
| Scoring | Each loser pays for the cards left in hand: 1–9 cards ×1, 10–12 cards ×2 (炒双), 13 cards ×3 (炒三). The winner collects the total. Scores carry across rounds |

## 😜 Chaos Mode (搞笑模式)
Choose **Classic** or **Chaos Mode** in the lobby before the game starts. **Play Solo** now opens a solo lobby for this choice. In an online room only the host can change the mode, and guests see the change live. A 😜 **Chaos Mode** pill appears in the HUD while it is on.

In Chaos Mode, when **all 3 other players pass after your play** and you earn Free Control, you get one **Chaos Trick** before leading. This never happens on the opening 3♦ lead, or once someone has won the round.
- **👁 Secret Peek (偷看):** pick an opponent and secretly see 3 random cards from their hand (all of them if they have fewer). Only you see the cards. Everyone else sees "👀 X secretly peeked at Y's cards!".
- **🔄 Swap Card (换牌):** pick an opponent and give them 1 card from your hand. You get 1 random card from theirs in return. Only the two players involved see which cards changed hands. Everyone else sees "🔄 X swapped a card with Y!".
- **⏭ Skip:** lead straight away.

Bots use the tricks too: they spy on a player who is close to going out, or dump a weak low card on the opponent with the fewest cards. Each trick has its own sound (a sneaky chime for Peek, a comic boing for Swap). Classic Mode is unchanged.

## 💬 Chat Room with Voice Messages
- A **💬 Chat** button sits in the game HUD, with a floating **💬 Chat** button in the lobby. Chat works in the online lobby, during play and across rounds, and also locally in Solo mode so you can try it out.
- The drawer slides in from the right on desktop and in mobile landscape. In mobile portrait it opens as a bottom sheet.
- **Text:** type a message and press Enter or Send (up to 300 characters). User text is always rendered as plain text, so HTML or scripts can't run. A row of one-tap phrases sits above the input: 快点!, 大D!, 哈哈哈, 被炒了!, Nice!, 😂, 👍, 😭.
- Each message shows the sender's name (colour-coded by seat, "You" for your own) and the local time. The room keeps the last 80 messages.
- **Unread messages:** when the drawer is closed, new messages show a red unread count on the Chat button and a short preview pill, such as "💬 Mei: 哈哈哈" or "🎤 Mei sent a voice message (3s)". Tap the pill to open the chat.
- **🎤 Voice:** tap the mic to start recording. A red dot and a timer (0:03 / 0:15) appear, with Send and Cancel buttons. Recording stops and sends automatically at 15 seconds. The recorder picks the best supported format (Opus/WebM, then MP4/AAC) at 24 kbps, and messages over 512 KB (base64) are rejected. If the microphone is missing, unsupported or blocked, a friendly message appears instead.
- **Playback:** each voice message is a bubble with ▶/⏸, a progress bar and its length. Playback uses a Blob URL. **Auto-play voice** is **on by default**: incoming voice messages from other players play automatically, even while the chat drawer is closed. Your own clips never play back at you. Clips play **one after another** (a second clip waits until the first finishes). You can switch auto-play off, and your choice is remembered. Browsers only allow automatic sound after you have tapped somewhere in the app; if a clip is blocked before that, a **🔊 Tap to play incoming voice** button appears and plays it when tapped.
- **Online:** messages go as chat packets with id, sender, seat, kind (text or voice), text or audio, format, duration and timestamp. The host checks each message, sets the sender's real name and seat, keeps the room history and sends it to everyone. A guest who joins later receives the recent history: all text plus the last 10 voice messages.

## 🎙️ Live Voice (Discord-style)
- In an **online room**, press **🎙️ Voice** in the game HUD, **🎙️ Live Voice** in the lobby, or the 🎙️ button in the Chat header, then **Join Live Voice**. Your microphone stays on and everyone in the channel hears each other instantly, like Discord. Up to 4 players connect directly to each other (full mesh over PeerJS media calls); the host keeps the list of who is in Live Voice and shares it with the room.
- While joined, a small **Live Voice bar** shows the members, a **🎙️ Mute / 🔇 Unmute** toggle and **📞 Leave**. Muted players show 🔇 to everyone. Whoever is speaking gets a green pulsing glow on their pill and on their seat plate at the table.
- Text chat and voice messages still work while you are in Live Voice. Leaving Live Voice, leaving the room or disconnecting stops the microphone completely.
- In Solo mode, Live Voice explains that it is for online rooms; use 🎤 in Chat to try voice clips solo.

## Online play
- Click **Host a Room** to get a 4-character code and an invite link (`?room=CODE`). Friends open the link, or type the code, and press **Join**. The host presses **Start Game**, and bots fill any empty seats.
- The game is **host-authoritative**: the host's browser holds the real game state and sends each player a sanitised view. You only receive your own cards, plus the number of cards everyone else holds.
- The connection uses PeerJS (bundled in `vendor/`, so there's no CDN dependency). Peer IDs start with `cdd-room-`. Guests re-send `hello` every 500 ms until the host welcomes them, so a slow handshake never leaves anyone stuck.
- If a guest leaves mid-game, a bot takes over their seat. Very strict corporate or mobile networks can block peer-to-peer connections; switching to Wi-Fi or a hotspot usually fixes this.

## Files
`index.html` · `style.css` · `engine.js` (rules, AI, scoring, game state; also runs under Node) · `cards.js` (SVG cards) · `audio.js` (Web Audio) · `app.js` (UI, game loop, networking) · `chat.js` (chat room & voice messages) · `voice.js` (Live Voice channel) · `vendor/peerjs.min.js`

Run it locally with `python3 -m http.server` and open http://localhost:8000/.

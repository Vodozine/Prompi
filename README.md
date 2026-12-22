# Prompi

An offline desktop teleprompter for live sets on macOS and Windows. Queue a request, change the running order, or adjust the pace while the current song keeps scrolling.

> [!NOTE]
> Prompi is in beta. You may run into bugs, so rehearse with your own displays, pedals and songs before relying on it for a show. Feedback is appreciated: [report a bug or suggest an improvement](https://github.com/Vodozine/Prompi/issues).

![Full Show bringing the next song into view under the last lyric](website/images/performance.png)

### New in 0.6.0

- **Continuous play** brings the next song into view while the last line is still on the guide. Keep individual song speeds in Setlist or run one uninterrupted script in Full Show.
- **Edit show** fills the window with a searchable script and a draggable outline. Mark songs and sections with the mouse, then apply changes when the performer is ready.
- **Live navigation** lets you jump to a lyric, move a chorus or queue a bridge. Fold the script away to give the running order more room.

[Watch the animated tour](https://vodozine.github.io/Prompi/website/#workflows) · [See the full-window editor](website/images/editor.png)

### Test build · 0.8.0

The optional [stage controls](#stage-visuals-and-music) put scrolling lyrics, video cues, audience screens and audio on one dashboard. Prompi still opens as a teleprompter. The [phone and tablet remote](#control-prompi-from-a-phone-or-tablet) and [desktop assistant](#settings-and-show-assistant) are also in this build. The public 0.6.0 downloads below predate these features.

[![Dashboard with scrolling lyrics, media list, Preview, Live, virtual stage and audio mixer](website/images/dashboard.png)](https://vodozine.github.io/Prompi/website/#preview)

| Visuals with thumbnail cues | Panoramic screen layout |
| --- | --- |
| [![Visuals with separate Preview and Live monitors](website/images/visuals.png)](website/images/visuals.png) | [![One scene across three virtual screens](website/images/stage-layout.png)](website/images/stage-layout.png) |

## Download Prompi 0.6.0

| Platform | Download |
| --- | --- |
| Windows x64 | [Windows setup](https://github.com/Vodozine/Prompi/releases/download/v0.6.0/Prompi-0.6.0-Windows-x64-Setup.exe) · unsigned |
| Mac with Apple silicon | [Apple silicon installer](https://github.com/Vodozine/Prompi/releases/download/v0.6.0/Prompi-0.6.0-mac-arm64.pkg) · [ZIP](https://github.com/Vodozine/Prompi/releases/download/v0.6.0/Prompi-mac-arm64.zip) |
| Mac with an Intel processor | [Intel installer](https://github.com/Vodozine/Prompi/releases/download/v0.6.0/Prompi-0.6.0-mac-x64.pkg) · [ZIP](https://github.com/Vodozine/Prompi/releases/download/v0.6.0/Prompi-mac-x64.zip) |

### Installing on Mac

1. Check **Apple menu → About This Mac**. Choose Apple silicon for an Apple M-series chip or Intel for an Intel processor.
2. Quit Prompi. Open the matching unsigned installer and follow the prompts to install in **Applications**. For a manual installation, unzip the matching ZIP and drag **Prompi** to **Applications**.
3. Open Prompi from Applications. These test builds have no Apple Developer ID or notarization. If macOS cannot verify the developer, dismiss the alert.
4. Only if you trust this download, open **System Settings → Privacy & Security**. Scroll to **Security**, find Prompi and choose **Open Anyway**. Authenticate and confirm **Open**. The option appears after an attempted launch and may be unavailable on managed Macs.

If macOS reports malware or a damaged app, stop. See [Apple’s guidance on opening downloaded apps](https://support.apple.com/en-us/102445). Rehearse with your display and controller before a live show.

## Rehearse a show

1. Open the menu beside the setlist title and choose **New setlist**. Import PDFs and UTF-8 text files together, drop them onto the window, or write a new song. Prompi displays TXT and Markdown files as plain text. Put a cue like `[Guitar solo]` on its own line to highlight it.
2. Drag songs to reorder them. Right-click a song and choose **Play next** to move it directly after the current song. You can also focus a song and press Alt/Option with Up or Down. The timeline above the list shows relative durations. Select a segment to jump.
3. Adjust lines per minute separately for each song. Each source line, including a blank or cue, takes the same time. Durations are estimates. Break long paragraphs into short lines for an even pace.
4. Set text size, alignment and reading height in the type menu. Open [TV & Broadcast](#tv--broadcast) for camera prompters. **Stage mode** fills the current screen for solo use. Choose **Output** for an operator and a separate performer display.
5. Check a remote in **Controls**. By default, Setlist stops at the end of each song. Advancing manually cues the next one paused so you can speak between songs.

For an uninterrupted set, turn on **Continuous play** below the setlist banner. The next title scrolls in under the last lines of the current song. The title takes one extra step at the outgoing speed. When the first line or page reaches the guide, Prompi switches to that song’s speed. Reordering updates the strip during playback. Prompi stops at the end of the set. Continuous play starts off each time you launch the app.

The current set, control mappings and display preferences autosave locally. Prompi reopens paused at the start of the selected song. **Export setlist** writes a portable `.prompi` file containing the running order, text and speeds. Export before switching sets and again after making changes. The original text files and previous exports stay untouched. **Restore previous set** recovers the last removal or set replacement during the same session.

To personalize a setlist, open the three-dot menu on its banner and select **Choose banner image**. Prompi centers the photo and crops it to fill the banner. A copy travels with the exported setlist. Use **Restore default banner** in the same menu to bring back the waves.

## Arrange verses and choruses

Click the **playing song** in the setlist, its active chapter in Full Show, or the song title above the reader. Opening the dropdown leaves playback running. Each section shows its first lyric and the time within the song. Click a section to jump, or use **All lyrics** to jump to a specific line. The current section or lyric stays highlighted. Page mode lists marked points instead of lyrics.

Drag a section by its grip in the dropdown, hover for the up and down buttons, or choose **Play next** to put it immediately after the current section. These changes go live immediately. The dropdown stays open and the performer keeps their place. In Full Show, apply or revert any private draft first.

Open **Sections** from the toolbar in Setlist, Full Show or TV, or from the controls in Stage Mode. Each bracketed line such as `[Verse 1]`, `[Chorus]` or `[Bridge]` starts a section. In Full Show, the list follows the current song.

Drag a section, use the up and down buttons, or focus its name and press Alt/Option with an arrow key. **Play next** puts it after the current section. Moving a section keeps the current lyric at the guide. Click a name to jump there instead.

Use **Mark at guide** to name a section in plain lyrics, a PDF or an image. In text this inserts or renames a bracketed cue. On a page it marks a cut without changing the source image. Text and page orders are saved separately. Apply or revert private Full Show edits before rearranging sections.

## Full Show

Choose **Edit show** in the Full Show banner or click the pencil above the reader to fill the window with your script. Drag the divider to resize the outline or hide it with the top-left button. Adjust the editor text size without changing the performer’s view. Prompi remembers the layout.

In the sidebar, click **Live script** to fold away the lyrics and marker tools. Prompi remembers this choice. The active song’s sections stay visible. Click one to jump, drag to reorder, or use **Play next**. Amber draft markers take you to the editor without moving playback. **Apply live** makes the new sections available to cue, even with the script folded.

Click an existing title line and choose **Song**, or use Song on a blank line to name a new song. Click a lyric and choose **Verse**, **Chorus** or **Bridge** to add a marker above it. Verses are numbered within the song. Right-click a line for custom labels and marker removal. In the outline, drag a song to move all its lyrics together, or a section to move it within that song. Undo works with Ctrl/Command + Z.

Use the script outline or search to move around your draft without moving the performer's display. **Done** returns to the sidebar with the draft intact. **Apply live** sends all the changes together and saves them.

**Full Show** always scrolls continuously. In a text script, each song title appears as a mint divider that scrolls into view with the opening lyrics. Open a single file, write in the sidebar, or use **Copy lyrics to Full Show** in the setlist menu. That creates a text chapter per song at the first song’s speed. Each song needs a transcript. To work on just one long setlist item, use its **Open in Full Show** action. Your setlist stays separate.

- Use **+ Song** to mark a chapter at the reading line, at the editor cursor or at the end of the text. A heading such as `# Northern Lights` also starts a chapter. Bracketed cues such as `[Chorus]` stay inside the song.
- Drag chapters, use **Play next** or move a focused chapter with Alt/Option and an arrow key. The currently playing song keeps its place within the lyrics. Click a chapter to jump there. Previous and next controls, including pedals, jump between chapters. The show scrolls through boundaries without pausing.
- **Find line** selects the current lyric. Type privately, then **Apply live** (Ctrl/Command + Enter) to update both screens while playback continues. **Revert** discards the draft. Apply or revert before reordering or exporting. Only applied changes autosave. **Export** saves the entire show as one portable `.prompi` file.
- When opened directly in Full Show, PDFs with a complete transcript start in text view. In page view, **+ Song** marks the guide position even partway down a page. Moving a chapter keeps the original page images intact. Page and text views have separate chapter orders. Switching views uses the approximate percentage through the show, so check the new position.

## Images, PDF songs and the reading guide

Import or drop PNG, JPEG, WebP, BMP, GIF or AVIF images. Each becomes a still page with a maximum dimension of 4096 pixels. Images have their own color inversion switch. For scans or photos, add a transcript manually to use text mode.

In Setlist, each PDF becomes one item. Import before the show so Prompi can prepare the pages offline. Use the **PDF** menu beside the song title to choose a view. Switching views in Setlist cues the song from the beginning.

- **PDF pages** keeps the layout of sheet music, chords and scans. Prompi trims blank white rows at the top and bottom and scrolls the pages as one continuous strip. Pedal steps move a fixed distance. The speed control shows steps per minute. Invert colors in the type menu for a dark stage.
- **Editable text** lets you resize lyrics and advance by source line. Review line breaks and reading order, especially with columns. Automatic extraction requires readable text on every page. For image-only scans, enter lyrics manually or stay in page view. There is no OCR.

Setlists containing PDFs use format version 2 and embed compressed page images and editable text. Keep the original PDF for printing. Password-protected PDFs need to be unlocked before import.

Open the **Aa** menu to adjust the reading guide on both screens. **Arrows only** hides the highlight and border and remembers both for when you switch back. Arrow size and color are independent of the band. **Show guide** hides or restores the entire guide. **Reset guide** returns to the factory appearance.

| Continuous PDF view | Guide controls |
| --- | --- |
| ![Scrolling across a page break](website/images/pdf.png) | ![Reading guide and arrow controls](website/images/guide.png) |

## TV & Broadcast

Extend the desktop onto the prompter monitor. Open **TV** beside **Full Show** and choose the presenter display. The operator preview stays upright while the selected orientation applies to the presenter feed. With no second display active, the settings apply to the local preview and Stage Mode.

Adjust the reading line near the lens, toggle the guide or center the script. Use **Message** to cue the presenter and **Blackout** to blank the feed. Switching back to **Setlist** keeps your position. Check the words from the presenter’s position through the glass. If the monitor already corrects the picture, start with **Normal**.

| What the presenter sees | Start with |
| --- | --- |
| Readable text | Normal |
| Left and right reversed | Mirror horizontally |
| Top and bottom reversed | Flip vertically |
| Picture rotated upside down | Rotate 180° |

The Mirror button toggles left and right without changing the vertical flip. If the TV crops the edges, increase **Safe area** to leave up to 10% on each side. **Reset** restores Normal and zero margin. Prompi remembers these settings locally.

The correction covers text, PDF pages, the reading guide and messages as a single picture. With **Output** live, only the performer's display changes. Otherwise it applies to the local reader and Stage Mode. Playback direction and pedal assignments stay the same.

## Stage visuals and music

Prompi opens in **Prompter**. To use video and music, turn on **Show Visuals and Dashboard** in **Settings → General**. This toolbar preference stays on this computer. New profiles start with it off. Existing profiles with media keep the shortcuts visible.

For a live show, open **Dashboard** beside Stage Mode or in the Visuals toolbar. The left side shows the moving script, playback controls and media. The center shows Preview, Live and the stage screens, with audio controls on the right. Switching views keeps the show running. The dashboard stays upright even when the performer feed is mirrored.

**Blank lyrics** affects only the performer display. **Blackout videos** covers all audience screens and fades video sound. Music keeps playing. The top bar shows whether lyrics are local, live or blank. **Preview only** above the virtual stage means no audience display is connected.

Open **Visuals** beside the logo. On one computer screen you can prepare the whole stage, preview clips, play music and rehearse cues. Returning to **Prompter** keeps playback running.

In **Visuals** or **Dashboard**, use **Audio output** to send the master mix to the system default, speakers, HDMI display or audio interface. **Test** plays a brief tone through the master fader. The output choice stays on this computer. If a selected device disappears, Prompi marks it unavailable and disconnects the mix until it returns or you choose another output.

New shows play sound from the **Main** group. Existing shows keep their saved **Video sound** choice. If it is off, **Enable** turns on sound for the selected group. Only one group's live video can be heard alongside the music track. Preview stays silent.

Picking another music track during playback queues it. Press **Switch** to start the replacement, or cancel to discard the choice. The current track keeps playing if the replacement cannot start. Selecting the same track preserves its position.

**Before doors open**, try a cue on each physical screen. **Cut** and **Go Live** wait for every connected output in the selected group to load its preview. A warning names the screen and clip if an output fails or stops responding. Check the file and reselect it to retry. Prompi can check its output windows, but only a person in the room can confirm the projector input and audible sound.

In **Visuals** or **Dashboard**, switch Media to **List** to drag clips into show order. You can also use Alt + Up or Down, or the row menu. Switch back to **Thumbnails** for quick picks. Both views share the saved order. Moving a row leaves Live, Preview and saved song cues alone.

**Cue next** loads the visual after the live one into Preview, skipping music. To change the running order mid-show, right-click a visual and choose **Play next** to move it after the live clip and prepare it. Use **Go Live** or **Cut** when you want the audience to see it.

For a singer performing with a backing video, select the video in **Visuals** and choose a setlist song or applied Full Show chapter under **Start lyrics**. Select the screen group under **Video sound** if the audience should hear the soundtrack. Preview is silent and leaves the prompter alone. **Go Live**, **Cut** and restarting the live video start the linked lyrics when playback begins. Videos held paused in blackout wait until playback starts.

The prompter scrolls at its saved speed. Rehearse the timing, including any instrumental intro. Pausing, seeking or looping the video leaves the prompter independent after the start. Choose **Off** to remove the link. **Save cue** works in the other direction and prepares a visual when you select a song.

1. **Add files** or drop local videos, images and music into the desk. Select a visual for silent **Preview**. Choose its framing, ending and playback during blackout.
2. Open **Screen layout** to add, name and drag screens. A group can repeat the same picture or show a **Panorama** across its screens. Include any physical gaps in the layout. **+ Group** moves the selected screen into a new group with independent playback.
3. Pick a song and group and use **Save cue**. Changing songs loads the cue into Preview. A manual pick stays ready until you go live or resume following. **Cut** switches immediately. **Go Live** fades to the selected preview. **Go Live (All)** switches all groups with prepared previews together.
4. Select a music track and press its play button. **Video sound** enables one live group's soundtrack alongside the music. Use the silver faders to balance them and the red **Master** fader for the combined output. The readouts show gain in dB. Hover for the percentage. The meters show signal peaks after each fader. **Blackout** fades the affected video's sound while music continues. **Mute all** silences both.
5. At the venue, extend the desktop. Choose the performer display under **TV**. In **Screen layout**, select an audience screen and click **Choose monitor** under **Video output**. Each monitor shows its resolution and role. Select a free monitor to start output. To release it, click its name and choose **Stop output**. A monitor already showing lyrics must first be released in the prompter's **Output** menu.
6. Test the actual clips and displays together. Each output decodes its own picture and corrects timing in software, so frame-perfect synchronization is not guaranteed.

Prompi autosaves the working layout locally. **Save linked** keeps a small show file that references this computer's media library. **Export portable** includes the setlist, applied Full Show, media, cues, layout and mixer levels. Apply or revert private script edits before exporting. Use **Open show** on the other computer to unpack the media into its local library. Physical display connections stay local and start disconnected. Regular setlist and Full Show exports still save only the selected document.

## Run a show backstage

Extend the desktop across two monitors. Keep Prompi on the operator's monitor, open **Output** and select the performer's display. The operator screen is unavailable as a destination. The output starts immediately with the current song and position.

| Backstage | Performer |
| --- | --- |
| ![Operator with live output](website/images/live.png) | ![Clean performer screen](website/images/clean.png) |

The operator keeps the setlist, transport, keyboard and pedal controls. The second screen shows the script and optional reading guide on black. Text size scales with display height. Both views follow the same script line even when text wraps differently. Mirroring affects only the performer while output is active.

- **Blackout** keeps the second screen black while you cue a song or continue scrolling. **Restore lyrics** shows the current position.
- **Output → Stop output** closes the performer window and reveals the desktop. Use blackout during breaks.
- If the display disconnects or becomes the operator's monitor, output stops. Select the display again when ready. Output always starts off on launch.

### Send a message to the performer

With output live, select **Message** above the preview. Type up to 120 characters, choose a duration and press Enter or **Send**. The amber bubble appears away from the reading guide. Scrolling continues while you type.

Messages last 10 seconds by default. You can also choose 5 seconds, 20 seconds or **Until cleared**. Click the active message to replace it or the adjacent **×** to clear it. Blackout and stopping output clear the message. Messages stay out of saved sets.

## Settings and show assistant

*Development preview*

Open **Settings** beside the logo. **General** contains remote pairing and software updates. **Reading guide**, **Display** and **Keys & pedals** use the same controls as the toolbar and TV panel.

In **Settings → Assistant**, choose [Continue with ChatGPT](https://developers.openai.com/siwc/token-sharing-open-source/sign-in) or **Continue with Grok** with an eligible account. Prompi protects saved credentials using the operating system credential store. Sign out from the same page.

For Grok, compare the code in Prompi with the one in your browser before approving. The consent screen may say **Grok Build** because Prompi uses the shared public Grok device client. This integration is experimental and depends on xAI allowing subscription access. Cancel or close Settings to stop a pending sign-in. Alternatively, choose **Use API key** to connect an [xAI API key](https://docs.x.ai/developers/quickstart). API charges can apply. Prompi never switches from a subscription to API billing automatically.

Open the sparkle button in the desktop toolbar to start a session. Select a model and attach up to five files totaling 12 MB. Supported inputs include text, LRC, Markdown, ChordPro, Prompi projects, images and PDFs of up to 30 pages. Prompi sends text from readable PDFs and page images from scans. Image support depends on the model.

- Send **Turn my setlist into a Full Show draft** unchanged without attachments to assemble the draft locally in setlist order. Each song needs a text transcript.
- Send **Format the current song with section cues** unchanged without attachments to share only the selected song’s lines with the model. Prompi inserts the suggested labels into a copy of the original lyrics. If the provider fails, Prompi can suggest numbered sections locally using blank lines.
- Other messages, including edited shortcuts, go to the selected provider with any attachments. With project access enabled the assistant can request the open setlist, song text and Full Show draft, including unapplied changes. Turn access off for unrelated requests. Switching model or access clears the chat.
- Review proposals before adding or replacing a song. Full Show changes stay private until **Apply live**. Check wording, omissions and repeated sections before a performance.
- Enter an artist and song title and choose **Find lyrics** to search [LRCLIB](https://lrclib.net/docs). Review the match before adding it to the setlist or appending it to the show draft. Use lyrics you have permission to use.
- Closing the bubble cancels local requests, clears the conversation and disables assistant tools. It cannot retract information already sent. Paired phone and tablet browsers have no access to the assistant.

| Connect a provider | Review a draft (simulated reply) |
| --- | --- |
| ![ChatGPT and Grok sign-in in Settings](website/images/settings-assistant.png) | <img src="website/images/assistant-review.png" alt="Proposed verse marker for an attached rehearsal file" width="280"> |

## Control Prompi from a phone or tablet

*Development preview*

1. Connect the computer and device to the same trusted local network. On the computer, open **Settings → General → Phone & tablet remote**. Choose the Wi-Fi or Ethernet adapter if several appear, then switch the server **On**.
2. Scan the QR code with the device camera and open the link in a current browser. Each code pairs one browser tab and expires after five minutes. Choose **Pair another device** for a second controller.
3. On iPad and Android tablets, use the operator interface to edit the show, arrange songs, cue sections and control the performer display. **Apply live** sends a private draft to the computer. Edit on one device at a time. Remotely submitted changes, including embedded images, are limited to 32 MB.
4. On iPhone and Android phones, tap the song title to jump to a section. Use the large playback, line and speed controls, or switch between **Full UI** and **Phone**. The computer continues playing if a device disconnects.

**Remove one remote** in Settings → General. Match the number beside **Full UI** or **Phone** on the device to its entry on the computer, then click **Remove**. Each number identifies a paired browser session. An idle session still has access until you remove it. Removing a session leaves the other remotes and playback running. Scan a fresh code to pair again.

![Phone and tablet remote settings with separate Remove buttons for an Android phone and an iPad](website/images/remote-settings.png)

| Phone controls | Tablet operator view |
| --- | --- |
| <img src="website/images/remote-phone.png" width="185" alt="Phone remote number 1 controlling Northern Lights"> | ![Tablet remote number 2 on the same chorus](website/images/remote-tablet.png) |

The server starts **Off**. Switching it off or closing the desktop app disconnects all remotes. Pair again after a restart. Keep the QR code private. Paired devices can read and change the setlist and applied show. Traffic uses unencrypted local HTTP, so only enable this on a trusted network. If the link does not open, check that the computer allows Prompi on the private network and that Wi-Fi clients can reach each other. No internet connection is needed.

## Keyboard and pedals

| Default input | Action |
| --- | --- |
| Space or Enter | Play or pause |
| Left / Right or Page Up / Page Down | Previous / next song |
| Up / Down | Glide back / forward one line, paused or scrolling |
| Plus / Minus | Faster / slower |
| Home | Stop and return to the start |
| F / Escape | Toggle stage / leave stage |

See the [pedal and remote guide](docs/controllers.md) for the solo preset, USB and Bluetooth devices, and MIDI learning.

## Software updates

Open **Settings** beside the Prompi logo and choose **Check for updates**. The stable channel reads [Prompi releases on GitHub](https://github.com/Vodozine/Prompi/releases). Checks are manual. Prompi sends no scripts or settings to GitHub. Pause playback and stop presenter output before updating.

* **Windows** — Download the update, then choose **Install and restart** when ready. Setup reuses the installation folder and shortcut choice. Prompi saves your set and reopens paused at the start of the selected song. A standalone copy saves the installer in Downloads for manual installation.
* **macOS** — Prompi downloads the ZIP for the running app’s architecture and reveals it in Finder. Quit Prompi, unzip the download and replace Prompi in Applications. The app currently lacks Apple signing and notarization, so macOS may block it.

Versions through 0.3.0 need one manual upgrade to get Settings. The updater checks the download size and SHA-256 digest supplied by GitHub. This verifies file integrity but provides no independent publisher signature. The Windows installer is unsigned.

## Development

Use Node.js 24 with npm on Windows or macOS. From the project root run `npm ci` and `npm start`. The first run may download the pinned Electron runtime. The install hook collects Inter, Lucide icons and their licenses from the locked dependencies. The app uses local assets and requires no account or network during a performance.

- `npm test` exercises setlists, controller mappings and the update flow with local test data. It never runs an installer.
- `npm run test:visuals` exercises the dashboard, stage screens, mixer, playback failures, song links and portable export with temporary media and muted audio.
- `npm run test:assistant` tests desktop settings and the assistant against simulated providers with a temporary user profile.
- `npm run test:remote` briefly starts the local server with a disposable profile and pairs two touch browsers. It needs a private IPv4 network and Edge on Windows or Playwright Chromium on macOS.
- `npm run test:desktop` drives Electron with Playwright and a temporary profile. Set `PROMPI_CHECK_MIDI=1` to include local MIDI access. Set `PROMPI_BINARY` to the packaged executable to test that copy.
- `PROMPI_CHECK_OUTPUT=1` adds a two-monitor check to the desktop test. It briefly fills the first available extended monitor with sample lyrics, tests blackout and simulates a disconnect inside Electron. Run this outside show time.
- `npm run package:mac` on macOS produces separate Apple Silicon and Intel bundles. `npm run package:win` on Windows produces an x64 application directory. Outputs go to `dist`.
- `npm run installer:win` on Windows packages the x64 app and compiles a per-user installer with Inno Setup 6.3 or later in the 6.x series. The build looks for the compiler in the standard install locations or on PATH. For a custom location, set `ISCC` to the compiler executable. The versioned setup file in `dist` includes the runtime, a Start menu entry, an optional desktop shortcut and an uninstaller. This build is unsigned.

The [desktop workflow](.github/workflows/desktop.yml) runs on master branch pushes, pull requests, version tags and manual dispatch. It packages on native hosts, exercises the runner's native application and uploads ZIP artifacts. Keep the entire extracted application together. These are development artifacts without a publisher certificate or Apple notarization. Operating systems may block them or show warnings.

### Stable releases

For a stable release, the pushed tag must be the package version prefixed with `v`, for example `v0.6.0`. The desktop workflow compiles Inno Setup from the tested Windows package, creates both Mac installers with pkgbuild and checks their extracted payloads against the original bundles. Review the Windows x64 setup, both Mac installers and both Mac ZIP files before publishing the draft as the latest stable release. Leave the asset names unchanged. Drafts, prereleases, ordinary branch pushes and Actions artifacts stay outside the update channel.

## License

[MIT](LICENSE). The application uses [Inter](https://rsms.me/inter/), [Lucide](https://lucide.dev/), [PDF.js](https://mozilla.github.io/pdf.js/) and [QR Code Generator](https://github.com/kazuhikoarase/qrcode-generator). License notices ship with the generated UI assets.

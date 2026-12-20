# Pedals and remotes

## First rehearsal

Connect the controller over USB or pair it through the computer's Bluetooth panel. For a keyboard device, choose a mode that emits ordinary keys. Keep Prompi in focus.

1. Open **Controls**. Press each switch and look at the input readout. Testing here leaves the song still.
2. For a two-switch board, **Solo pedals · Play / Next** maps Up, Left, Page Up or Space to play/pause and Down, Right, Page Down or Enter to next song. Applying a preset replaces existing assignments.
3. For custom assignments, select **+** beside an action and press a key or switch. An input moves to its new action. Click a binding to remove it. Escape cancels learning.
4. Close Controls, enter stage mode and rehearse a full transition. Test again after the pedal has been idle. Disable hardware auto-repeat if one press sends multiple taps.

Prompi accepts individual keys. The operating system may intercept modifier shortcuts or media keys. Keyboard remotes and the laptop keyboard share assignments. Mouse-only devices, proprietary app protocols and raw vendor-specific USB messages have no dedicated driver here.

## Hardware guide

These are manufacturer-documented input modes. Physical devices have yet to be tested with Prompi.

| Device | Connection and recommended use |
| --- | --- |
| [PageFlip Firefly](https://www.pageflip.com/pages/firefly) | First choice for a two-switch rig on Windows or Mac. It supports wired USB and Bluetooth. Use the default up/down mode with Solo pedals. Keep the cable available for a wired fallback. |
| [AirTurn DUO 500](https://www.airturn.com/blogs/support/duo-500) | For Bluetooth pairing start with Mode 2. Check the actual keys in Controls, especially if a previous owner reprogrammed them. Avoid app-specific pairing modes. |
| [iRig BlueTurn](https://www.ikmultimedia.com/products/irigblueturn/) | On a Mac, use its Bluetooth keyboard arrows or page keys. The manufacturer lists Mac support. Windows compatibility is unconfirmed. |
| [Elgato Stream Deck Pedal](https://help.elgato.com/hc/en-us/articles/4422759744397-Elgato-Stream-Deck-Pedal-Quick-Start-Guide) | Connect via USB, install Stream Deck software and assign [hotkeys](https://help.elgato.com/hc/en-us/articles/10870947641741-Elgato-Stream-Deck-Hotkeys) for Previous, Play and Next. Use the default Prompi preset for Left, Space and Right. |
| Presentation clicker or programmable USB switch | Use Page Up/Down, arrows or individual letter keys. Verify both buttons in Controls before relying on them. |

## MIDI foot controllers

Enable **Listen to MIDI inputs** after connecting an OS-visible MIDI device. Check that its name appears, then use the same **+** learning flow. Bluetooth MIDI requires an input port exposed to the operating system.

Prompi listens on all available inputs. Assignments distinguish channel, message type and number. Devices sending the same message on the same channel share the mapping. Use a dedicated channel for a foot controller if instruments are connected.

- Note On with positive velocity triggers an action.
- Control Change values of 64 or higher trigger an action. Use a momentary switch sending 127 on press and 0 on release. A continuous expression pedal can fire many actions.
- Program Change triggers on receipt. The readout uses the transmitted number, starting at zero.

Prompi sends no MIDI output. Pairing and any vendor configuration stay outside the application.

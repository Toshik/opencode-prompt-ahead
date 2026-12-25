# Prompt Ahead

Prompt Ahead suggests your next message in the OpenCode Desktop 2 composer
after the assistant finishes a reply. It targets GUI contract 1.21 (SDK 2.6.1).

## Installation

Add the plugin directory to `plugins` in your project's `opencode.json` or in
`~/.config/opencode/opencode.json`. This example assumes the plugin directory
is next to the configuration file:

```json
{
  "$schema": "https://opencode.ai/config.json",
  "plugins": ["./opencode-prompt-ahead"]
}
```

Enable Prompt Ahead in Desktop when prompted. The plugin needs `server-write`
to send a POST request to `/api/experimental/generate/text`. You can run it
without building the project or installing dependencies.

## Usage

When the composer is empty, a suggestion appears inline in the active session.
Press **Alt + →** or click **Insert suggestion** in the session header to turn
it into an editable draft. You decide when to send it. To dismiss a suggestion,
start typing or click **Dismiss**.

## Settings

Open **Settings → Prompt Ahead**. Your choices persist across restarts.

- **Suggestion model:** Use the current chat model (default), choose another
  model from the catalog, or turn off suggestions.
- **Recent replies to include:** Choose one to three replies. The default is two.
- **Accept suggestion shortcut:** Choose Tab, →, Alt + → (default), or Ctrl + →.
  The shortcut works only while a suggestion is visible, the empty composer
  has focus, and no picker is open.

## Privacy and cost

Each suggestion makes a separate request through the OpenCode server and may
incur charges. The plugin looks at the last 40 messages and sends the selected
provider up to 3,000 characters per reply and 800 per corresponding user prompt.
It excludes attachments, reasoning blocks, and tool output. The model must be
available in the server's base configuration.

## Development

Run `npm test` with Node.js 24 or later to test against mock Desktop and server
APIs. For type checking, run `npm install` followed by `npm run check`.

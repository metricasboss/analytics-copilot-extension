# Analytics Copilot — Chrome Extension

Captures pages from your authenticated Chrome session and sends them to the
Analytics Copilot desktop app, bypassing bot detection on sites that block
automated browsers.

## Install (Developer Mode)

1. Open Chrome and navigate to `chrome://extensions`.
2. Toggle **Developer mode** on (top right).
3. Click **Load unpacked**.
4. Select this folder.
5. The extension icon should appear in your toolbar. Pin it for easy access.

## Use

1. Open Analytics Copilot. The extension popup should show "✓ Copilot conectado".
2. In a chat with A/B test mode, when Claude asks for a page capture:
   - Open the page in Chrome (the regular tab — your authenticated session).
   - Click the Analytics Copilot extension icon.
   - The page (screenshot + HTML) is sent to the chat automatically.
3. For variant previews, Claude will ask you to click the icon again after
   it generates the variant code. The extension applies the code and sends
   back the result.

## Troubleshooting

- **Popup says "Copilot não está rodando"**: open the desktop app first.
- **No capture appears in chat**: check `chrome://extensions` for errors and
  reload the extension.

## How It Works

When you click the extension icon:
1. Captures a screenshot of the active tab (`chrome.tabs.captureVisibleTab`)
2. Extracts the rendered HTML (`chrome.scripting.executeScript`)
3. POSTs both to `http://localhost:9876/capture`
4. If the response contains a pending JS script (queued by Claude for variant
   preview), executes it on the page and captures again

The extension only talks to localhost — nothing leaves your machine.

## License

MIT

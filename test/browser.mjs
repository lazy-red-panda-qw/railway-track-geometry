import { chromium } from 'playwright';

export function launchBrowser() {
  const channel = process.env.RAILFORM_BROWSER ?? 'chrome';
  return chromium.launch({ channel, headless: true });
}

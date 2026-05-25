import { chromium } from '@playwright/test';
import path from 'node:path';
import fs from 'node:fs';

const AUTH_FILE = path.resolve('playwright/.auth/zhihu.json');
const USER_DATA_DIR = path.resolve('playwright/.profile');

async function main() {
  fs.mkdirSync(path.dirname(AUTH_FILE), { recursive: true });
  fs.mkdirSync(USER_DATA_DIR, { recursive: true });

  console.log('启动浏览器...');

  const context = await chromium.launchPersistentContext(USER_DATA_DIR, {
    headless: false,
    viewport: { width: 1440, height: 960 },
    locale: 'zh-CN',
  });

  const page = await context.newPage();
  await page.goto('https://www.zhihu.com/signin');

  console.log('请在浏览器中登录知乎');
  console.log('脚本会自动检测登录状态并保存...\n');

  // 轮询检测：URL 不再是 signin 页面即视为已登录
  await page.waitForURL((url) => !url.href.includes('signin'), {
    timeout: 300_000, // 5 分钟
  });

  // 再等 2 秒确保 cookie 完全写入
  await page.waitForTimeout(2000);

  await context.storageState({ path: AUTH_FILE });
  console.log(`登录态已保存到 ${AUTH_FILE}`);

  await context.close();
  process.exit(0);
}

main();

import { execSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import { resolve } from 'node:path';

const filePath = process.argv[2];

if (!filePath) {
  console.log('用法: node scripts/run.mjs <你的文章.md>');
  console.log('例如: node scripts/run.mjs C:/Obsidian/notes/今天写的文章.md');
  process.exit(1);
}

const abs = resolve(filePath);

if (!existsSync(abs)) {
  console.log(`文件不存在: ${abs}`);
  process.exit(1);
}

if (!abs.endsWith('.md')) {
  console.log('警告: 文件后缀不是 .md，仍将尝试处理');
}

console.log(`文章: ${abs}`);
console.log('正在运行...\n');

try {
  execSync(`npx playwright test src/tests/zhihu-note.spec.ts --project=chromium --headed --grep "将 Obsidian"`, {
    stdio: 'inherit',
    cwd: new URL('..', import.meta.url).pathname,
    env: { ...process.env, ZHIHU_ARTICLE_PATH: abs },
  });
} catch {
  process.exit(1);
}

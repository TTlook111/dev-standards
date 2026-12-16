import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import {
  appendFileSync,
  cpSync,
  existsSync,
  linkSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  realpathSync,
  rmSync,
  statSync,
  symlinkSync,
  unlinkSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { run } from '../dev-standards.mjs';

const base = fileURLToPath(new URL('../', import.meta.url));
const manifest = '.dev-standards/manifest.json';

/**
 * 每个用例只修改独立临时目录。需要模拟新版时复制模板，不修改开发仓库。
 */
function fixture(t) {
  const parent = realpathSync.native(tmpdir());
  const dir = mkdtempSync(join(parent, 'standards-test-'));
  t.after(() => {
    // 只清理本次创建的目录，不跟随被替换的路径。
    assert.equal(dirname(realpathSync.native(dir)), parent);
    assert.equal(realpathSync.native(dir), dir);
    rmSync(dir, { recursive: true });
  });
  const target = join(dir, '项目 A');
  const output = [];
  t.mock.method(console, 'log', (line) => output.push(line));
  return { dir, target, output };
}

/**
 * 读取同步后项目的文件，断言使用实际文件内容。
 */
function read(root, path) {
  return readFileSync(join(root, path), 'utf8');
}

/**
 * 只复制同步命令需要的输入，便于在用例中修改模板版本。
 */
function copyTemplate(dir) {
  const next = join(dir, '模板');
  mkdirSync(next);
  for (const path of ['docs', 'configs', 'AGENTS.md', 'CLAUDE.md', '.gitignore']) {
    cpSync(join(base, path), join(next, path), { recursive: true });
  }
  return next;
}

test('命令行支持预览、带空格的目标路径与错误退出码', (t) => {
  const { target } = fixture(t);
  const cli = join(base, 'dev-standards.mjs');
  const preview = spawnSync(process.execPath, [cli, 'init', target, '--dry-run'], {
    encoding: 'utf8',
  });
  assert.equal(preview.status, 0);
  assert.match(preview.stdout, /AGENTS.md/);
  assert.ok(!existsSync(target));
  assert.equal(spawnSync(process.execPath, [cli, 'update', target]).status, 1);
  assert.equal(run(['--help']), 0);
});

test('空项目可直接初始化，重复执行不重写文件，所有入口和链接可达', (t) => {
  const { target, output } = fixture(t);
  assert.equal(run(['init', target]), 0);
  const installed = JSON.parse(read(target, manifest));
  assert.deepEqual(installed.stacks, ['frontend', 'java', 'python']);
  assert.ok(!existsSync(join(target, 'examples')));
  assert.ok(!existsSync(join(target, '.git')));
  assert.ok(existsSync(join(target, 'tools/check-project.ps1')));
  assert.match(read(target, 'docs/项目概况.md'), /项目 A/);
  const modified = statSync(join(target, manifest)).mtimeMs;
  assert.equal(run(['init', target]), 0);
  assert.equal(run(['update', target]), 0);
  assert.match(output.at(-1), /已写入 0 个文件/);
  assert.equal(statSync(join(target, manifest)).mtimeMs, modified);
});

for (const stack of ['core', 'frontend', 'java', 'python', 'frontend,java']) {
  test(`按 ${stack} 裁剪导航，保留的文档链接都能打开`, (t) => {
    const { target } = fixture(t);
    run(['init', target, '--stack', stack]);
    const files = JSON.parse(read(target, manifest)).files;
    for (const file of Object.keys(files).filter((name) => name.endsWith('.md'))) {
      // 只核对项目内部链接，忽略外部资料。
      for (const [, link] of read(target, file).matchAll(/\]\((?!https?:)([^)]+)\)/g)) {
        assert.ok(existsSync(resolve(target, dirname(file), link)), `${file} -> ${link}`);
      }
    }
    assert.equal('docs/backend/Java编码规范.md' in files, stack.includes('java'));
    assert.equal('docs/backend/Python编码规范.md' in files, stack.includes('python'));
    assert.equal('docs/frontend/界面规范.md' in files, stack.includes('frontend'));
  });
}

test('从实际工程清单发现技术栈，跳过依赖目录，保留已有入口与业务文档', (t) => {
  const { target, output } = fixture(t);
  const originals = [
    'README.md',
    'AGENTS.md',
    'CLAUDE.md',
    '.gitignore',
    'docs/README.md',
    'docs/product/modules/orders.md',
    'tools/check-project.ps1',
    'package.json',
    '服务端/pom.xml',
    'node_modules/pyproject.toml',
  ];
  for (const path of originals) {
    mkdirSync(dirname(join(target, path)), { recursive: true });
    writeFileSync(join(target, path), '已有内容');
  }
  run(['init', target]);
  run(['update', target]);
  for (const path of originals) assert.equal(read(target, path), '已有内容');
  assert.ok(output.includes('保留  AGENTS.md'));
  assert.match(read(target, 'docs/项目概况.md'), /服务端/);
  assert.deepEqual(JSON.parse(read(target, manifest)).stacks, ['frontend', 'java']);
  assert.ok(!existsSync(join(target, '.dev-standards/configs/python')));
});

test('升级只替换未改动文件，允许预览、核对冲突和后续持续升级', (t) => {
  const { dir, target, output } = fixture(t);
  const next = copyTemplate(dir);
  // 既有概况属于项目，即使模板后来发生变化也不接管。
  mkdirSync(join(target, 'docs'), { recursive: true });
  writeFileSync(join(next, 'configs/frontend/.env.local'), '仅供本机使用');
  writeFileSync(join(target, 'docs/项目概况.md'), '业务项目概况');
  run(['init', target], next);
  assert.ok(!existsSync(join(target, '.dev-standards/configs/frontend/.env.local')));
  const original = read(target, manifest);
  const rule = 'docs/frontend/界面规范.md';
  const local = '项目定制宽度';
  writeFileSync(join(target, rule), local);
  unlinkSync(join(target, 'CLAUDE.md'));
  writeFileSync(join(target, 'AGENTS.md'), read(target, 'AGENTS.md').replace(/\r?\n/g, '\r\n'));
  // 模板同时改动两份文件，并新增独立规范。
  appendFileSync(join(next, rule), '\n新版通用规则');
  appendFileSync(join(next, 'AGENTS.md'), '\n新增协作规则');
  writeFileSync(join(next, 'docs/engineering/新增.md'), '新增规范');
  assert.equal(run(['update', target, '--dry-run'], next), 2);
  assert.equal(read(target, manifest), original);
  assert.ok(!existsSync(join(target, 'docs/engineering/新增.md')));
  assert.equal(run(['update', target], next), 2);
  assert.match(read(target, 'AGENTS.md'), /新增协作规则/);
  assert.equal(read(target, 'docs/engineering/新增.md'), '新增规范');
  assert.equal(read(target, 'docs/项目概况.md'), '业务项目概况');
  assert.ok(!existsSync(join(target, 'CLAUDE.md')));
  assert.equal(read(target, rule), local);
  assert.ok(output.some((line) => line.startsWith('冲突') && line.includes(rule)));
  assert.throws(() => run(['update', target, '--accept', 'AGENTS.md'], next), /当前冲突/);
  assert.equal(run(['update', target, '--accept', rule], next), 0);
  assert.equal(run(['update', target], next), 0);
  assert.equal(read(target, rule), local);
  const clean = join(dir, '同版新项目');
  run(['init', clean], next);
  assert.equal(
    JSON.parse(read(target, manifest)).revision,
    JSON.parse(read(clean, manifest)).revision,
  );
  // 核对一次不代表授权下一版自动覆盖个性化正文。
  appendFileSync(join(next, rule), '\n再更新');
  assert.equal(run(['update', target], next), 2);
  assert.equal(read(target, rule), local);
});

test('项目主动裁剪的内容不自动恢复，模板移除的文档不删除项目副本', (t) => {
  const { dir, target } = fixture(t);
  const next = copyTemplate(dir);
  run(['init', target], next);
  unlinkSync(join(target, 'docs/项目概况.md'));
  unlinkSync(join(target, 'tools/check-coverage.ps1'));
  const rule = 'docs/architecture/文件与附件.md';
  unlinkSync(join(next, rule));
  appendFileSync(join(next, 'configs/check-coverage.ps1'), '\n# 新版');
  assert.equal(run(['update', target], next), 2);
  assert.equal(existsSync(join(target, 'tools/check-coverage.ps1')), false);
  assert.equal(existsSync(join(target, 'docs/项目概况.md')), false);
  assert.ok(existsSync(join(target, rule)));
});

test('遇到链接或文件类型冲突时，在写入第一份文件之前停止', (t) => {
  const { dir, target } = fixture(t);
  mkdirSync(target);
  const outside = join(dir, 'outside');
  mkdirSync(outside);
  symlinkSync(outside, join(target, 'tools'), 'junction');
  assert.throws(() => run(['init', target]), /链接路径/);
  assert.ok(!existsSync(join(target, 'AGENTS.md')));
  assert.ok(!existsSync(join(outside, 'check-project.ps1')));
  writeFileSync(join(target, 'docs'), '普通文件');
  assert.throws(() => run(['init', target]), /文件和目录冲突/);
  linkSync(join(target, 'docs'), join(target, 'AGENTS.md'));
  assert.throws(() => run(['init', target]), /链接路径/);
});

test('错误参数、受保护目录和损坏的清单都不能成为写入依据', (t) => {
  const { target } = fixture(t);
  assert.throws(() => run(['init', base]), /模板仓库/);
  assert.throws(() => run(['init', join(target, '.git', 'hooks')]), /目录不可用/);
  assert.throws(() => run(['update', target]), /请先 init/);
  assert.throws(() => run(['init', target, '--stack', '../docs']), /无效/);
  assert.throws(() => run(['update', target, '--stack', 'java']), /node dev-standards/);
  assert.throws(() => run(['init']), /node dev-standards/);
  run(['init', target]);
  const stored = JSON.parse(read(target, manifest));
  stored.files['AGENTS.md'] = '损坏的基线';
  writeFileSync(join(target, manifest), JSON.stringify(stored));
  assert.throws(() => run(['update', target]), /清单无效/);
});

import { createHash, randomUUID } from 'node:crypto';
import {
  lstatSync,
  mkdirSync,
  readFileSync,
  readdirSync,
  realpathSync,
  renameSync,
  writeFileSync,
} from 'node:fs';
import { basename, dirname, join, parse, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';

const source = dirname(fileURLToPath(import.meta.url));
const stateFile = '.dev-standards/manifest.json';
const overview = 'docs/项目概况.md';
const markers = { frontend: 'package.json', java: 'pom.xml', python: 'pyproject.toml' };
// 只分发可公开的配置片段，避免夹带本机环境文件。
const fragments = {
  frontend: ['.prettierrc.json', 'eslint.config.mjs', 'package.fragment.json'],
  java: ['lombok.config', 'plugins.xml'],
  python: ['pyproject.fragment.toml'],
};
const usage = `node dev-standards.mjs init <目标目录> [--stack frontend,java,python|all|core] [--dry-run]
node dev-standards.mjs update <目标目录> [--dry-run] [--accept <已核对的相对路径>]`;

/**
 * Git 在不同机器上可能转换换行符。其他内容变化一律视为有效修改。
 */
function digest(text) {
  return createHash('sha256').update(text.replaceAll('\r\n', '\n')).digest('hex');
}

/**
 * 相同规则集无论是全新安装还是逐次升级，都生成相同版本标识。
 */
function revisionOf(files) {
  const entries = Object.keys(files)
    .sort()
    .map((name) => [name, files[name]]);
  return digest(JSON.stringify(entries)).slice(0, 12);
}

/**
 * 文件列表由本仓库生成。逐层拒绝链接，避免写入目标之外或覆盖共享硬链接。
 */
function inspect(path) {
  const stat = lstatSync(path, { throwIfNoEntry: false });
  if (stat?.isSymbolicLink() || (stat?.isFile() && stat.nlink > 1)) {
    throw new Error(`请先核对链接路径，未写入 ${path}`);
  }
  return stat;
}

/**
 * 所有路径在写入前完成检查，目录、特殊文件与同名文件不得混用。
 */
function readTarget(root, name) {
  const file = join(root, name);
  let path = root;
  for (const part of name.split('/')) {
    path = join(path, part);
    const stat = inspect(path);
    if (!stat) return undefined;
    if (path === file ? !stat.isFile() : !stat.isDirectory()) {
      throw new Error(`文件和目录冲突：${path}`);
    }
  }
  return readFileSync(path, 'utf8');
}

/**
 * 仅读取根目录和一级工程的清单位置，不加载目标项目的代码和依赖。
 */
function discover(root) {
  const paths = {};
  if (!inspect(root)) return paths;
  const children = readdirSync(root, { withFileTypes: true })
    .filter(
      (entry) =>
        entry.isDirectory() &&
        !entry.name.startsWith('.') &&
        !['node_modules', 'target', 'dist', 'build', 'output'].includes(entry.name),
    )
    .map((entry) => entry.name);
  for (const [stack, marker] of Object.entries(markers)) {
    const dirs = ['.', ...children].filter((dir) =>
      lstatSync(join(root, dir, marker), { throwIfNoEntry: false })?.isFile(),
    );
    if (dirs.length) paths[stack] = dirs;
  }
  return paths;
}

/**
 * 选择独立可用的规则集。仅收集规范目录的直属文档，业务专题和示例工程不参与同步。
 */
function templates(base, stacks) {
  const files = new Map();
  const omitted = new Set();
  for (const name of ['AGENTS.md', 'CLAUDE.md', '.gitignore', 'docs/README.md']) {
    files.set(name, name);
  }
  for (const group of ['engineering', 'architecture', 'frontend', 'backend']) {
    for (const file of readdirSync(join(base, 'docs', group)).sort()) {
      if (!file.endsWith('.md')) continue;
      const name = `docs/${group}/${file}`;
      // Java 与 Python 在来源仓库共用 backend 分类。
      const stack =
        group === 'backend' ? (/^(Python|模型适配)/.test(file) ? 'python' : 'java') : group;
      if (Object.hasOwn(markers, stack) && !stacks.includes(stack)) {
        omitted.add(`${group}/${file}`);
      } else {
        files.set(name, name);
      }
    }
  }
  for (const file of ['check-project.ps1', 'check-coverage.ps1']) {
    files.set(`tools/${file}`, `configs/${file}`);
  }
  // 按技术栈附带参考配置，绝不直接重写目标工程的构建清单。
  for (const stack of stacks) {
    for (const file of fragments[stack]) {
      files.set(`.dev-standards/configs/${stack}/${file}`, `configs/${stack}/${file}`);
    }
  }
  const result = new Map();
  for (const [name, relative] of files) {
    let text = readTarget(base, relative)?.replaceAll('\r\n', '\n');
    if (!text) throw new Error(`模板缺失或内容为空：${relative}`);
    if (name === 'docs/README.md') {
      // 只裁剪导航中未安装的专题行，保留目录使用说明。
      text = text
        .split('\n')
        .filter((line) => ![...omitted].some((link) => line.includes(`](${link})`)))
        .join('\n');
    }
    result.set(name, text);
  }
  return result;
}

/**
 * 项目概况首次生成后由项目自行维护，升级永远不写入。
 */
function projectOverview(base, root, paths, stacks) {
  const labels = { 前端: 'frontend', 后端: 'java', 'Python 服务或执行器': 'python' };
  return readTarget(base, overview)
    .replace('# 项目概况', () => `# ${basename(root)} 项目概况`)
    .replace('初始化时替换下方提示，删去不适用的行。', '按实际工程补齐待确认项。')
    .replace(/^\| (前端|后端|Python 服务或执行器) \| .*\r?\n/gm, (line, label) => {
      const stack = labels[label];
      if (!stacks.includes(stack)) return '';
      if (!paths[stack]) return line;
      const targets = paths[stack].map((dir) => dir.replaceAll('|', '\\|')).join('、');
      return `| ${label} | ${markers[stack]} | ${targets} | 待确认 | 待确认 |\n`;
    });
}

/**
 * 先计算全部差异。仅当目标仍匹配上次模板内容时自动升级，冲突保留旧基线。
 */
export function run(args, base = source) {
  const { positionals, values } = parseArgs({
    args,
    allowPositionals: true,
    options: {
      stack: { type: 'string' },
      'dry-run': { type: 'boolean' },
      accept: { type: 'string' },
      help: { type: 'boolean' },
    },
  });
  if (values.help) {
    console.log(usage);
    return 0;
  }
  const [action, target] = positionals;
  if (
    positionals.length !== 2 ||
    !target ||
    !['init', 'update'].includes(action) ||
    (action === 'init' ? values.accept !== undefined : values.stack !== undefined)
  ) {
    throw new Error(usage);
  }
  const root = resolve(target);
  if (
    root === parse(root).root ||
    (inspect(root) && realpathSync.native(root) === realpathSync.native(base))
  ) {
    throw new Error('目标不能是模板仓库或磁盘根目录');
  }
  // 目标路径含链接或位于 .git 内时拒绝运行。
  for (let dir = root; dir !== dirname(dir); dir = dirname(dir)) {
    if (basename(dir).toLowerCase() === '.git' || inspect(dir)?.isDirectory() === false) {
      throw new Error(`目标目录不可用：${dir}`);
    }
  }
  const previous = readTarget(root, stateFile);
  if (action === 'update' && previous === undefined) throw new Error('缺少版本清单，请先 init');
  const paths = action === 'init' ? discover(root) : {};
  const selected = values.stack ?? (Object.keys(paths).join(',') || 'all');
  const state =
    previous === undefined
      ? {
          schema: 1,
          stacks:
            selected === 'core'
              ? []
              : selected === 'all'
                ? Object.keys(markers)
                : selected.split(','),
          files: {},
        }
      : JSON.parse(previous);
  if (
    state?.schema !== 1 ||
    !Array.isArray(state.stacks) ||
    state.stacks.some((stack) => typeof stack !== 'string' || !Object.hasOwn(markers, stack)) ||
    !state.files ||
    typeof state.files !== 'object' ||
    Array.isArray(state.files) ||
    (previous !== undefined && state.revision !== revisionOf(state.files))
  ) {
    throw new Error('技术栈或版本清单无效，请核对后重试');
  }
  if (action === 'init' && previous !== undefined) {
    console.log('已初始化，升级请使用 update。');
    return 0;
  }
  const plan = [];
  let conflicts = 0;
  let accepted = false;
  const contents = templates(base, state.stacks);
  if (action === 'init') contents.set(overview, projectOverview(base, root, paths, state.stacks));
  for (const [name, text] of contents) {
    const local = readTarget(root, name);
    const before = state.files[name];
    const next = digest(text);
    const current = local === undefined ? undefined : digest(local);
    // 已有文件和主动删除的文件均属于项目，不能被下次升级悄悄恢复。
    if (current !== next && current !== before) {
      if (before !== undefined && before !== next) {
        // 仅在用户核对后记录新模板基线，不把个性化正文当成可覆盖内容。
        if (values.accept !== name) {
          console.log(`冲突  ${name}（保留项目版本）`);
          conflicts++;
          continue;
        }
        accepted = true;
      }
      console.log(`保留  ${name}`);
    } else if (current !== next) {
      plan.push({ name, text, local });
    }
    if (name !== overview) state.files[name] = next;
  }
  if (values.accept !== undefined && !accepted)
    throw new Error('--accept 必须指定当前冲突清单中的路径');
  // 清单记录各文件实际已处理的模板内容，不信任清单中的路径来安排写入。
  const revision = revisionOf(state.files);
  const manifest = JSON.stringify({ ...state, revision }, null, 2) + '\n';
  if (previous?.replaceAll('\r\n', '\n') !== manifest)
    plan.push({ name: stateFile, text: manifest, local: previous });
  console.log(
    `${values['dry-run'] ? '预览' : action}  ${root}  [${state.stacks.join(',') || 'core'}]  ${revision}`,
  );
  for (const { name, text, local } of plan) {
    console.log(`${local === undefined ? '新增' : '更新'}  ${name}`);
    if (values['dry-run']) continue;
    // 写前复核，清单最后落盘。替换单文件时避免中断留下半份正文。
    if (readTarget(root, name) !== local) throw new Error(`文件已变化，请重新核对：${name}`);
    const file = join(root, name);
    mkdirSync(dirname(file), { recursive: true });
    if (local === undefined) {
      writeFileSync(file, text, { flag: 'wx' });
    } else {
      const temp = file + '.' + randomUUID() + '.tmp';
      writeFileSync(temp, text, { flag: 'wx' });
      renameSync(temp, file);
    }
  }
  console.log(
    `${values['dry-run'] ? '计划写入' : '已写入'} ${plan.length} 个文件，冲突 ${conflicts} 个。`,
  );
  if (action === 'init') console.log('请核对 docs/项目概况.md。已保留的同名入口需按项目约定合并。');
  if (conflicts) console.log('核对并手动合并后，用 update 加 --accept 相对路径记录决定。');
  return conflicts ? 2 : 0;
}

// 命令行只对外报告可操作的错误，退出码 2 表示需核对的冲突。
if (process.argv[1] && realpathSync.native(process.argv[1]) === fileURLToPath(import.meta.url)) {
  try {
    process.exitCode = run(process.argv.slice(2));
  } catch (error) {
    console.error(error.message);
    process.exitCode = 1;
  }
}

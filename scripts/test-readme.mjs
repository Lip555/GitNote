import { pathToFileURL } from 'node:url';
const mod = await import(pathToFileURL(process.env.TEMP + '/readme.mjs').href);
const { extractInstallCommand, renderMarkdown } = mod;

let pass = 0;
let fail = 0;
function assert(name, cond, extra = '') {
  if (cond) { pass++; console.log('PASS', name); }
  else { fail++; console.log('FAIL', name, extra); }
}

// 命令解析
const md1 = '# Demo\n\n```bash\nnpm install demo-cli\n```\n';
assert('npm install 解析', extractInstallCommand(md1) === 'npm install demo-cli', extractInstallCommand(md1));
const md2 = 'Install with `pip install mypkg==1.0`';
assert('pip 解析', extractInstallCommand(md2) === 'pip install mypkg', extractInstallCommand(md2));
const md3 = 'cargo install fasttool\n';
assert('cargo 解析', extractInstallCommand(md3) === 'cargo install fasttool', extractInstallCommand(md3));
const md4 = '# 没有命令';
assert('无命令返回 null', extractInstallCommand(md4) === null);

// Markdown 渲染
const md = `# Title

Hello **world** and [link](./docs/guide.md).

\`\`\`ts
const x = 1;
\`\`\`

- a
- b

![badge](./img/logo.png)

<img src=x onerror=alert(1)>

> quote`;
const html = renderMarkdown(md, 'owner/repo', 'main');
assert('标题', html.includes('<h1>Title</h1>'));
assert('粗体', html.includes('<strong>world</strong>'));
assert('代码块', html.includes('<pre><code>const x = 1;</code></pre>'));
assert('列表', html.includes('<ul><li>a</li><li>b</li></ul>'));
assert('相对图片重写 raw', html.includes('https://raw.githubusercontent.com/owner/repo/main/img/logo.png'));
assert('相对链接重写', html.includes('https://github.com/owner/repo/blob/main/docs/guide.md'));
assert('HTML 转义防 XSS', html.includes('&lt;img src=x onerror=alert(1)&gt;'), html);
assert('引用', html.includes('<blockquote>quote</blockquote>'));

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);

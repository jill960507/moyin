// 產生單檔測試頁：node tools/smoke-ribbon/build.js <輸出資料夾>
// 正式版和 PR 24 的程式固定從 git 取出，之後 main 改了，也能重做同一份比較。
const fs = require('fs'), os = require('os'), path = require('path');
const { execFileSync } = require('child_process');
const { createRequire } = require('module');
const esbuild = createRequire(path.join(process.cwd(), 'x.js'))('esbuild');

const out = path.resolve(process.argv[2] ?? 'smoke-ribbon-page');
const refs = { main: '6f696c7', pr24: 'b737339' };
const temp = fs.mkdtempSync(path.join(os.tmpdir(), 'smoke-ribbon-'));
const alias = {}, define = { 'import.meta.url': '"https://x.invalid/"' };
for (const [name, ref] of Object.entries(refs)) {
  const dir = path.join(temp, name);
  fs.mkdirSync(dir);
  const tar = execFileSync('git', ['-C', path.join(__dirname, '../..'), 'archive', `${ref}:docs`, 'js', 'pkg'], { maxBuffer: 1 << 28 });
  execFileSync('tar', ['x', '-C', dir], { input: tar });
  alias[name] = dir;
  const wasm = fs.readFileSync(path.join(dir, 'pkg/ink_web_bg.wasm')).toString('base64');
  define[name === 'main' ? 'WASM_MAIN' : 'WASM_D'] = JSON.stringify(wasm);
}
const { outputFiles } = esbuild.buildSync({
  entryPoints: [path.join(__dirname, 'app.js')], bundle: true, format: 'esm', write: false, charset: 'utf8', alias, define,
});
const code = outputFiles[0].text;
if (code.includes('</script')) throw Error('程式裡有 </script，不能直接放進 HTML');
fs.mkdirSync(out, { recursive: true });
fs.writeFileSync(path.join(out, 'index.html'),
  fs.readFileSync(path.join(__dirname, 'page.html'), 'utf8').replace('/*APP*/', () => code));
fs.rmSync(temp, { recursive: true });
console.log(path.join(out, 'index.html'));

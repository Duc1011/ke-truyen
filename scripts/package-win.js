const fs = require('node:fs');
const path = require('node:path');
const { execFileSync } = require('node:child_process');
const manifest = require('../package.json');

if (process.platform !== 'win32' || process.arch !== 'x64') {
  throw new Error('Lệnh đóng gói yêu cầu Windows x64.');
}

const root = path.join(__dirname, '..');
const runtime = path.dirname(require('electron'));
const output = path.join(root, 'release');
const folderName = 'Ke-Truyen-win-x64';
const zipName = 'Ke-Truyen-' + manifest.version + '-win-x64.zip';
fs.mkdirSync(output, { recursive: true });
const stage = fs.mkdtempSync(path.join(output, 'build-'));
const folder = path.join(stage, folderName);
const resources = path.join(folder, 'resources', 'app');
fs.cpSync(runtime, folder, {
  recursive: true,
  filter: source => path.basename(source) !== 'default_app.asar',
});
fs.renameSync(path.join(folder, 'electron.exe'), path.join(folder, 'Ke Truyen.exe'));
fs.mkdirSync(resources, { recursive: true });
fs.cpSync(path.join(root, 'src'), path.join(resources, 'src'), { recursive: true });
fs.writeFileSync(path.join(resources, 'package.json'), JSON.stringify({
  name: manifest.name, productName: manifest.productName, version: manifest.version, main: manifest.main,
}, null, 2) + '\n');
fs.copyFileSync(path.join(root, 'README.md'), path.join(folder, 'Huong dan.md'));

const archive = path.join(stage, zipName);
execFileSync('tar.exe', ['-a', '-c', '-f', zipName, folderName], { cwd: stage, stdio: 'inherit' });
fs.copyFileSync(archive, path.join(output, zipName));
fs.unlinkSync(archive);
console.log('Thư mục chạy thử ' + folder);
console.log('Bản ZIP ' + path.join(output, zipName));

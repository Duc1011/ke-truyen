const fs = require('node:fs');
const path = require('node:path');
const { execFileSync } = require('node:child_process');
const { Data, NtExecutable, NtExecutableResource, Resource } = require('resedit');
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
const executable = path.join(folder, 'Ke Truyen.exe');
fs.cpSync(runtime, folder, {
  recursive: true,
  filter: source => path.basename(source) !== 'default_app.asar',
});
fs.renameSync(path.join(folder, 'electron.exe'), executable);
const image = NtExecutable.from(fs.readFileSync(executable));
const windowsResources = NtExecutableResource.from(image);
const iconGroups = Resource.IconGroupEntry.fromEntries(windowsResources.entries);
if (iconGroups.length !== 1) throw new Error('Không tìm thấy nhóm biểu tượng mặc định của tệp Windows.');
const [iconGroup] = iconGroups;
const icon = Data.IconFile.from(fs.readFileSync(path.join(root, 'src', 'ui', 'assets', 'icon.ico')));
Resource.IconGroupEntry.replaceIconsForResource(windowsResources.entries, iconGroup.id, iconGroup.lang,
  icon.icons.map(item => item.data));
for (const version of Resource.VersionInfo.fromEntries(windowsResources.entries)) {
  for (const language of version.getAllLanguagesForStringValues()) {
    version.setStringValues(language, {
      FileDescription: manifest.productName,
      ProductName: manifest.productName,
      InternalName: 'KeTruyen',
      OriginalFilename: path.basename(executable),
    });
  }
  version.outputToResourceEntries(windowsResources.entries);
}
windowsResources.outputResource(image);
fs.writeFileSync(executable, Buffer.from(image.generate()));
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

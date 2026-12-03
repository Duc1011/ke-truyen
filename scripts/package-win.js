const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');
const { execFileSync } = require('node:child_process');
const { randomUUID } = require('node:crypto');
const { createPackage } = require('@electron/asar');
const { flipFuses, FuseVersion, FuseV1Options } = require('@electron/fuses');
const { Data, NtExecutable, NtExecutableResource, Resource } = require('resedit');
const manifest = require('../package.json');

if (process.platform !== 'win32' || process.arch !== 'x64') {
  throw new Error('Lệnh đóng gói yêu cầu Windows x64.');
}

const root = path.join(__dirname, '..');
const runtime = path.dirname(require('electron'));
const output = path.join(fs.realpathSync(root), 'release');
const folderName = 'Ke-Truyen-win-x64';
const zipName = 'Ke-Truyen-' + manifest.version + '-win-x64.zip';
fs.mkdirSync(output, { recursive: true });
if (fs.realpathSync(output) !== output) {
  throw new Error('Thư mục release phải nằm trực tiếp trong dự án.');
}
const locales = new Set(['vi.pak', 'en-US.pak']);

function cleanBuild(target) {
  const info = fs.lstatSync(target, { throwIfNoEntry: false });
  if (!info) return true;
  if (!info.isDirectory() || path.dirname(fs.realpathSync(target)) !== output) {
    throw new Error('Đường dẫn cần dọn phải là thư mục trong release.');
  }
  const retired = path.join(output, '.ke-truyen-retired-' + randomUUID());
  try {
    fs.renameSync(target, retired);
  } catch (error) {
    if (!['EPERM', 'EBUSY', 'EACCES'].includes(error.code)) throw error;
    return false;
  }
  if (path.dirname(fs.realpathSync(retired)) !== output) throw new Error('Thư mục đã chuyển nằm ngoài release.');
  fs.rmSync(retired, { recursive: true, force: true, maxRetries: 2 });
  return true;
}

function publishFolder(folder) {
  const preferred = path.join(output, folderName);
  const alternate = path.join(output, zipName.slice(0, -4));
  const destination = cleanBuild(preferred) ? preferred : alternate;
  if (destination === alternate && !cleanBuild(alternate)) {
    console.warn('Hai thư mục chạy thử đang được sử dụng. Hãy giải nén bản ZIP mới.');
    return '';
  }
  if (destination === alternate) console.warn('Thư mục chạy thử cũ đang được sử dụng. Đã dùng thư mục theo phiên bản.');
  else if (!cleanBuild(alternate)) console.warn('Chưa dọn được thư mục chạy thử theo phiên bản vì đang được sử dụng.');
  fs.renameSync(folder, destination);
  return destination;
}

function brandExecutable(executable) {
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
}

async function build() {
  for (const item of fs.readdirSync(output, { withFileTypes: true })) {
    if (item.isDirectory() && item.name.startsWith('build-')) cleanBuild(path.join(output, item.name));
  }
  const stage = fs.mkdtempSync(path.join(output, '.ke-truyen-build-'));
  const packageDir = fs.mkdtempSync(path.join(os.tmpdir(), 'ke-truyen-asar-'));
  const folder = path.join(stage, folderName);
  const executable = path.join(folder, 'Ke Truyen.exe');
  let published;
  try {
    fs.cpSync(runtime, folder, {
      recursive: true,
      filter: source => path.basename(source) !== 'default_app.asar' &&
        (path.dirname(source) !== path.join(runtime, 'locales') || locales.has(path.basename(source))),
    });
    fs.renameSync(path.join(folder, 'electron.exe'), executable);
    brandExecutable(executable);
    await flipFuses(executable, {
      version: FuseVersion.V1,
      [FuseV1Options.RunAsNode]: false,
      [FuseV1Options.EnableNodeOptionsEnvironmentVariable]: false,
      [FuseV1Options.EnableNodeCliInspectArguments]: false,
      [FuseV1Options.OnlyLoadAppFromAsar]: true,
    });
    fs.cpSync(path.join(root, 'src'), path.join(packageDir, 'src'), { recursive: true });
    fs.writeFileSync(path.join(packageDir, 'package.json'), JSON.stringify({
      name: manifest.name, productName: manifest.productName, version: manifest.version, main: manifest.main,
    }, null, 2) + '\n');
    await createPackage(packageDir, path.join(folder, 'resources', 'app.asar'));
    fs.copyFileSync(path.join(root, 'README.md'), path.join(folder, 'Huong dan.md'));
    execFileSync('tar.exe', ['-a', '-c', '-f', zipName, folderName], { cwd: stage, stdio: 'inherit' });
    fs.renameSync(path.join(stage, zipName), path.join(output, zipName));
    published = publishFolder(folder);
    for (const item of fs.readdirSync(output, { withFileTypes: true })) {
      if (item.isFile() && /^Ke-Truyen-.+-win-x64\.zip$/i.test(item.name) &&
          item.name.toLowerCase() !== zipName.toLowerCase()) {
        fs.unlinkSync(path.join(output, item.name));
      }
    }
  } finally {
    if (path.dirname(fs.realpathSync(packageDir)) === fs.realpathSync(os.tmpdir())) {
      fs.rmSync(packageDir, { recursive: true, force: true });
    }
    if (path.dirname(fs.realpathSync(stage)) === output) {
      fs.rmSync(stage, { recursive: true, force: true, maxRetries: 2 });
    }
  }
  if (published) console.log('Thư mục chạy thử ' + published);
  console.log('Bản ZIP ' + path.join(output, zipName));
}

build().catch(error => {
  console.error(error);
  process.exitCode = 1;
});

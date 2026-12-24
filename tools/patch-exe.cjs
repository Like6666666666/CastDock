'use strict';

/**
 * Patch icon and version metadata into a packaged Windows executable
 * without needing wine/rcedit (pure JavaScript via resedit).
 *
 * Usage: node tools/patch-exe.cjs <path-to-exe> <path-to-ico>
 */
const fs = require('fs');
const path = require('path');
const ResEdit = require('resedit');

const exePath = process.argv[2];
const icoPath = process.argv[3];
if (!exePath || !icoPath) {
  console.error('Usage: node tools/patch-exe.cjs <exe> <ico>');
  process.exit(1);
}
const pkg = JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'package.json'), 'utf8'));
const [maj, min, pat] = pkg.version.split('.').map((n) => parseInt(n, 10) || 0);

const raw = fs.readFileSync(exePath);
const pe = ResEdit.NtExecutable.from(raw, { ignoreCert: true });
const res = ResEdit.NtExecutableResource.from(pe);

// 1. Version info
const vis = ResEdit.Resource.VersionInfo.fromEntries(res.entries);
if (!vis.length) throw new Error('No VERSIONINFO resource found');
for (const vi of vis) {
  const langs = vi.getAllLanguagesForStringValues();
  const lang = langs && langs.length ? langs[0] : { lang: 1033, codepage: 1200 };
  vi.setStringValues(lang, {
    ProductName: 'CastDock',
    FileDescription: 'CastDock 有线投屏采集台',
    CompanyName: 'CastDock',
    LegalCopyright: pkg.build?.copyright || 'Copyright © 2026 CastDock',
    FileVersion: `${maj}.${min}.${pat}.0`,
    ProductVersion: `${maj}.${min}.${pat}.0`,
    InternalName: 'CastDock',
    OriginalFilename: 'CastDock.exe',
  });
  vi.setFileVersion(maj, min, pat, 0, lang.lang);
  vi.setProductVersion(maj, min, pat, 0, lang.lang);
  vi.outputToResourceEntries(res.entries);
}

// 2. Application icon (replace icon group #1 with build/icon.ico images)
const iconFile = ResEdit.Data.IconFile.from(fs.readFileSync(icoPath));
const groupEntries = ResEdit.Resource.IconGroupEntry.fromEntries(res.entries);
const targetGroup = groupEntries.find((g) => g.id === 1) || groupEntries[0];
if (!targetGroup) throw new Error('No icon group resource found');
ResEdit.Resource.IconGroupEntry.replaceIconsForResource(
  res.entries,
  targetGroup.id,
  targetGroup.lang,
  iconFile.icons.map((i) => i.data),
);

res.outputResource(pe);
const out = Buffer.from(pe.generate());
fs.writeFileSync(exePath, out);
console.log(`Patched ${exePath}: version ${pkg.version}, ${iconFile.icons.length} icon sizes, ${(out.length / 1048576).toFixed(1)} MB`);

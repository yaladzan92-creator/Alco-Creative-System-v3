const fs = require('node:fs');
const path = require('node:path');
const { spawnSync } = require('node:child_process');

const root = path.resolve(__dirname, '..');
const staging = path.join(root, '.electron-build');
const output = path.join(root, 'dist-electron');

fs.rmSync(staging, { recursive: true, force: true });
fs.rmSync(output, { recursive: true, force: true });
fs.mkdirSync(staging, { recursive: true });
fs.cpSync(path.join(root, 'dist'), path.join(staging, 'dist'), { recursive: true });
fs.cpSync(path.join(root, 'electron'), path.join(staging, 'electron'), { recursive: true });
fs.copyFileSync(
  path.join(root, 'firebase-applet-config.json'),
  path.join(staging, 'firebase-applet-config.json'),
);
if (fs.existsSync(path.join(root, 'alco-creative-system.ico'))) {
  fs.copyFileSync(
    path.join(root, 'alco-creative-system.ico'),
    path.join(staging, 'alco-creative-system.ico'),
  );
}

const packageJson = {
  name: 'alco-creative-system-desktop',
  version: require('../package.json').version,
  description: 'ALCO Creative System desktop application',
  author: 'Aladzan Corpora',
  main: 'electron/main.cjs',
  build: {
    appId: 'com.alco.creative.system',
    productName: 'ALCO Creative System',
    executableName: 'ALCO Creative System',
    electronVersion: '44.1.1',
    directories: { output: '../dist-electron' },
    files: [
      'dist/**/*',
      'electron/**/*',
      'package.json',
      'firebase-applet-config.json',
      'alco-creative-system.ico',
    ],
    asar: true,
    asarUnpack: ['dist/**/*', 'firebase-applet-config.json'],
    win: {
      target: ['nsis'],
      icon: 'alco-creative-system.ico',
    },
    nsis: {
      oneClick: false,
      perMachine: false,
      allowToChangeInstallationDirectory: true,
      deleteAppDataOnUninstall: false,
      installerIcon: 'alco-creative-system.ico',
      uninstallerIcon: 'alco-creative-system.ico',
      artifactName: 'ALCO.Creative.System.Setup.${version}.${ext}',
    },
  },
};

fs.writeFileSync(
  path.join(staging, 'package.json'),
  `${JSON.stringify(packageJson, null, 2)}\n`,
);

const builder = path.join(root, 'node_modules', 'electron-builder', 'cli.js');
const result = spawnSync(process.execPath, [builder, '--win', '--projectDir', staging], {
  cwd: root,
  stdio: 'inherit',
});

fs.rmSync(staging, { recursive: true, force: true });
process.exit(result.status ?? 1);

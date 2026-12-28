import { cp, mkdir, mkdtemp, readdir, readFile, rm, stat, writeFile } from 'node:fs/promises';
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { deflateRawSync } from 'node:zlib';
import os from 'node:os';
import path from 'node:path';
import process from 'node:process';
import { fileURLToPath } from 'node:url';

const SUPPORTED_TARGETS = {
  'windows-x64': ['windows', 'amd64'],
  'windows-arm64': ['windows', 'arm64'],
  'darwin-arm64': ['darwin', 'arm64'],
  'darwin-x64': ['darwin', 'amd64'],
  'linux-x64': ['linux', 'amd64'],
  'linux-arm64': ['linux', 'arm64'],
};

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const manifest = JSON.parse(await readFile(path.join(root, 'manifest.json'), 'utf8'));
const dist = path.join(root, 'dist');
const target = parseTarget();
const version = process.env.DBX_PLUGIN_VERSION || manifest.version;
const executableName = target.startsWith('windows-') ? 'dbx-zentao.exe' : 'dbx-zentao';
const output = path.join(dist, `${manifest.id}-${version}-${target}.dbxp`);
const artifactMetadata = output.replace(/\.dbxp$/, '.artifact.json');

const CRC_TABLE = (() => {
  const table = new Int32Array(256);
  for (let i = 0; i < 256; i += 1) {
    let v = i;
    for (let b = 0; b < 8; b += 1) {
      v = (v & 1) !== 0 ? (v >>> 1) ^ 0xedb88320 : v >>> 1;
    }
    table[i] = v;
  }
  return table;
})();

async function main() {
  if (process.env.DBX_PLUGIN_SIGNING_KEY || process.env.DBX_PLUGIN_SIGNING_KEY_ID) {
    throw new Error('scripts/package-target.mjs only builds unsigned review candidates.');
  }
  if (!SUPPORTED_TARGETS[target]) {
    throw new Error(`Unsupported target "${target}". Supported: ${Object.keys(SUPPORTED_TARGETS).join(', ')}`);
  }

  const uiEntry = path.join(root, 'ui', 'index.html');
  await stat(uiEntry).catch(() => {
    throw new Error('ui/index.html not found. Run `pnpm --dir ui-src run build` first.');
  });

  const buildRoot = await mkdtemp(path.join(os.tmpdir(), 'dbx-zentao-package-'));
  const stage = path.join(buildRoot, 'stage');
  try {
    await mkdir(path.join(stage, 'bin', target), { recursive: true });
    await mkdir(dist, { recursive: true });

    const [goos, goarch] = SUPPORTED_TARGETS[target];
    const binaryDest = path.join(stage, 'bin', target, executableName);
    console.log(`Building Go sidecar for ${target} (${goos}/${goarch})...`);
    const result = spawnSync(
      'go',
      ['build', '-trimpath', '-ldflags', `-s -w -X main.buildVersion=${version}`, '-o', binaryDest, '.'],
      {
        cwd: path.join(root, 'backend'),
        stdio: 'inherit',
        env: { ...process.env, GOOS: goos, GOARCH: goarch, CGO_ENABLED: '0' },
      },
    );
    if (result.status !== 0) {
      throw new Error(`go build failed for ${target} (exit ${result.status})`);
    }

    await cp(path.join(root, 'assets'), path.join(stage, 'assets'), { recursive: true });
    await cp(path.join(root, 'ui'), path.join(stage, 'ui'), { recursive: true });
    await cp(path.join(root, 'LICENSE'), path.join(stage, 'LICENSE'));

    const staged = structuredClone(manifest);
    staged.version = version;
    staged.entrypoints = {
      ...staged.entrypoints,
      backend: { executable: `bin/${target}/${executableName}` },
    };
    await writeFile(path.join(stage, 'manifest.json'), `${JSON.stringify(staged, null, 2)}\n`);

    const files = await collectFiles(stage);
    const checksums = {
      algorithm: 'sha256',
      files: Object.fromEntries(files.map((f) => [f.name, sha256(f.data)])),
    };
    files.push({
      name: 'checksums.json',
      data: Buffer.from(JSON.stringify(checksums, null, 2), 'utf8'),
      mode: 0o644,
    });

    const zipBytes = writeDeterministicZip(files);
    await writeFile(output, zipBytes);

    const artifact = {
      target,
      url: path.basename(output),
      sha256: sha256(zipBytes),
      size: zipBytes.length,
    };
    await writeFile(artifactMetadata, `${JSON.stringify(artifact, null, 2)}\n`);

    console.log(`Success: Built ${output}`);
    console.log(`Metadata: ${artifactMetadata}`);
    console.log(`Files: ${files.length}, Size: ${zipBytes.length} bytes, SHA-256: ${artifact.sha256}`);
  } finally {
    await rm(buildRoot, { recursive: true, force: true });
  }
}

function parseTarget() {
  const args = process.argv.slice(2);
  const idx = args.indexOf('--target');
  if (idx >= 0 && args[idx + 1]) {
    return args[idx + 1].trim();
  }
  const envTarget = (process.env.DBX_PLUGIN_TARGET || '').trim();
  if (envTarget) return envTarget;
  const goos = { darwin: 'darwin', linux: 'linux', win32: 'windows' }[process.platform];
  const goarch = { arm64: 'arm64', x64: 'x64' }[process.arch];
  return `${goos}-${goarch}`;
}

function sha256(buf) {
  return createHash('sha256').update(buf).digest('hex');
}

function crc32(buf) {
  let crc = 0xffffffff;
  for (let i = 0; i < buf.length; i += 1) {
    crc = (crc >>> 8) ^ CRC_TABLE[(crc ^ buf[i]) & 0xff];
  }
  return (crc ^ 0xffffffff) >>> 0;
}

async function collectFiles(dir, prefix = '') {
  const entries = [];
  const children = (await readdir(dir, { withFileTypes: true })).sort((a, b) => a.name.localeCompare(b.name));
  for (const child of children) {
    const abs = path.join(dir, child.name);
    const name = prefix ? `${prefix}/${child.name}` : child.name;
    if (child.isDirectory()) {
      entries.push(...(await collectFiles(abs, name)));
      continue;
    }
    if (!child.isFile()) {
      throw new Error(`Unsupported package entry: ${name}`);
    }
    entries.push({
      name,
      data: await readFile(abs),
      mode: name.startsWith('bin/') ? 0o755 : 0o644,
    });
  }
  return entries;
}

function writeDeterministicZip(files) {
  const localParts = [];
  const centralParts = [];
  let offset = 0;

  // Fixed DOS timestamp: 1980-01-01 00:00:00
  const dosTime = 0x0000;
  const dosDate = 0x0021;

  for (const file of files) {
    const nameBuf = Buffer.from(file.name, 'utf8');
    const raw = file.data;
    const compressed = deflateRawSync(raw, { level: 9 });
    const useStore = compressed.length >= raw.length;
    const method = useStore ? 0 : 8;
    const body = useStore ? raw : compressed;
    const crc = crc32(raw);

    const local = Buffer.alloc(30);
    local.writeUInt32LE(0x04034b50, 0);
    local.writeUInt16LE(20, 4);
    local.writeUInt16LE(0x0800, 6); // UTF-8 filename flag
    local.writeUInt16LE(method, 8);
    local.writeUInt16LE(dosTime, 10);
    local.writeUInt16LE(dosDate, 12);
    local.writeUInt32LE(crc, 14);
    local.writeUInt32LE(body.length, 18);
    local.writeUInt32LE(raw.length, 22);
    local.writeUInt16LE(nameBuf.length, 26);
    local.writeUInt16LE(0, 28);

    localParts.push(local, nameBuf, body);

    const central = Buffer.alloc(46);
    central.writeUInt32LE(0x02014b50, 0);
    central.writeUInt16LE(0x0314, 4); // version made by: Unix
    central.writeUInt16LE(20, 6);
    central.writeUInt16LE(0x0800, 8); // UTF-8
    central.writeUInt16LE(method, 10);
    central.writeUInt16LE(dosTime, 12);
    central.writeUInt16LE(dosDate, 14);
    central.writeUInt32LE(crc, 16);
    central.writeUInt32LE(body.length, 20);
    central.writeUInt32LE(raw.length, 24);
    central.writeUInt16LE(nameBuf.length, 28);
    central.writeUInt16LE(0, 30);
    central.writeUInt16LE(0, 32);
    central.writeUInt16LE(0, 34);
    central.writeUInt16LE(0, 36);
    central.writeUInt32LE(((file.mode & 0xffff) << 16) >>> 0, 38);
    central.writeUInt32LE(offset, 42);

    centralParts.push(central, nameBuf);
    offset += local.length + nameBuf.length + body.length;
  }

  const centralDir = Buffer.concat(centralParts);
  const eocd = Buffer.alloc(22);
  eocd.writeUInt32LE(0x06054b50, 0);
  eocd.writeUInt16LE(0, 4);
  eocd.writeUInt16LE(0, 6);
  eocd.writeUInt16LE(files.length, 8);
  eocd.writeUInt16LE(files.length, 10);
  eocd.writeUInt32LE(centralDir.length, 12);
  eocd.writeUInt32LE(offset, 16);
  eocd.writeUInt16LE(0, 20);

  return Buffer.concat([...localParts, centralDir, eocd]);
}

main().catch((err) => {
  console.error(`error: ${err.message}`);
  process.exit(1);
});

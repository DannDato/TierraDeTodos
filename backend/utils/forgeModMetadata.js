import yauzl from 'yauzl';
import { parse } from 'smol-toml';

export const modUploadLimit = 64 * 1024 ** 2;
const metadataLimit = 256 * 1024;
const modId = /^[a-z][a-z0-9_]{1,63}$/;
const numericVersion = /^\d+(?:\.\d+)*$/;
const forgeFiles = ['META-INF/mods.toml', 'META-INF/MANIFEST.MF', 'META-INF/jarjar/metadata.json'];

export class ModValidationError extends Error {}

async function archiveEntries(zip, names, limit) {
  const entries = new Map();
  for await (const entry of zip.eachEntry()) {
    if (!names.includes(entry.fileName)) continue;
    if (entries.has(entry.fileName) || entry.uncompressedSize > limit) {
      throw new ModValidationError('El JAR tiene metadatos duplicados o demasiado grandes.');
    }
    const chunks = [];
    let bytes = 0;
    for await (const chunk of await zip.openReadStreamPromise(entry)) {
      bytes += chunk.length;
      if (bytes > limit) throw new ModValidationError('Los metadatos del JAR superan el límite.');
      chunks.push(chunk);
    }
    entries.set(entry.fileName, Buffer.concat(chunks));
  }
  return entries;
}

function readForgeMetadata(entries) {
  const toml = parse(entries.get(forgeFiles[0]).toString('utf8'));
  if (!['javafml', 'lowcodefml'].includes(toml.modLoader) || !Array.isArray(toml.mods) || !toml.mods.length) {
    throw new ModValidationError('El JAR no declara mods instalables con Forge.');
  }
  const manifest = entries.get(forgeFiles[1])?.toString('utf8').replace(/\r?\n /g, '') ?? '';
  const implementation = /^Implementation-Version:\s*([^\r\n]+)/im.exec(manifest)?.[1].trim();
  const modules = toml.mods.map(({ modId: id, version }) => {
    if (typeof id !== 'string' || !modId.test(id)) throw new ModValidationError('El JAR contiene un ID de mod inválido.');
    return { id, version: version === '${file.jarVersion}' ? implementation ?? null : String(version ?? '') || null };
  });
  const requirements = modules.flatMap(({ id }) => {
    const dependencies = toml.dependencies?.[id] ?? [];
    if (!Array.isArray(dependencies)) throw new ModValidationError('La declaración de dependencias del JAR es inválida.');
    return dependencies.filter(item => item.mandatory === true && item.side !== 'SERVER').map(item => ({
      id: item.modId, range: typeof item.versionRange === 'string' ? item.versionRange : '',
    }));
  });
  if (typeof toml.loaderVersion === 'string') requirements.push({ id: 'forge', range: toml.loaderVersion });
  return { modules, requirements };
}

export async function inspectForgeJar(file) {
  let zip;
  try {
    const options = { lazyEntries: true, autoClose: false };
    zip = Buffer.isBuffer(file) ? await yauzl.fromBufferPromise(file, options) : await yauzl.openPromise(file, options);
    const entries = await archiveEntries(zip, [...forgeFiles, 'fabric.mod.json', 'META-INF/neoforge.mods.toml', 'mcmod.info'], metadataLimit);
    if (!entries.has(forgeFiles[0])) {
      if (entries.has('fabric.mod.json')) throw new ModValidationError('Este JAR es para Fabric. Sube la edición para Forge.');
      if (entries.has('META-INF/neoforge.mods.toml')) throw new ModValidationError('Este JAR es para NeoForge. Sube la edición para Forge.');
      if (entries.has('mcmod.info')) throw new ModValidationError('Este JAR usa el formato de Forge antiguo. Sube una edición para el Minecraft del launcher.');
      throw new ModValidationError('El JAR no contiene una declaración de mod para Forge.');
    }

    const metadata = readForgeMetadata(entries);
    const embedded = [];
    const jarJar = entries.get(forgeFiles[2]);
    if (jarJar) {
      const paths = (JSON.parse(jarJar.toString('utf8')).jars ?? []).map(item => item.path);
      if (paths.length > 24 || paths.some(path => typeof path !== 'string' || !/^META-INF\/jarjar\/[\w.+-]+\.jar$/i.test(path))) {
        throw new ModValidationError('El JAR contiene una lista de bibliotecas internas inválida.');
      }
      if (paths.length) {
        const nestedZip = Buffer.isBuffer(file) ? await yauzl.fromBufferPromise(file, options) : await yauzl.openPromise(file, options);
        try {
          const archives = await archiveEntries(nestedZip, paths, 8 * 1024 ** 2);
          for (const archive of archives.values()) {
            const library = await yauzl.fromBufferPromise(archive, options);
            try {
              const inner = await archiveEntries(library, forgeFiles.slice(0, 2), metadataLimit);
              if (inner.has(forgeFiles[0])) embedded.push(...readForgeMetadata(inner).modules);
            } finally {
              library.close();
            }
          }
        } finally {
          nestedZip.close();
        }
      }
    }
    return { ...metadata, embedded };
  } catch (error) {
    if (error instanceof ModValidationError) throw error;
    throw new ModValidationError('No se pudieron leer los metadatos Forge del JAR.');
  } finally {
    zip?.close();
  }
}

function compareVersion(first, second) {
  const a = first.split('.').map(Number);
  const b = second.split('.').map(Number);
  for (let i = 0; i < Math.max(a.length, b.length); i++) {
    const difference = (a[i] ?? 0) - (b[i] ?? 0);
    if (difference) return difference;
  }
  return 0;
}

function versionMatches(version, range) {
  if (!numericVersion.test(version ?? '') || !range) return null;
  // Maven treats bare versions as recommendations.
  if (numericVersion.test(range)) return true;
  const exact = /^\[(\d+(?:\.\d+)*)\]$/.exec(range);
  if (exact) return compareVersion(version, exact[1]) === 0;
  const intervals = range.match(/[[(][^\])]*[\])]/g);
  if (!intervals || intervals.join(',').replace(/\s/g, '') !== range.replace(/\s/g, '')) return null;
  let uncertain = false;
  for (const interval of intervals) {
    const bounds = interval.slice(1, -1).split(',').map(part => part.trim());
    if (bounds.length !== 2 || bounds.some(part => part && !numericVersion.test(part))) {
      uncertain = true;
      continue;
    }
    const [min, max] = bounds;
    const above = !min || (interval[0] === '[' ? compareVersion(version, min) >= 0 : compareVersion(version, min) > 0);
    const below = !max || (interval.at(-1) === ']' ? compareVersion(version, max) <= 0 : compareVersion(version, max) < 0);
    if (above && below) return true;
  }
  return uncertain ? null : false;
}

export function checkForgeTarget(metadata, { minecraft, forge }) {
  const warnings = [];
  for (const { id, range } of metadata.requirements) {
    if (id === 'neoforge') throw new ModValidationError('Este JAR requiere NeoForge. Sube la edición para Forge.');
    const version = id === 'forge' ? forge : id === 'minecraft' ? minecraft : null;
    if (!version || versionMatches(version, range) !== false) continue;
    if (id === 'minecraft' && range.replace(/\s/g, '').endsWith(',' + version + ')')) {
      warnings.push('El JAR declara Minecraft ' + range + '; verifica que la descarga oficial incluya ' + version + '.');
    } else {
      throw new ModValidationError('Requiere ' + (id === 'forge' ? 'Forge' : 'Minecraft') + ' ' + range + '; la publicación usa ' + version + '.');
    }
  }
  return warnings;
}

export function checkCommonDependencies(mods) {
  const installed = new Map();
  for (const { metadata, label } of mods) {
    for (const mod of metadata.modules) {
      if (installed.has(mod.id)) throw new ModValidationError(label + ': el mod ' + mod.id + ' está duplicado.');
      installed.set(mod.id, [mod.version]);
    }
  }
  for (const { metadata } of mods) {
    for (const mod of metadata.embedded) {
      installed.set(mod.id, [...installed.get(mod.id) ?? [], mod.version]);
    }
  }
  for (const { metadata, label } of mods) {
    for (const { id, range } of metadata.requirements) {
      if (id === 'minecraft' || id === 'forge') continue;
      const versions = installed.get(id);
      if (!versions || versions.every(version => versionMatches(version, range) === false)) {
        throw new ModValidationError(label + ' requiere ' + id + (range ? ' ' + range : '') + '. Habilita una versión compatible en Mods.');
      }
    }
  }
}

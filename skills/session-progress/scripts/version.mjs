import * as fs from 'node:fs';
import path from 'node:path';
import { createHash } from 'node:crypto';

export const version = '0.1.23';

// Local previews predate 0.1.0 despite their higher numbers. Some lack version metadata.
const legacy = {
  '0.2.0':  'bf397618ff8d17045d00af8fbf99406970ca3c6d2131c8a3ab9338e731067bbe',
  '0.3.0':  '31d9cb571fae95580b5988da0474cedde8546532c35a2aaf841f3c0092f3b2cf',
  '0.4.0':  'ce72f201d93f5ddff873c1531160f554ff53ef743a0ee094739e81d963f5e3b3',
  '0.4.1':  'a12d867d92a8d96ca81e03b6de916726807ff143a3b4dfbfd64590b95c55fc4a',
  '0.5.0':  'b1d2559c7f10f40d4dee8de80c3cbe1427fb6b15949f0d25fc7490d64edf9e49',
  '0.6.0':  '388945b1d253a64e7fd3c68bb218b556796c646b2481cbc1250eb64f23124178',
  '0.7.0':  '21ea907959103d68aa789634f61ff254ca596b64209124a7d081811c9896390f',
  '0.8.0':  '7fa47de85522130fef4762aca239ddb6430fb2c75fbf5fcfd86d8e835f505f57',
  '0.9.0':  '1e3560d0e2618b737b6e05028f02afda7db34a08ec3674b5388d755258dcff41',
  '0.10.0': 'd1ff00988a537211f6ed725392c152f41abed5e2dc9e331bf0f5391bf2c4bf95',
  '0.11.0': 'ec21e44a7f9f9354ebec61a0d4b4a377909b1909ea13bcbaecb6a5f7770d8ae5',
  '0.12.0': '8111a3f12c70e1583b44dd014ecfab425e3f58bc17c0063b5c937106e8db40cd',
  '0.13.0': '17f9e7e68dc66a0d122be4fac9ad2e1cbb69c53232e8053d5ecff95f03234330',
  '0.13.1': 'c2802eef7c773be642b63da1c9e3068a8697e4e2a9850250ed14257223596eb5',
};

export function fingerprint(files) {
  const result = createHash('sha256');
  for (const name of [...files.keys()].sort()) {
    const content = new TextDecoder('utf-8', { fatal: true, ignoreBOM: true }).decode(files.get(name));
    const hash = createHash('sha256').update(content.replaceAll('\r\n', '\n')).digest('hex');
    result.update(name + '\0' + hash + '\n');
  }
  return result.digest('hex');
}

export function installedFingerprint(folder) {
  const files = new Map();
  function collect(dir, prefix) {
    for (const item of fs.readdirSync(dir, { withFileTypes: true })) {
      const file = path.join(dir, item.name);
      if (item.isDirectory()) {
        collect(file, prefix + item.name + '/');
      } else if (item.isFile()) {
        files.set(prefix + item.name, fs.readFileSync(file));
      } else {
        throw new Error('安装路径含链接或特殊文件，已停止 ' + file);
      }
    }
  }
  collect(folder, '');
  return fingerprint(files);
}

export function verifyInstalledVersion(prior, digest) {
  const previous = prior.version ?? Object.keys(legacy).find(key => legacy[key] === digest);
  if (!previous || !/^\d+\.\d+\.\d+$/.test(previous) || digest !== (prior.digest ?? legacy[previous])) {
    throw new Error('无法核实原版文件，可能存在本地修改或额外文件。已停止，请核对 .agents/skills/session-progress。');
  }
  const isPreview = legacy[previous] === digest;
  if (!isPreview && previous.localeCompare(version, 'en', { numeric: true }) > 0) {
    throw new Error('当前版本 ' + previous + ' 高于更新包 ' + version + '，已拒绝降级。');
  }
  return previous;
}

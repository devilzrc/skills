// Keep this probe runnable on old Node versions, before loading the installer.
function support(version = process.versions.node, sqlite = () => require('node:sqlite')) {
  const [major, minor] = version.split('.').map(Number);
  if (major < 18 || (major === 18 && minor < 3) || typeof require('util').parseArgs !== 'function') {
    return 'unsupported';
  }
  if (major > 22 || (major === 22 && minor >= 13)) {
    try {
      if (typeof sqlite().DatabaseSync === 'function') {
        return 'full';
      }
    } catch {
      // Some clients build Node without SQLite.
    }
  }
  return 'basic';
}

module.exports = support;
if (require.main === module) {
  console.log(support());
}

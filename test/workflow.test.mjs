import assert from 'node:assert/strict';
import { execFile, spawnSync } from 'node:child_process';
import * as fs from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { test } from 'node:test';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { promisify } from 'node:util';
import { useLauncher, launcherCommand } from '../skills/session-progress/scripts/launcher.mjs';

const root = fileURLToPath(new URL('../', import.meta.url));
const installer = path.join(root, 'install.mjs');
const entry = '.agents/skills/session-progress/scripts/progress.mjs';
const json = text => JSON.parse(text.split('\n')[0]);
const read = file => fs.readFileSync(file, 'utf8');

function fixture(t) {
  const temp = fs.realpathSync(tmpdir());
  const folder = fs.mkdtempSync(path.join(temp, 'session-progress-'));
  t.after(() => {
    // Remove only the exact temporary directory created for this test.
    assert.equal(path.dirname(folder), temp);
    assert.equal(fs.realpathSync(folder), folder);
    fs.rmSync(folder, { recursive: true, maxRetries: 3 });
  });
  return folder;
}

function mkdir(base, name) {
  const dir = path.join(base, name);
  fs.mkdirSync(dir);
  return dir;
}

function run(cwd, args, { thread = '', input, error, home } = {}) {
  const result = spawnSync(process.execPath, args.map(String), {
    cwd, input, encoding: 'utf8', timeout: 15000,
    env: { ...process.env, CODEX_THREAD_ID: thread,
      ...(home ? { HOME: home, USERPROFILE: home, CODEX_HOME: path.join(home, '.codex') } : {}) },
    windowsHide: true,
  });
  assert.equal(result.status, error ? 1 : 0, result.error?.message || result.stderr || result.stdout);
  if (error) {
    assert.match(result.stderr, error);
  }
  return result.stdout;
}

function install(dir, ...options) {
  return run(dir, [installer, dir, ...options]);
}

function progress(dir, ...args) {
  const thread = args[0] === 'capture' && args[1] === 'all' ? 'controller' : '';
  return run(dir, [entry, ...args], { thread });
}

test('preview, repeat install and uninstall preserve existing instructions and later edits', t => {
  const dir = mkdir(fixture(t), '项目 with spaces');
  const file = path.join(dir, 'AGENTS.md');
  const override = path.join(dir, 'AGENTS.override.md');
  const initial = '# Existing\n\n请保留。';
  const local = '\uFEFF# Local\r\n\r\nOther rules\r\n';
  fs.writeFileSync(file, initial);
  fs.writeFileSync(override, local);
  install(dir, '--dry-run');
  assert.deepEqual(fs.readdirSync(dir).sort(), ['AGENTS.md', 'AGENTS.override.md']);
  assert.equal(read(file), initial);
  install(dir);
  const once = read(file);
  assert.ok(once.endsWith(initial));
  assert.ok(once.includes('“继续1”'));
  assert.ok(once.includes('每轮最终回复前'));
  assert.ok(once.includes('未绑定的旧会话正常聊天不建档'));
  assert.ok(once.includes('压缩后先用 capture current session'));
  assert.ok(once.includes('capture current session --history'));
  const hookFile = path.join(dir, '.codex/hooks.json');
  const hooks = jsonFile(hookFile);
  assert.equal(hooks.hooks.SessionStart.length, 1);
  assert.match(hooks.hooks.SessionStart[0].matcher, /startup.*resume.*compact/);
  assert.match(hooks.hooks.SessionEnd[0].hooks[0].command, /lifecycle-hook$/);
  const direct = /progress\.mjs.* compact-hook$/;
  const launcher = /run\.(ps1|sh).* progress compact-hook$/;
  assert.match(hooks.hooks.SessionStart[0].hooks[0].command, useLauncher ? launcher : direct);
  assert.equal(hooks.hooks.PreCompact[0].matcher, '^(manual|auto)$');
  assert.match(hooks.hooks.Stop[0].hooks[0].command, useLauncher ? /run\.(ps1|sh).* progress save-hook$/ : /progress\.mjs.* save-hook$/);
  assert.ok(read(override).startsWith('\uFEFF'));
  assert.ok(read(override).includes('每轮最终回复前'));
  const previous = '<!-- session-progress:begin -->\n' +
    '每个主会话处理第一条实质任务前，先读本文件同目录下的 .agents/skills/session-progress/SKILL.md 并按其建档或续接。' +
    '“继续1”等编号直接恢复。有实质进展时在回复前更新快照。明确只读或不留档时只能查看。子代理和简单闲聊跳过。\n' +
    '<!-- session-progress:end -->\n';
  fs.writeFileSync(file, previous.replace('“继续1”', '“继续351”') + initial);
  fs.writeFileSync(override, '\uFEFF' + previous.replaceAll('\n', '\r\n') + local.slice(1));
  install(dir);
  assert.equal(read(file), once);
  assert.ok(read(override).includes('每轮最终回复前'));
  install(dir);
  assert.equal(read(file), once);
  fs.appendFileSync(file, '\nLater edit\n');
  install(dir, '--uninstall');
  assert.equal(read(file), initial + '\nLater edit\n');
  assert.equal(read(override), local);
  assert.ok(!fs.existsSync(path.join(dir, entry)));
  assert.ok(!fs.existsSync(hookFile));
});

test('resume with a follow-up takes priority in both startup files and the skill', t => {
  const dir = fixture(t);
  fs.writeFileSync(path.join(dir, 'AGENTS.override.md'), 'Local rules\r\n');
  install(dir);
  const skill = '.agents/skills/session-progress/SKILL.md';
  assert.match(read(path.join(dir, skill)), /^description: .*resume 1.*before answering or acting/m);
  for (const file of ['AGENTS.md', 'AGENTS.override.md', skill]) {
    const rules = read(path.join(dir, file));
    assert.match(rules, /先续接并读完最新进度，再回答或执行/);
    assert.match(rules, /恢复前.*只说明正在续接/);
  }
});

function jsonFile(file) {
  return JSON.parse(read(file).replace(/^\uFEFF/, ''));
}

test('Codex compaction registration is idempotent and preserves other hooks and later edits', t => {
  const dir = fixture(t);
  const config = path.join(mkdir(dir, '.codex'), 'hooks.json');
  const independent = {matcher:'startup',hooks:[{type:'command',command:'echo existing'}]};
  const settings = {description:'preserve',hooks:{SessionStart:[independent],Stop:[]}};
  const original = '\uFEFF' + JSON.stringify(settings, null, 4).replaceAll('\n','\r\n') + '\r\n';
  fs.writeFileSync(config, original);
  install(dir,'--dry-run');
  assert.equal(read(config),original);
  install(dir);
  const installed = read(config);
  assert.ok(installed.startsWith('\uFEFF') && installed.endsWith('\r\n'));
  install(dir);
  assert.equal(read(config),installed);
  const entries = jsonFile(config);
  assert.equal(entries.hooks.SessionStart.length,2);
  assert.deepEqual(entries.hooks.SessionStart[0],independent);
  const newer = {hooks:[{type:'command',command:'echo newer'}]};
  entries.hooks.Stop.push(newer);
  fs.writeFileSync(config,JSON.stringify(entries));
  install(dir,'--uninstall');
  settings.hooks.Stop.push(newer);
  assert.deepEqual(jsonFile(config),settings);
});

test('existing manual compact hooks remain user-owned, invalid JSON fails before installation and opt-out works', t => {
  const dir = fixture(t);
  const config = path.join(mkdir(dir, '.codex'), 'hooks.json');
  fs.writeFileSync(config,'{broken');
  run(dir,[installer,dir],{error:/hooks.json/});
  assert.ok(!fs.existsSync(path.join(dir,'AGENTS.md')));
  assert.ok(!fs.existsSync(path.join(dir,entry)));
  install(dir,'--no-compact-hook');
  assert.ok(fs.existsSync(path.join(dir,entry)));
  install(dir,'--uninstall');
  assert.equal(read(config),'{broken');
  const manual = JSON.stringify({hooks:{SessionStart:[{matcher:'^compact$',hooks:[
    {type:'command',command:'node .agents/skills/session-progress/scripts/progress.mjs compact-hook'},
  ]}]}});
  fs.writeFileSync(config,manual);
  install(dir);
  assert.deepEqual(jsonFile(config).hooks.SessionStart,JSON.parse(manual).hooks.SessionStart);
  assert.equal(jsonFile(config).hooks.Stop.length,1);
  install(dir,'--uninstall');
  assert.equal(read(config),manual);
});

test('a modified managed hook stops removal before any other file is changed', t => {
  const dir=fixture(t);
  install(dir);
  const file=path.join(dir, '.codex/hooks.json');
  const config=jsonFile(file);
  config.hooks.SessionStart[0].hooks[0].command='echo changed';
  fs.writeFileSync(file,JSON.stringify(config));
  const before=read(path.join(dir, 'AGENTS.md'));
  run(dir,[installer,dir,'--uninstall'],{error:/hooks.json/});
  assert.deepEqual(jsonFile(file),config);
  assert.equal(read(path.join(dir, 'AGENTS.md')),before);
  assert.ok(fs.existsSync(path.join(dir,entry)));
});

const inlineHooks = [
  'model = "example"',
  "[hooks.state.'already-reviewed']",
  'enabled = false',
  '# >>> unrelated >>>',
  '[[hooks.SessionStart]]',
  'matcher = "startup|resume|clear|compact"',
  '[[hooks.SessionStart.hooks]]',
  'type = "command"',
  'command = "echo other"',
  'command_windows = "echo other"',
  '[[hooks.SubagentStart]]',
  'matcher = "*"',
  '[[hooks.SubagentStart.hooks]]',
  'type = "command"',
  'command = "echo child"',
  '# <<< unrelated <<<',
].join('\n');

test('inline Codex hooks use the same TOML file, keep trust state and preserve unrelated edits', t => {
  const base = fixture(t);
  for (const nl of ['\n','\r\n']) {
    const dir = mkdir(base, nl.length === 1 ? "source's test" : 'CRLF');
    const file = path.join(mkdir(dir,'.codex'),'config.toml');
    const original = inlineHooks.replaceAll('\n',nl) + (nl.length === 1 ? '' : nl);
    fs.writeFileSync(file,original);
    install(dir,'--dry-run');
    assert.equal(read(file),original);
    install(dir);
    const once = read(file);
    assert.ok(once.startsWith(original));
    assert.equal(once.split('Session Progress · ').length-1,4);
    assert.equal(once.split('[[hooks.SessionStart]]').length-1,2);
    assert.ok(!fs.existsSync(path.join(dir,'.codex/hooks.json')));
    assert.match(install(dir,'--update'),/无需修改/);
    assert.equal(read(file),once);
    const more = nl + "[hooks.state.'added-after-install']" + nl + 'enabled = false' + nl;
    fs.appendFileSync(file,more);
    install(dir,'--uninstall');
    assert.equal(read(file),original + more);
  }
});

test('trust records, comments and prompt text alone do not select the TOML hook format', t => {
  const dir=fixture(t);
  const file=path.join(mkdir(dir,'.codex'),'config.toml');
  const text = ['# [[hooks.Stop]]', 'developer_instructions = """', '[[hooks.SessionStart]]', '"""',
    "[hooks.state.'a:session_start:0:0']", 'enabled = false', ''].join('\n');
  fs.writeFileSync(file,text);
  install(dir);
  assert.ok(jsonFile(path.join(dir,'.codex/hooks.json')).hooks.SessionEnd);
  assert.equal(read(file),text);
  install(dir,'--uninstall');
  assert.equal(read(file),text);
});

test('updating an installation with managed JSON and new inline hooks migrates just our entries', t => {
  const dir=fixture(t);
  install(dir);
  const toml=path.join(dir,'.codex/config.toml');
  const file=path.join(dir,'.codex/hooks.json');
  const old=read(file);
  fs.writeFileSync(toml,inlineHooks);
  const initial=json(progress(dir,'start','Unchanged task'));
  const config=path.join(dir,'.agents/session-progress.json');
  const before=jsonFile(config);
  const preview=install(dir,'--update','--dry-run');
  assert.match(preview,/hooks\.json → config\.toml.*信任/);
  assert.equal(read(file),old);
  assert.equal(read(toml),inlineHooks);
  install(dir,'--update');
  assert.ok(!fs.existsSync(file));
  assert.equal(jsonFile(config).codexHooks[0].format,'toml');
  assert.equal(jsonFile(config).activatedAt,before.activatedAt);
  assert.equal(json(progress(dir,'read',1)).rev,initial.rev);
  for (const groups of Object.values(JSON.parse(old).hooks)) {
    assert.ok(read(toml).includes(JSON.stringify(groups[0].hooks[0].command)));
  }
  assert.match(install(dir,'--update'),/无需修改/);
  install(dir,'--uninstall');
  assert.equal(read(toml),inlineHooks);
  assert.ok(!fs.existsSync(file));
});

test('TOML edits stop unsafe replacement before other settings or skills change', t => {
  const dir=fixture(t);
  const file=path.join(mkdir(dir,'.codex'),'config.toml');
  fs.writeFileSync(file,inlineHooks);
  install(dir);
  const agents=read(path.join(dir,'AGENTS.md'));
  const edited=read(file).replace('compact-hook','manual-hook');
  assert.notEqual(edited,read(file));
  fs.writeFileSync(file,edited);
  for(const option of ['--update','--uninstall']){
    run(dir,[installer,dir,option],{error:/config.toml/});
    assert.equal(read(file),edited);
    assert.equal(read(path.join(dir,'AGENTS.md')),agents);
    assert.ok(fs.existsSync(path.join(dir,entry)));
  }
});

test('each layer chooses its own source and uninstall keeps all user hooks', t => {
  const { home, project, execute, setup } = userFixture(t);
  const dir=mkdir(home,'.codex');
  const config=path.join(dir,'config.toml');
  const original=inlineHooks+'\n';
  fs.writeFileSync(config,original);
  setup('--global');
  assert.ok(!fs.existsSync(path.join(dir,'hooks.json')));
  const managed=read(config);
  assert.ok(managed.startsWith(original));
  assert.equal(managed.split('Session Progress · ').length-1,4);
  execute(project,[installer,'--project',project]);
  assert.ok(jsonFile(path.join(project,'.codex/hooks.json')).hooks.Stop);
  assert.equal(read(config),managed);
  execute(project,[installer,'--project',project,'--uninstall']);
  setup('--global','--uninstall');
  assert.equal(read(config),original);
});

test('two independently owned sources or unsupported inline arrays stop before writes', t => {
  const dir=fixture(t);
  const codex=mkdir(dir,'.codex');
  const file=path.join(codex,'config.toml');
  const json=path.join(codex,'hooks.json');
  const existing=JSON.stringify({hooks:{Stop:[{hooks:[{type:'command',command:'echo personal'}]}]}});
  fs.writeFileSync(json,existing);
  fs.writeFileSync(file,inlineHooks);
  run(dir,[installer,dir],{error:/config.toml.*hooks.json/});
  assert.equal(read(json),existing);
  assert.equal(read(file),inlineHooks);
  const literal='[hooks]\nStop = [{hooks = [{type = "command", command = "echo keep"}]}]\n';
  fs.writeFileSync(file,literal);
  run(dir,[installer,dir],{error:/config.toml/});
  assert.deepEqual(fs.readdirSync(dir),['.codex']);
  assert.equal(read(json),existing);
  assert.equal(read(file),literal);
});

test('when other hooks move to JSON only, an update can move the managed block back', t=>{
  const dir=fixture(t);
  const codex=mkdir(dir,'.codex');
  const file=path.join(codex,'config.toml');
  const json=path.join(codex,'hooks.json');
  fs.writeFileSync(file,inlineHooks+'\n');
  install(dir);
  const remaining='[hooks.state.TEST]\nenabled = false\n';
  fs.writeFileSync(file,read(file).replace(inlineHooks+'\n',remaining));
  const custom={hooks:{Stop:[{hooks:[{type:'command',command:'echo original'}]}]}};
  fs.writeFileSync(json,JSON.stringify(custom));
  assert.match(install(dir,'--update'),/config\.toml → hooks\.json.*信任/);
  assert.equal(read(file),remaining);
  assert.equal(jsonFile(json).hooks.Stop.length,2);
  install(dir,'--uninstall');
  assert.deepEqual(jsonFile(json),custom);
  assert.equal(read(file),remaining);
});

test('an ordinary Git subdirectory inherits one hook, a nested repository gets its own', t => {
  const dir = fixture(t);
  mkdir(dir, '.git');
  const folder = mkdir(dir, 'folder');
  const repo = mkdir(dir, 'repo');
  fs.writeFileSync(path.join(repo, '.git'), 'gitdir: ../.git/worktrees/repo');
  install(dir, '--child', 'folder', '--child', 'repo');
  assert.equal(jsonFile(path.join(dir,'.codex/hooks.json')).hooks.SessionStart.length,1);
  assert.ok(!fs.existsSync(path.join(folder, '.codex/hooks.json')));
  assert.equal(jsonFile(path.join(repo,'.codex/hooks.json')).hooks.SessionStart.length,1);
  install(dir,'--uninstall');
  assert.ok(!fs.existsSync(path.join(repo, '.codex/hooks.json')));
});

test('distinguishes an empty file from an absent file on uninstall', t => {
  const base = fixture(t);
  for (const empty of [true, false]) {
    const dir = mkdir(base, String(empty));
    const agents = path.join(dir, 'AGENTS.md');
    if (empty) {
      fs.writeFileSync(agents, '');
    }
    install(dir);
    install(dir, '--uninstall');
    assert.equal(fs.existsSync(agents), empty);
  }
});

const sharedCommands = ['sp-capture', 'sp-capture-all', 'sp-list', 'sp-rename', 'sp-resume', 'sp-view'];
const codexCommands = ['sp-renumber'];

// Run every user installation with a private profile, including the default no-argument path.
function userFixture(t) {
  const base = fixture(t);
  const home = mkdir(base, 'User 主目录');
  const project = mkdir(base, 'my project');
  const cli = path.join(home, entry);
  const execute = (cwd, args, options) => run(cwd, args, { ...options, home });
  assert.equal(fs.realpathSync(execute(project, ['-p', 'require("node:os").homedir()']).trim()), home);
  const setup = (...args) => execute(project, [installer, ...args]);
  const task = (cwd, ...args) => execute(cwd, [cli, ...args]);
  return { base, home, project, cli, execute, setup, task };
}

const scriptRoot = path.join(root, 'skills/session-progress/scripts');

test('runtime probe separates basic support, SQLite support and unusable builds', async () => {
  const {default: support} = await import('../skills/session-progress/scripts/node-runtime.cjs');
  const withSqlite = () => ({DatabaseSync: class {}});
  assert.equal(support('18.2.0', withSqlite), 'unsupported');
  assert.equal(support('18.3.0', withSqlite), 'basic');
  assert.equal(support('22.12.0', withSqlite), 'basic');
  assert.equal(support('22.13.0', withSqlite), 'full');
  assert.equal(support('24.0.0', () => { throw new Error('missing'); }), 'basic');
});

test('launcher installs into the selected folder and preserves UTF-8 checkpoints and cwd', t => {
  const {project,home} = userFixture(t);
  const windows = process.platform === 'win32';
  const file = windows ? 'run.ps1' : 'run.sh';
  const shell = windows ? 'powershell.exe' : '/bin/sh';
  const flags = windows ? ['-NoProfile','-ExecutionPolicy','Bypass','-File'] : [];
  function launch(dir, args, input) {
    const result = spawnSync(shell, [...flags, path.join(dir, file), ...args], {
      cwd: project, encoding:'utf8', input, windowsHide:true, timeout:15000,
      env:{ ...process.env, HOME:home, USERPROFILE:home, CODEX_THREAD_ID:'launcher' },
    });
    assert.equal(result.status, 0, result.error?.message || result.stderr || result.stdout);
    return result.stdout;
  }
  const setup = ['install','--project',project];
  launch(scriptRoot, [...setup, '--dry-run']);
  assert.deepEqual(fs.readdirSync(project), []);
  launch(scriptRoot, setup);
  const installed = path.dirname(path.join(project, entry));
  const cap = ['progress','capture','current','session'];
  const saved = json(launch(installed, [...cap,'--title','新 任务','--patch'],JSON.stringify({summary:'已确认'})));
  assert.equal(saved.title, '[1] 新 任务');
  assert.ok(saved.file.startsWith(path.join(project,'.scratch')));
  assert.match(launch(installed,cap),/已确认/);
  assert.match(launch(scriptRoot,[...setup,'--update']),/无需修改/);
  launch(scriptRoot,[...setup,'--uninstall']);
  assert.ok(!fs.existsSync(installed));
  assert.ok(fs.existsSync(saved.file));
});

test('Windows fallback works without a PATH node and rechecks the client on later runs',
  {skip:process.platform!=='win32'}, t => {
    const {home,project}=userFixture(t);
    const shell=path.join(process.env.SystemRoot,'System32/WindowsPowerShell/v1.0/powershell.exe');
    const env={...process.env, USERPROFILE:home, HOME:home, APPDATA:home, LOCALAPPDATA:home, ProgramFiles:home,
      CODEX_HOME:path.join(home,'.codex'), CODEX_THREAD_ID:''};
    for (const name of Object.keys(env)) {
      if (name.toLowerCase()==='path') {
        delete env[name];
      }
    }
    env.Path=[path.dirname(shell),path.dirname(process.env.ComSpec),process.env.SystemRoot].join(';');
    function invoke(args, input, code=0) {
      const result=spawnSync(shell,['-NoProfile','-ExecutionPolicy','Bypass',...args],{
        env, cwd:project, encoding:'utf8', input, windowsHide:true, timeout:15000,
      });
      assert.equal(result.status,code,result.error?.message || result.stderr || result.stdout);
      return result.stdout+result.stderr;
    }
    const setup=['-File',path.join(scriptRoot,'run.ps1'),'install','--global'];
    assert.match(invoke(setup,'',1),/Node\.js 18\.3/);
    assert.ok(!fs.existsSync(path.join(home,'.agents')));
    const cache=path.join(home,'.cache/codex-runtimes/codex-primary-runtime/dependencies/node/bin/node.exe');
    fs.mkdirSync(path.dirname(cache),{recursive:true});
    fs.copyFileSync(process.execPath,cache);
    assert.match(invoke(setup),/codex-primary-runtime/);
    const config=path.join(home,'.codex/hooks.json');
    const command=jsonFile(config).hooks.SessionStart[0].hooks[0].command;
    assert.match(command,/run\.ps1.*progress compact-hook/);
    assert.ok(!command.includes('codex-primary-runtime'));
    const ag=jsonFile(path.join(home,'.gemini/config/hooks.json'))['session-progress'].SessionStart[0].command;
    assert.match(ag,/run\.ps1.* -e /);
    const alternative=path.join(home,'OpenAI/Codex/runtimes/cua_node/new-version/bin/node.exe');
    fs.mkdirSync(path.dirname(alternative),{recursive:true});
    fs.renameSync(cache,alternative);
    const hook=invoke(['-NonInteractive','-Command',command],
      JSON.stringify({hook_event_name:'SessionStart',session_id:'session',source:'startup',cwd:project}));
    assert.match(hook,/Follow the installed/);
    assert.match(invoke([...setup,'--update']),/无需修改/);
    invoke([...setup,'--uninstall']);
    assert.ok(!fs.existsSync(config));
  });

test('global install enables user rules but never enrolls old or unverified chats', t => {
  const { home, project, cli, execute, setup, task } = userFixture(t);
  const codex = mkdir(home, '.codex');
  fs.writeFileSync(path.join(codex, 'AGENTS.md'), 'Personal');
  fs.writeFileSync(path.join(codex, 'hooks.json'), '{"hooks":{}}');
  const scope = path.join(home, '.agents/session-progress/install.json');
  assert.ok(setup('--global','--dry-run').includes(home));
  assert.deepEqual(fs.readdirSync(home), ['.codex']);
  setup('--global');
  assert.equal(jsonFile(scope).global, true);
  assert.ok(fs.existsSync(cli));
  assert.deepEqual(fs.readdirSync(path.join(home,'.agents/skills')).sort(), ['session-progress', ...sharedCommands]);
  assert.deepEqual(fs.readdirSync(path.join(codex,'skills')).sort(), codexCommands);
  assert.match(setup('--global'), /无需修改/);
  assert.match(setup('-g', '--update'), /无需修改/);
  assert.equal(json(execute(project, [cli,'start','--auto','No'])).session, null);
  assert.deepEqual(json(task(project,'list')), []);
  assert.deepEqual(fs.readdirSync(project), []);
  assert.ok(!fs.existsSync(path.join(home, 'AGENTS.md')));
  assert.ok(!fs.existsSync(path.join(home, '.scratch')));
  assert.match(read(path.join(codex, 'AGENTS.md')), /session-progress:begin[\s\S]+Personal/);
  assert.ok(fs.existsSync(path.join(home, '.gemini/config/AGENTS.md')));
  assert.ok(jsonFile(path.join(codex, 'hooks.json')).hooks.SessionEnd);
  execute(home,[cli,'start','No'],{error:/目标项目/});
  setup('--global','--uninstall');
  assert.deepEqual(jsonFile(path.join(codex, 'hooks.json')), {hooks:{}});
  assert.ok(!fs.existsSync(path.join(home, '.gemini/config/AGENTS.md')));
  assert.ok(!fs.existsSync(cli) && !fs.existsSync(scope));
  assert.deepEqual(fs.readdirSync(path.join(codex, 'skills')), []);
  assert.equal(read(path.join(codex, 'AGENTS.md')), 'Personal');
});

test('global commands use the nearest checkout and keep same-name projects separate', t => {
  const { base, home, project, setup, task } = userFixture(t);
  setup('--global');
  mkdir(project,'.git');
  const sub = mkdir(project,'sub');
  const other = mkdir(mkdir(base,'other'),path.basename(project));
  const nested = mkdir(sub, 'nested');
  fs.writeFileSync(path.join(nested,'.git'), 'gitdir: ../repo');
  const a = json(task(sub,...capture,'--title','Root','--summary','First'));
  assert.ok(a.file.startsWith(path.join(project,'.scratch/progress')));
  assert.ok(!fs.existsSync(path.join(sub,'.scratch')));
  assert.equal(json(task(project,'resume',1)).session,'1-1');
  for (const dir of [other, nested]) {
    assert.deepEqual(json(task(dir,'list')), []);
    const b = json(task(dir,'start','Independent'));
    assert.equal(b.task,1);
    assert.ok(b.file.startsWith(path.join(dir,'.scratch/progress')));
  }
  setup('--global', '--uninstall');
  assert.ok(fs.existsSync(a.file));
  setup('--global');
  assert.equal(json(task(sub,'read','1-1')).file,a.file);
  assert.ok(!fs.existsSync(path.join(home,'.scratch')));
});

test('global shared numbering reopens standalone data and keeps the registration through updates', t => {
  const { base, home, project, cli, execute, setup, task } = userFixture(t);
  const sibling=mkdir(base,'sibling');
  const old=path.join(root,'skills/session-progress/scripts/progress.mjs');
  const first=json(execute(project,[old,...capture,'--hub','..','--title','Existing','--summary','Keep this']));
  setup('--global','--hub',base,'--child',path.basename(project),'--child','sibling');
  const sub=mkdir(project,'sub');
  assert.equal(json(task(sub,'resume','1')).file,first.file);
  assert.equal(json(task(sibling,'start','Separate')).task,2);
  execute(sibling,[cli,'read','1'],{error:/其他工作副本/});
  assert.ok(!fs.existsSync(path.join(project,'.scratch/progress')));
  const next=nextVersion(base);
  execute(project,[next,'--global','--update']);
  assert.equal(json(task(project,'read',1)).file,first.file);
  assert.ok(read(first.file).includes('Keep this'));
  assert.equal(jsonFile(path.join(home,'.agents/session-progress/install.json')).version,'99.0.0');
});

test('legacy project automation can still be removed without removing user skills', t => {
  const { home, project, cli, execute, setup, task }=userFixture(t);
  const agents=path.join(project,'AGENTS.md');
  const hooks=path.join(project,'.codex/hooks.json');
  const scope=path.join(project,'.agents/session-progress.json');
  fs.writeFileSync(agents, 'Local instructions\n');
  execute(project,[installer,'--enable',project],{error:/先使用 --global/});
  setup('--global');
  setup('--enable',project,'--dry-run');
  assert.deepEqual(fs.readdirSync(project),['AGENTS.md']);
  setup('--enable',project);
  assert.match(read(agents),/~\/.agents\/skills\/session-progress/);
  assert.equal(jsonFile(scope).linked,true);
  assert.match(setup('--enable',project),/无需修改/);
  assert.ok(!fs.existsSync(path.join(project,entry)));
  const folder=mkdir(project,'sub');
  const saved=json(execute(folder,[cli,...capture,'--title','Test','--summary','Saved'],{thread:'key'}));
  assert.ok(saved.file.startsWith(path.join(project,'.scratch/progress')));
  const command=jsonFile(hooks).hooks.SessionStart[0].hooks[0].command;
  const hook=()=>{
    const input=JSON.stringify({hook_event_name:'SessionStart',source:'compact',session_id:'key',cwd:folder});
    if (!useLauncher) {
      const match=command.match(/^node -e "([^"]+)" compact-hook$/);
      assert.ok(match);
      return execute(folder,['-e',match[1],'compact-hook'],{ input });
    }
    const windows=process.platform==='win32';
    const args=windows ? ['-NoProfile','-NonInteractive','-Command',
      'if ($HOME -ne $env:USERPROFILE) { throw "Wrong profile" }; '+command] : ['-c',command];
    const result=spawnSync(windows?'powershell.exe':'/bin/sh',args,{
      cwd:folder,input,windowsHide:true,encoding:'utf8',timeout:15000,
      env:{...process.env,HOME:home,USERPROFILE:home,CODEX_HOME:path.join(home,'.codex'),CODEX_THREAD_ID:''},
    });
    assert.equal(result.status,0,result.stderr);
    return result.stdout;
  };
  assert.ok(json(hook()).hookSpecificOutput.additionalContext.includes('capture current session'));
  assert.match(task(folder,'read',1),/Saved/);
  setup('--disable',project);
  assert.ok(fs.existsSync(cli));
  assert.equal(read(agents),'Local instructions\n');
  assert.ok(!fs.existsSync(hooks) && !fs.existsSync(scope));
  assert.equal(json(task(project,'read',1)).file,saved.file);
  setup('--enable',project);
  setup('--global','--uninstall');
  assert.equal(hook(),'');
  setup('--disable',project);
  assert.equal(read(agents),'Local instructions\n');
  assert.ok(fs.existsSync(saved.file));
  assert.ok(!fs.existsSync(path.join(home,'.scratch/progress')));
});

test('global automation enrolls verified new chats in every checkout without a local installation', t => {
  const { base, home, project, cli, execute, setup } = userFixture(t);
  const other = mkdir(base, 'independent');
  setup('--global', '--hub', base, '--child', path.basename(project));
  setup('--global', '--hub', base, '--child', path.basename(project));
  const since = Math.floor(jsonFile(path.join(home,'.agents/session-progress/install.json')).autoSince/1000);
  const data = batchFixture(home, [
    {id:'fresh', createdAt:since+1}, {id:'old',createdAt:since-1}, {id:'olderChat',createdAt:since+1,existing:true},
  ]);
  for (const dir of [project, other]) {
    fs.copyFileSync(data,path.join(dir,'fake-threads.json'));
    const automatic = thread => json(execute(dir,[cli,'start','--auto','Draft'],{thread}));
    assert.equal(automatic('old').session,null);
    assert.equal(automatic('olderChat').session,null);
    assert.ok(!fs.existsSync(path.join(dir,'.scratch')));
    const first = automatic('fresh');
    assert.equal(first.session,1);
    assert.equal(automatic('fresh').session,first.session);
    assert.ok(first.file.startsWith(path.join(dir===project ? base : dir,'.scratch/progress')));
    assert.ok(!fs.existsSync(path.join(dir,'AGENTS.md')));
    assert.ok(!fs.existsSync(path.join(dir,'.agents')));
  }
});

test('global installer rejects unowned, changed or mixed locations without replacing them', t => {
  const { home, project, cli, execute, setup }=userFixture(t);
  const folder=path.join(home,'.agents/skills/session-progress');
  fs.mkdirSync(folder,{recursive:true});
  fs.writeFileSync(path.join(folder,'SKILL.md'),'Personal');
  execute(project,[installer,'--global'],{error:/同名/});
  assert.equal(read(path.join(folder,'SKILL.md')),'Personal');
  fs.renameSync(folder,path.join(home,'personal-skill'));
  setup('--global');
  execute(project,[installer,'--global',project],{error:/session-progress/});
  execute(project,[installer,'--global','--hub',home],{error:/--child/});
  execute(project,[installer,home],{error:/用户主目录/});
  fs.appendFileSync(cli,'\n// Local change');
  execute(project,[installer,'--global','--update'],{error:/本地修改/});
  execute(project,[installer,'--global','--uninstall'],{error:/本地修改/});
  assert.match(read(cli),/Local change/);
});

test('installation picker offers both scopes, preserves foreign instructions and removes no user content', t => {
  const {home, project, execute, setup} = userFixture(t);
  const codex=mkdir(home,'.codex');
  const override=path.join(codex,'AGENTS.override.md');
  fs.writeFileSync(override,'User Override\n');
  const output=execute(project,[installer],{input:'1\n'});
  assert.match(output,/全局安装[\s\S]+项目安装/);
  assert.ok(!fs.existsSync(path.join(codex,'AGENTS.md')));
  assert.match(read(override),/session-progress:begin[\s\S]+User Override/);
  const before=jsonFile(path.join(home,'.agents/session-progress/install.json')).autoSince;
  setup('--global','--update');
  assert.equal(jsonFile(path.join(home,'.agents/session-progress/install.json')).autoSince,before);
  setup('--global','--uninstall');
  assert.equal(read(override),'User Override\n');
  execute(project,[installer],{input:'2\n'+project+'\n'});
  assert.ok(fs.existsSync(path.join(project,entry)));
  assert.ok(!fs.existsSync(path.join(home,entry)));
  assert.ok(!fs.existsSync(path.join(project,'.agents/skills/sp-archive')));
  setup('--project',project,'--uninstall');
  execute(project,[installer],{input:'cancel\n',error:/取消/});
  execute(project,[installer,'--project',project,'--global'],{error:/--global/});
});

test('Antigravity startup only hints for new main chats and preserves user hooks',t=>{
  const {home,project,cli,execute,setup}=userFixture(t);
  const pathToFile=path.join(home,'.gemini/config/hooks.json');
  fs.mkdirSync(path.dirname(pathToFile),{recursive:true});
  const personal={personal:{enabled:false}};
  fs.writeFileSync(pathToFile,JSON.stringify(personal));
  setup('--global');
  const command=jsonFile(pathToFile)['session-progress'].SessionStart[0].command;
  const prefix=useLauncher ? launcherCommand(path.dirname(cli),true) : 'node';
  assert.ok(command.startsWith(prefix+' -e "'));
  const js=command.slice(prefix.length).match(/^ -e "([^"]+)"$/)[1];
  const hook = edits=>execute(project,['-e',js],{input:JSON.stringify({
    hookEventName:'SessionStart',conversationId:'abc',rootConversationId:'abc',cwd:project,
    lastUserInput:'private',...edits})});
  const text=hook({});
  assert.equal(json(text).injectSteps.length,1);
  assert.doesNotMatch(text,/private/);
  const id='01234567-0000-7000-8000-000000000001';
  const native=hook({conversationId:id,rootConversationId:id,
    transcriptPath:'~/.gemini/antigravity/brain/'+id+'/.system_generated/logs/transcript.jsonl'});
  assert.ok(native.includes('--ag app:'+id));
  assert.doesNotMatch(native,/private|brain/);
  assert.equal(hook({rootConversationId:'other'}),'');
  assert.equal(hook({hookEventName:'Stop'}),'');
  assert.deepEqual(fs.readdirSync(project),[]);
  setup('--global','--uninstall');
  assert.deepEqual(jsonFile(pathToFile),personal);
});


function agFixture(t, kind = 'app') {
  let db;
  t.after(()=>db?.close());
  const {home,project,cli,execute,setup}=userFixture(t);
  setup('--global','--no-compact-hook');
  const dir=path.join(home,'.gemini',kind==='app'?'antigravity':'antigravity-cli');
  fs.mkdirSync(path.join(dir,'conversations'),{recursive:true});
  const {DatabaseSync}=process.getBuiltinModule('node:sqlite');
  db=new DatabaseSync(path.join(dir,'conversation_summaries.db'));
  db.exec('CREATE TABLE conversation_summaries(conversation_id,workspace_uris,status,not_fully_idle,killed,step_count,last_modified_time,title,nesting_depth,parent_conversation_id);'+
    'CREATE TABLE conversations_fts(conversation_id,chunk_index,archived);PRAGMA journal_mode=WAL;');
  const id=n=>'01234567-0000-7000-8000-'+String(n).padStart(12,'0');
  const logs=n=>path.join(dir,'brain',id(n),'.system_generated','logs');
  const file=n=>path.join(logs(n),'transcript_full.jsonl');
  function add(n,{archived=0,busy=0,child=0,other=false}={}) {
    const location=pathToFileURL(other?home:project).href;
    db.prepare('INSERT INTO conversation_summaries VALUES (?,?,?,?,0,2,?,?,?,?)').run(
      id(n),JSON.stringify([location]),'CASCADE_RUN_STATUS_IDLE',busy,n,'Chat '+n,child,child?id(1):'');
    const flag=db.prepare('INSERT INTO conversations_fts VALUES (?,?,?)');
    flag.run(id(n),0,0);
    if (archived!==null) {
      flag.run(id(n),-1,archived);
    }
    fs.writeFileSync(path.join(dir,'conversations',id(n)+'.db'),'');
    fs.mkdirSync(logs(n),{recursive:true});
    fs.writeFileSync(file(n),[
      {type:'USER_INPUT',source:'USER_EXPLICIT',content:'public request '+n},
      {type:'PLANNER_RESPONSE',source:'MODEL',content:'answer '+n,thinking:'omit-me',tool_calls:[{args:'omit-me'}]},
    ].map((x,step_index)=>JSON.stringify({...x,step_index,status:'DONE'})+'\n').join(''));
  }
  function append(n,index,content,extra={}) {
    fs.appendFileSync(file(n),JSON.stringify({step_index:index,type:'USER_INPUT',source:'USER_EXPLICIT',status:'DONE',content,...extra})+'\n');
  }
  const runAs=(n,args,options)=>execute(project,[cli,'--ag',kind+':'+id(n),...args],options);
  const cmd=(n,...args)=>json(runAs(n,args));
  const batch=(...args)=>cmd(1,'capture','all','sessions',...args);
  const apply=(rows,...args)=>json(runAs(1,['capture','all','sessions','--apply','--stdin',...args],{input:JSON.stringify(rows)}));
  const flag=(n,x)=>db.prepare('UPDATE conversations_fts SET archived=? WHERE conversation_id=? AND chunk_index=-1').run(x,id(n));
  add(1,{busy:1});
  return {project,home,cli,execute,runAs,cmd,batch,add,id,apply,append,flag,file,db};
}

const agTest={skip:!process.getBuiltinModule?.('node:sqlite')};
test('Antigravity and Codex share the counter but bind separately even with the same UUID',agTest,t=>{
  const {cmd,execute,project,cli,id,runAs,add,append}=agFixture(t);
  const fromCodex=json(execute(project,[cli,'start','From Codex'],{thread:id(1)}));
  assert.equal(fromCodex.session,1);
  const resumed=cmd(1,'resume','1');
  assert.equal(resumed.session,'1-1');
  assert.equal(cmd(1,'resume','1').session,'1-1');
  assert.equal(cmd(1,'capture','current','session').session,'1-1');
  assert.equal(json(execute(project,[cli,'capture','current','session'],{thread:id(1)})).session,1);
  add(2);
  assert.equal(cmd(2,'start','--auto','New').session,2);
  assert.equal(cmd(2,'start','--auto','Again').session,2);
  add(3);
  append(3,2,'second');
  assert.equal(cmd(3,'start','--auto','Old').session,null);
  runAs(2,['resume','1'],{error:/已绑定其他任务/});
  runAs(2,['start','Bad'],{thread:id(2),error:/客户端/});
  const changed=cmd(2,'capture','current','session','--rev',cmd(2,'read',2).rev,'--rename','Local name');
  assert.equal(changed.title,'[2] Local name');
});

test('Antigravity CLI public history is paged, redacted and acknowledged incrementally',agTest,t=>{
  const {cmd,append,runAs}=agFixture(t,'cli');
  const cap=['capture','current','session'];
  append(1,2,'x'.repeat(8200)+' token=omit-me');
  const first=cmd(1,...cap,'--history');
  assert.ok(first.next);
  assert.equal(first.through,undefined);
  const last=cmd(1,...cap,'--history','--next',first.next);
  assert.ok(last.through);
  assert.match(first.excerpt,/public request 1/);
  assert.match(first.excerpt,/answer 1/);
  assert.doesNotMatch(first.excerpt+last.excerpt,/omit-me|thinking|tool_calls/);
  const created=cmd(1,...cap,'--title','Test','--summary','First','--through',last.through);
  assert.equal(created.session,1);
  assert.equal(cmd(1,...cap,'--history').rows,0);
  append(1,3,'additional');
  const delta=cmd(1,...cap,'--history');
  assert.equal(delta.rows,1);
  assert.match(delta.excerpt,/additional/);
  assert.doesNotMatch(delta.excerpt,/public request/);
  cmd(1,...cap,'--rev',created.rev,'--summary','Second','--through',delta.through);
  append(1,4,'cut',{truncated_fields:['content']});
  runAs(1,[...cap,'--history'],{error:/截断/});
});

test('Antigravity preview uses the -1 metadata row, excludes children and never applies unseen chats',agTest,t=>{
  const {batch,cmd,add,db,apply,id,project,runAs,append}=agFixture(t);
  add(2);add(3,{archived:1});add(4,{child:1});add(5,{other:true});
  add(6,{busy:1});add(7,{archived:null});add(8);
  db.prepare('INSERT INTO conversations_fts VALUES (?,-1,1)').run(id(8));
  const preview=batch();
  assert.equal(preview.rows.length,1);
  assert.equal(preview.archived,1);
  assert.equal(preview.active,2);
  assert.equal(preview.counts.unknown,2);
  assert.equal(preview.counts.busy,1);
  assert.equal(preview.rows[0].title,'Chat 2');
  assert.ok(!fs.existsSync(path.join(project,'.scratch/progress')));
  runAs(1,['start','admin'],{error:/不建档/});
  runAs(4,['start','child'],{error:/主会话/});
  runAs(5,['start','other'],{error:/工作副本/});
  append(1,2,'confirm');
  runAs(1,['capture','all','sessions'],{error:/第一条/});
  const [row]=batch('--read',preview.rows[0].key);
  assert.ok(row.ticket);
  assert.doesNotMatch(row.excerpt,/omit-me/);
  assert.equal(apply([{ticket:'unknown.'+row.ticket,summary:'invalid'}])[0].status,'skipped');
  const [saved]=apply([{ticket:row.ticket,summary:'confirmed'}]);
  assert.equal(saved.status,'saved');
  assert.equal(saved.localOnly,true);
  assert.equal(cmd(2,'capture','current','session').session,saved.task);
  assert.equal(apply([{ticket:row.ticket,summary:'duplicate'}])[0].status,'skipped');
  assert.equal(cmd(2,'capture','current','session','--history').rows,0);
  assert.equal(db.prepare('SELECT title FROM conversation_summaries WHERE conversation_id=?').get(id(2)).title,'Chat 2');
});

test('Antigravity can include archived chats explicitly and skips a changed preview',agTest,t=>{
  const {add,batch,flag,apply,append,db,id}=agFixture(t);
  add(2,{archived:1});add(3);add(4);add(5);
  const option='--include-archived';
  const plan=batch(option);
  assert.equal(plan.rows.length,4);
  const read=batch(option,...plan.rows.flatMap(x=>['--read',x.key]));
  assert.ok(read.every(x=>x.ticket));
  flag(3,1);
  append(4,2,'new turn');
  db.prepare('UPDATE conversation_summaries SET not_fully_idle=1 WHERE conversation_id=?').run(id(5));
  const rows=read.map(x=>({ticket:x.ticket,summary:'saved'}));
  const result=apply(rows,option);
  assert.equal(result.filter(x=>x.status==='saved').length,1);
  assert.equal(result.filter(x=>x.status==='skipped').length,3);
});

test('Antigravity archive and restore use positive evidence only; a missing row never recycles',agTest,t=>{
  const {add,cmd,execute,project,cli,flag,db,id}=agFixture(t);
  const sync=()=>json(execute(project,[cli,'sync-sessions']));
  add(2);
  const task=cmd(2,'start','One');
  flag(2,1);
  assert.equal(sync()[0].to,'archive');
  assert.equal(cmd(1,'read',task.session).archived,true);
  flag(2,0);
  assert.equal(sync()[0].to,'active');
  db.prepare('DELETE FROM conversations_fts WHERE conversation_id=?').run(id(2));
  assert.deepEqual(sync(),[]);
  db.prepare('DELETE FROM conversation_summaries WHERE conversation_id=?').run(id(2));
  assert.deepEqual(sync(),[]);
  assert.equal(cmd(1,'read',task.session).archived,false);
});

function lifecycleFixture(t) {
  const {home,project,cli,setup,execute} = userFixture(t);
  setup('--global');
  const clientFile=path.join(path.dirname(cli),'codex.mjs');
  const ids=[1,2].map(n=>'01234567-0000-7000-8000-00000000000'+n);
  const active=path.join(home,'.codex/sessions/2026/12/19');
  const archived=path.join(home,'.codex/archived_sessions');
  for(const dir of [active,archived]) {fs.mkdirSync(dir,{recursive:true});}
  const file = id => 'rollout-2026-12-19T10-00-00-'+id+'.jsonl';
  const original = path.join(project,'test-state.json');
  const state = {};
  const persist = () => fs.writeFileSync(original,JSON.stringify(state));
  fs.writeFileSync(clientFile, [
    "import * as fs from 'node:fs';",
    "export async function connectCodex(){return {",
    "close(){},async read(id){",
    "const row=JSON.parse(fs.readFileSync('test-state.json','utf8'))[id];",
    "if(row?.error){throw new Error(row.error);}",
    "if(!row){throw new Error('thread not loaded: '+id);}",
    "return {id,cwd:process.cwd(),...row};",
    "},async rename(id,name){",
    "const data=JSON.parse(fs.readFileSync('test-state.json','utf8'));",
    "data[id].name=name;fs.writeFileSync('test-state.json',JSON.stringify(data));",
    "}}}",
  ].join('\n'));
  const set = (id,status) => {
    const previous = state[id]?.path;
    const target = path.join(status==='archive'?archived:active, file(id));
    if(status==='delete'){
      fs.renameSync(previous,path.join(home,'removed-'+id));
      delete state[id];
    } else {
      if(previous) {fs.renameSync(previous,target);}
      else {fs.writeFileSync(target,'no transcript read');}
      state[id]={path:target};
    }
    persist();
  };
  const command = (thread,...args) => json(execute(project,[cli,...args],{thread}));
  const first=()=>{
    set(ids[0],'active');
    return command(ids[0],...capture,'--title','A','--summary','evidence');
  };
  return {home,project,cli,ids,state,persist,set,command,execute,first,
    sync:()=>command('','sync-sessions'), readTask:()=>command('','read',1)};
}

test('automatic lifecycle detaches every task index before manual cleanup', t=>{
  const {home,project,cli,ids,set,command,execute,first,sync,readTask}=lifecycleFixture(t);
  const root=first();
  const proof=path.join(path.dirname(root.file),'sample.txt');
  fs.writeFileSync(proof,'proof');
  set(ids[1],'active');
  command(ids[1],'resume',1);
  sync();
  set(ids[0],'archive');
  assert.deepEqual(sync(),[]);
  assert.equal(readTask().archived,false);
  set(ids[1],'archive');
  assert.deepEqual(sync(),[{task:1,from:'active',to:'archive'}]);
  assert.equal(readTask().archived,true);
  set(ids[0],'active');
  assert.deepEqual(sync(),[{task:1,from:'archive',to:'active'}]);
  set(ids[0],'delete');
  assert.deepEqual(sync(),[{task:1,from:'active',to:'archive'}]);
  set(ids[1],'delete');
  assert.deepEqual(sync(),[{task:1,from:'archive',to:'recycle'}]);
  const [item]=command('','list','--recycle');
  const kept=command('','read','--recycle',item.key);
  assert.ok(kept.recycled);
  assert.ok(read(kept.file).includes('evidence'));
  assert.equal(read(path.join(path.dirname(kept.file),'sample.txt')),'proof');
  assert.equal(item.title,'A');
  assert.doesNotMatch(path.basename(path.dirname(kept.file)),/^\d+-/);
  const index=path.join(project,'.scratch/progress/.sessions');
  assert.deepEqual(fs.readdirSync(index).filter(n=>/^1[.-]|^thread-/.test(n)),[]);
  assert.deepEqual(command('','list'),[]);
  assert.deepEqual(sync(),[]);
  execute(project,[cli,'done','1',kept.rev,'x'],{error:/用法/});
  const retired=path.dirname(kept.file);
  assert.ok(retired.startsWith(project+path.sep));
  fs.renameSync(retired,path.join(home,'manually-removed'));
  assert.deepEqual(sync(),[]);
  assert.deepEqual(command('','list','--recycle'),[]);
  assert.equal(command('','start','New').task,2);
  assert.equal(command('','list')[0].title,'New');
});

test('an unavailable client or an unverified thread cannot trigger recycling', t=>{
  const {ids,set,first,state,persist,sync,readTask,command}=lifecycleFixture(t);
  first();
  sync();
  set(ids[0],'delete');
  state[ids[0]]={error:'client unavailable'};
  persist();
  assert.deepEqual(sync(),[]);
  assert.equal(readTask().archived,false);
  delete state[ids[0]];
  persist();
  command('','resume',1);
  assert.deepEqual(sync(),[]);
  assert.ok(!readTask().recycled);
});

test('recycled tasks free their number before renumbering and restore under a new task number', t=>{
  const {project,cli,ids,state,persist,set,first,sync,command,execute}=lifecycleFixture(t);
  const root=first();
  const evidence=path.join(path.dirname(root.file),'evidence','1');
  fs.mkdirSync(evidence,{recursive:true});
  fs.writeFileSync(path.join(evidence,'report.txt'),'historical file');
  command(ids[0],'save',1,root.rev,'[Report](evidence/1/report.txt) with 1 row');
  sync();
  set(ids[1],'active');
  state[ids[1]].name='[2] B';
  persist();
  const live=command(ids[1],...capture,'--title','B','--summary','Current');
  assert.equal(live.task,2);
  set(ids[0],'delete');
  sync();
  const [item]=command('','list','--recycle');
  assert.equal(item.title,'A');
  assert.ok(!('task' in item) && !('session' in item));
  execute(project,[cli,'read','1'],{error:/未找到/});
  execute(project,[cli,'resume','1'],{error:/未找到/});
  assert.equal(command(ids[0],...capture).session,null);
  const plan=command('','renumber','sessions');
  assert.deepEqual(plan.tasks,[[2,1]]);
  command('','renumber','sessions','--apply',plan.token);
  assert.equal(command('','read',1).title,'[1] B');
  assert.equal(command(ids[1],...capture).task,1);
  const record=command('','read','--recycle',item.key);
  assert.match(read(record.file),/^# A\n\n已回收/);
  execute(project,[cli,'resume','--recycle',item.key],{thread:ids[1],error:/已绑定/});
  const restored=command('new','resume','--recycle',item.key);
  assert.equal(restored.task,2);
  assert.equal(restored.session,2);
  assert.equal(restored.title,'[2] A');
  const restoredBody = read(restored.file);
  const link = restoredBody.match(/\[Report\]\(([^)]+)\)/)[1];
  assert.equal(read(path.join(path.dirname(restored.file),link)), 'historical file');
  assert.match(restoredBody,/with 1 row/);
  assert.equal(command('','read',1).title,'[1] B');
  assert.deepEqual(command('','list','--recycle'),[]);
  execute(project,[cli,'resume','--recycle',item.key],{error:/回收/});
  execute(project,[cli,'read','--recycle','../1'],{error:/回收/});
});

test('recycled titles can repeat and copied 0.1.4 recycle records are detached on the next sync', t=>{
  const {project,ids,set,first,sync,command}=lifecycleFixture(t);
  const initial=first();
  sync();
  const dir=path.dirname(initial.file);
  const old=path.join(path.dirname(path.dirname(dir)),'recycle',path.basename(dir));
  fs.mkdirSync(path.dirname(old),{recursive:true});
  assert.ok(dir.startsWith(project+path.sep));
  fs.renameSync(dir,old);
  const index=path.join(project,'.scratch/progress/.sessions/1.json');
  const record=jsonFile(index);
  record.codex.deleted=true;
  fs.writeFileSync(index,JSON.stringify(record));
  set(ids[0],'delete');
  sync();
  assert.ok(!fs.existsSync(index));
  set(ids[1],'active');
  command(ids[1],...capture,'--title','A','--summary','second');
  sync();
  set(ids[1],'delete');
  sync();
  const items=command('','list','--recycle');
  assert.equal(items.length,2);
  assert.notEqual(items[0].key,items[1].key);
  assert.ok(items.every(r=>r.title==='A'));
  const texts=items.map(r=>read(command('','read','--recycle',r.key).file));
  assert.ok(texts.some(s=>s.includes('second')) && texts.some(s=>s.includes('evidence')));
});

test('recycle rolls back the index, binding and folder if the new metadata path is occupied',t=>{
  const {project,ids,set,command,execute,cli,first,sync}=lifecycleFixture(t);
  const root=first();
  sync();
  const marker=path.join(path.dirname(root.file),'.recycle.json');
  fs.writeFileSync(marker,'user file');
  const index=path.join(project,'.scratch/progress/.sessions');
  const before=fs.readdirSync(index).sort();
  set(ids[0],'delete');
  execute(project,[cli,'sync-sessions'],{error:/不能覆盖/});
  assert.deepEqual(fs.readdirSync(index).sort(),before);
  assert.equal(read(marker),'user file');
  assert.equal(command(ids[0],...capture).rev,root.rev);
  assert.deepEqual(command('','list','--recycle'),[]);
});

test('recycling frees the number of a manually removed legacy folder without recreating it',t=>{
  const {home,project,ids,first,set,command,sync}=lifecycleFixture(t);
  const original=first();
  sync();
  const dir=path.dirname(original.file);
  assert.ok(dir.startsWith(project+path.sep));
  const index=path.join(project,'.scratch/progress/.sessions/1.json');
  const info=jsonFile(index);
  info.codex.deleted=true;
  fs.writeFileSync(index,JSON.stringify(info));
  set(ids[0],'delete');
  fs.renameSync(dir,path.join(home,'user-removed'));
  sync();
  assert.ok(!fs.existsSync(index));
  assert.deepEqual(command('','list','--recycle'),[]);
});

test('shortcut menus use the correct client directories and follow the main installation', t => {
  const dir = fixture(t);
  const skills = path.join(dir, '.agents/skills');
  const codex = path.join(dir, '.codex/skills');
  const shortcuts = [...sharedCommands, ...codexCommands].sort();
  const preview = install(dir, '--dry-run');
  assert.ok(!fs.existsSync(skills));
  install(dir, '--no-compact-hook');
  const owner = jsonFile(path.join(dir, '.agents/session-progress.json'));
  assert.deepEqual(Object.keys(owner.shortcuts).sort(), shortcuts);
  for (const name of shortcuts) {
    assert.ok(preview.includes(name));
    const folder = path.join(codexCommands.includes(name) ? codex : skills, name);
    const file = path.join(folder, 'SKILL.md');
    const guide = read(file);
    assert.equal(guide.split('\n')[1], 'name: ' + name);
    const link = guide.match(/\[session-progress\]\(([^)]+)\)/)[1];
    assert.equal(fs.realpathSync(path.resolve(folder, link)), path.join(skills, 'session-progress/SKILL.md'));
    assert.ok(read(path.join(folder, 'agents/openai.yaml')).includes('$' + name));
  }
  assert.match(install(dir), /无需修改/);
  install(dir, '--uninstall');
  assert.deepEqual(fs.readdirSync(skills), []);
  assert.deepEqual(fs.readdirSync(codex), []);
});

test('shortcut collisions and later edits leave the project untouched', t => {
  const dir = fixture(t);
  const skill = path.join(dir, '.agents/skills/sp-resume');
  const conflict = path.join(skill, 'SKILL.md');
  fs.mkdirSync(skill, { recursive: true });
  fs.writeFileSync(conflict, 'User skill');
  run(dir, [installer, dir], { error: /sp-resume/ });
  assert.equal(read(conflict), 'User skill');
  assert.ok(!fs.existsSync(path.join(dir, entry)));
  assert.ok(!fs.existsSync(path.join(dir, 'AGENTS.md')));
  fs.renameSync(skill, path.join(dir, 'user-skill'));
  install(dir);
  const before = read(path.join(dir, '.agents/session-progress.json'));
  const modified = read(conflict) + 'Personal note\n';
  fs.writeFileSync(conflict, modified);
  for (const option of ['--update','--uninstall']) {
    run(dir, [installer, dir, option], { error: /sp-resume/ });
    assert.equal(read(conflict), modified);
    assert.equal(read(path.join(dir, '.agents/session-progress.json')), before);
    assert.ok(fs.existsSync(path.join(dir, entry)));
  }
});

test('the package command installs session-progress with its shortcuts', t => {
  const dir = fixture(t);
  const pkg = JSON.parse(read(path.join(root, 'package.json')));
  const command = path.resolve(root, pkg.bin['session-progress']);
  run(dir, [command, '.']);
  assert.ok(fs.existsSync(path.join(dir, entry)));
  assert.equal(json(progress(dir, 'start', 'Task')).session, 1);
  assert.deepEqual(fs.readdirSync(path.join(dir, '.agents/skills')).sort(), ['session-progress', ...sharedCommands]);
  assert.deepEqual(fs.readdirSync(path.join(dir, '.codex/skills')).sort(), codexCommands);
  run(dir, [command, '.', '--uninstall']);
  assert.ok(!fs.existsSync(path.join(dir, entry)));
  assert.ok(!fs.existsSync(path.join(dir, '.agents/session-progress.json')));
});

// A future distribution changes both its version and a payload file. Never edit the repository fixture.
function nextVersion(base) {
  const folder = path.join(base,'distribution/skills/session-progress');
  fs.cpSync(path.join(root,'skills/session-progress'),folder,{recursive:true});
  const versionFile = path.join(folder,'scripts/version.mjs');
  const current = jsonFile(path.join(root,'package.json')).version;
  assert.equal(run(base,[installer,'--version']).trim(),current);
  fs.writeFileSync(versionFile,read(versionFile).replace("version = '" + current + "'", "version = '99.0.0'"));
  fs.appendFileSync(path.join(folder,'SKILL.md'),'\nNext version.\n');
  return path.join(folder,'scripts/install.mjs');
}

test('the version reset recognizes an intact preview by both version and digest', async () => {
  const { verifyInstalledVersion } = await import('../skills/session-progress/scripts/version.mjs');
  const digest = 'c2802eef7c773be642b63da1c9e3068a8697e4e2a9850250ed14257223596eb5';
  const preview = { version: '0.13.1', digest };
  assert.equal(verifyInstalledVersion(preview, digest), preview.version);
  assert.throws(() => verifyInstalledVersion(preview, 'edited'), /本地修改/);
  assert.throws(() => verifyInstalledVersion({ version: '99.0.0', digest }, digest), /降级/);
});

test('a shortcut update backs up the old command and preserves unrelated skills', t => {
  const base = fixture(t);
  const dir = mkdir(base, 'project');
  install(dir);
  const unrelated = mkdir(path.join(dir, '.codex/skills'), 'other');
  const userFile = path.join(unrelated, 'SKILL.md');
  fs.writeFileSync(userFile, 'Personal');
  const shortcut = path.join(dir, '.agents/skills/sp-view/SKILL.md');
  const old = read(shortcut);
  const next = nextVersion(base);
  const source = path.join(path.dirname(next), 'shortcuts.mjs');
  fs.writeFileSync(source, read(source).replace('View a checkpoint.', 'View the last saved checkpoint.'));
  const backups = path.join(dir, '.scratch/session-progress-installer');
  const before = fs.readdirSync(backups);
  run(dir, [next, '.', '--update', '--dry-run']);
  assert.equal(read(shortcut), old);
  run(dir, [next, '.', '--update']);
  assert.notEqual(read(shortcut), old);
  const [backup] = fs.readdirSync(backups).filter(name => !before.includes(name));
  assert.equal(read(path.join(backups, backup, 'sp-view/SKILL.md')), old);
  assert.match(run(dir, [next, '.', '--update']), /无需修改/);
  run(dir, [next, '.', '--uninstall']);
  assert.ok(!fs.existsSync(shortcut));
  assert.equal(read(userFile), 'Personal');
});

test('update previews, upgrades in place and preserves activation, shared scope, evidence and session IDs', t => {
  const base = fixture(t);
  const dir = mkdir(base,'root');
  const child = mkdir(dir,'child');
  const agents = path.join(dir,'AGENTS.md');
  fs.writeFileSync(agents,'Existing rules\n');
  install(dir,'--hub',base,'--child','child');
  const target = path.join(dir,entry);
  const info = path.join(dir,'.agents/session-progress.json');
  const prior = jsonFile(info);
  const current = json(run(child,[target,...capture,'--title','Update','--summary','Keep me'],{thread:'first'}));
  const attachment = path.join(path.dirname(current.file),'evidence.txt');
  fs.writeFileSync(attachment,'evidence');
  const next = nextVersion(base);
  const upgrade = (...args) => run(dir,[next,'.','--update',...args]);
  const backups = path.join(dir,'.scratch/session-progress-installer');
  const original = fs.readdirSync(backups);
  fs.appendFileSync(agents,'Additional rule\n');
  const hooks = path.join(child,'.codex/hooks.json');
  const existing = jsonFile(hooks);
  existing.hooks.Stop.unshift({hooks:[{type:'command',command:'other'}]});
  fs.writeFileSync(hooks,JSON.stringify(existing));
  assert.match(upgrade('--dry-run'),/→ 99\.0\.0/);
  assert.deepEqual(fs.readdirSync(backups),original);
  assert.deepEqual(jsonFile(info),prior);
  upgrade();
  const updated = jsonFile(info);
  assert.equal(updated.version,'99.0.0');
  assert.notEqual(updated.digest,prior.digest);
  assert.deepEqual({...updated,version:prior.version,digest:prior.digest},prior);
  assert.equal(updated.hub,'..');
  assert.deepEqual(updated.children,['child']);
  assert.match(read(path.join(dir,'.agents/skills/session-progress/SKILL.md')),/Next version/);
  assert.equal(read(attachment),'evidence');
  assert.deepEqual(json(run(child,[target,...capture],{thread:'first'})),current);
  assert.equal(json(run(child,[target,'resume','1'],{thread:'next'})).session,'1-1');
  assert.deepEqual(jsonFile(hooks),existing);
  const after = fs.readdirSync(backups);
  const added = after.filter(name=>!original.includes(name));
  assert.equal(added.length,1);
  const backup = path.join(backups,added[0]);
  assert.deepEqual(jsonFile(path.join(backup,'session-progress.json')),prior);
  assert.ok(fs.existsSync(path.join(backup,'session-progress/SKILL.md')));
  assert.match(upgrade(),/无需修改/);
  assert.deepEqual(fs.readdirSync(backups),after);
  run(dir,[installer,dir,'--update'],{error:/降级/});
  run(dir,[next,'.','--uninstall']);
  assert.equal(read(agents),'Existing rules\nAdditional rule\n');
  assert.deepEqual(jsonFile(hooks),{hooks:{Stop:[existing.hooks.Stop[0]]}});
  assert.equal(read(attachment),'evidence');
});

test('update preserves opt-out and rejects unknown files, changed hooks, conflicting scope and local edits', t => {
  const base = fixture(t);
  const dir = mkdir(base,'project');
  const next = nextVersion(base);
  const update = [next,'.','--update'];
  run(dir,update,{error:/未找到/});
  run(dir,[...update,'--uninstall'],{error:/--update/});
  install(dir,'--no-compact-hook');
  const info = path.join(dir,'.agents/session-progress.json');
  const before = read(info);
  const dest = path.join(dir,'.agents/skills/session-progress');
  const file = path.join(dest,'SKILL.md');
  const original = read(file);
  fs.appendFileSync(file,'local');
  run(dir,update,{error:/本地修改/});
  assert.equal(read(info),before);
  assert.equal(read(file),original+'local');
  fs.writeFileSync(file,original);
  const extra = path.join(dest,'other.md');
  fs.writeFileSync(extra,'extra');
  run(dir,update,{error:/额外文件/});
  assert.equal(read(extra),'extra');
  fs.renameSync(extra,path.join(dir,'moved.md'));
  run(dir,[...update,'--hub',base],{error:/安装范围/});
  run(dir,update);
  assert.ok(!fs.existsSync(path.join(dir,'.codex/hooks.json')));
  assert.equal(jsonFile(info).hooksEnabled,false);
  const edited = mkdir(base,'edited');
  install(edited);
  const hooks = path.join(edited,'.codex/hooks.json');
  const config = jsonFile(hooks);
  config.hooks.Stop[0].hooks[0].command = 'echo custom';
  fs.writeFileSync(hooks,JSON.stringify(config));
  run(edited,update,{error:/Stop/});
  assert.deepEqual(jsonFile(hooks),config);
  assert.equal(read(path.join(edited,'.agents/skills/session-progress/SKILL.md')),original);
});

test('a copied skill works on demand and can enable startup without changing managed files', t => {
  const dir = fixture(t);
  const copy = path.join(dir, '.agents/skills/session-progress');
  fs.cpSync(path.join(root, 'skills/session-progress'), copy, { recursive: true });
  const setup = path.join(copy, 'scripts/install.mjs');
  const listFiles = folder => fs.readdirSync(folder, { withFileTypes: true }).flatMap(item => {
    const file = path.join(folder, item.name);
    return item.isDirectory() ? listFiles(file) : [[file, read(file)]];
  });
  const before = listFiles(copy);
  const first = json(progress(dir, 'start', 'Export'));
  progress(dir, 'save', first.session, first.rev, 'Use the same evidence.');
  const agents = path.join(dir, 'AGENTS.md');
  assert.ok(!fs.existsSync(agents));
  run(dir, [setup, '.']);
  assert.ok(read(agents).includes('.agents/skills/session-progress/SKILL.md'));
  run(dir,[installer,dir,'--update'],{error:/外部管理器/});
  run(dir,[setup,'.','--update']);
  assert.ok(progress(dir, 'resume', first.session).includes('Use the same evidence.'));
  assert.deepEqual(listFiles(copy), before);
  run(dir, [setup, '.', '--uninstall']);
  assert.deepEqual(listFiles(copy), before);
  assert.ok(!fs.existsSync(agents));
  assert.ok(fs.existsSync(first.file));
});

test('refuses a same-name skill or an edited managed block without touching it', t => {
  const dir = fixture(t);
  const other = path.join(dir, '.agents/skills/session-progress');
  fs.mkdirSync(other, { recursive: true });
  fs.writeFileSync(path.join(other, 'SKILL.md'), 'unrelated');
  run(dir, [installer, dir], { error: /同名/ });
  assert.equal(read(path.join(other, 'SKILL.md')), 'unrelated');
  assert.ok(!fs.existsSync(path.join(dir, 'AGENTS.md')));
  const project = mkdir(dir, 'project');
  install(project);
  const file = path.join(project, 'AGENTS.md');
  fs.appendFileSync(file, '<!-- session-progress:begin -->');
  const edited = read(file);
  run(project, [installer, project, '--uninstall'], { error: /标记/ });
  assert.equal(read(file), edited);
  assert.ok(fs.existsSync(path.join(project, entry)));
});


// Existing archives from older installations stay readable after removal of the manual command.
function archivedFixture(dir, id, rev, summary) {
  const saved = json(progress(dir, 'save', id, rev, summary));
  const src = path.dirname(saved.file);
  const archive = path.join(path.dirname(path.dirname(src)), 'archive');
  assert.equal(path.basename(path.dirname(src)), 'active');
  assert.ok(src.startsWith(dir + path.sep));
  fs.mkdirSync(archive,{recursive:true});
  fs.renameSync(src, path.join(archive, path.basename(src)));
  return json(progress(dir, 'read', id));
}

test('same task, separate sessions, archive and reopen, including an unkeyed client', t => {
  const dir = fixture(t);
  install(dir);
  assert.deepEqual(json(progress(dir, 'list')), []);
  assert.ok(!fs.existsSync(path.join(dir, '.scratch/progress')));
  const start = [entry, 'start', '导出结果：行数 / details'];
  const first = json(run(dir, start, { thread: 'example-a' }));
  assert.equal(first.task, 1);
  assert.equal(json(run(dir, start, { thread: 'example-a' })).session, 1);
  assert.equal(json(progress(dir, 'list', '导出'))[0].task, 1);
  const attachment = path.join(path.dirname(first.file), 'evidence/1/sample.csv');
  fs.mkdirSync(path.dirname(attachment), { recursive: true });
  fs.writeFileSync(attachment, '103,100\n');
  const saved = json(run(dir, [entry, 'save', 1, first.rev], {
    input: '保留样例\r\n[CSV](evidence/1/sample.csv)',
  }));
  const out = progress(dir, 'resume', 1);
  const second = json(out);
  assert.match(out, /保留样例\n\[CSV\]/);
  assert.equal(second.session, '1-1');
  assert.equal(second.task, 1);
  assert.equal(second.file, first.file);
  assert.equal(second.rev, saved.rev);
  assert.equal(second.title, '[1-1] 导出结果：行数 / details');
  const closed = archivedFixture(dir, second.session, second.rev, '已核实');
  assert.equal(closed.archived, true);
  assert.deepEqual(json(progress(dir, 'list')), []);
  assert.ok(progress(dir, 'read', 1).includes('已核实'));
  const third = json(progress(dir, 'resume', second.session));
  assert.equal(third.session, '1-2');
  assert.equal(third.file, first.file);
  assert.equal(third.task, 1);
  assert.equal(read(attachment), '103,100\n');
  install(dir, '--uninstall');
  assert.ok(fs.existsSync(first.file));
  install(dir);
  assert.equal(json(progress(dir, 'read', third.session)).file, first.file);
  assert.equal(json(progress(dir, 'resume', 1)).session, '1-3');
});

test('resumes by title or suffix keep the original number without advancing the global sequence', t => {
  const dir = fixture(t);
  install(dir);
  const index = path.join(dir, '.scratch/progress/.sessions');
  fs.mkdirSync(index, { recursive: true });
  fs.writeFileSync(path.join(index, 'last'), '350');
  const first = json(progress(dir, 'start', '导出排查'));
  assert.equal(first.title, '[351] 导出排查');
  const match = json(progress(dir, 'list', '导出'))[0];
  const resume = id => json(run(dir, [entry, 'resume', id], { thread: 'resumed' }));
  const second = resume(match.task);
  assert.equal(second.title, '[351-1] 导出排查');
  assert.equal(resume('351-1').session, second.session);
  const third = json(progress(dir, 'resume', '351-1'));
  assert.equal(third.title, '[351-2] 导出排查');
  assert.equal(third.task, 351);
  assert.equal(third.file, first.file);
  progress(dir, 'save', third.session, third.rev, '最新结论');
  for (const id of [351, '351-1', '351-2']) {
    assert.match(progress(dir, 'read', id), /上次保存于会话 351-2[\s\S]+最新结论/);
  }
  for (const invalid of ['351-0', '351-01', '351-1-1', '../351-2']) {
    run(dir, [entry, 'resume', invalid], { error: /正整数/ });
  }
  assert.equal(json(progress(dir, 'start', '另一个任务')).session, 352);
  assert.equal(json(progress(dir, 'resume', 352)).session, '352-1');
  assert.equal(json(progress(dir, 'resume', 351)).session, '351-3');
});

test('previous numeric resume IDs still lead to the original task without a migration', t => {
  const dir = fixture(t);
  install(dir);
  const first = json(progress(dir, 'start', 'Legacy'));
  const index = path.join(dir, '.scratch/progress/.sessions');
  const source = JSON.parse(read(path.join(index, '1.json')));
  const legacy = JSON.stringify({ ...source, id: 2, from: 1 });
  fs.writeFileSync(path.join(index, '2.json'), legacy);
  fs.writeFileSync(path.join(index, 'last'), '2');
  const resumed = json(progress(dir, 'resume', 2));
  assert.equal(resumed.title, '[1-1] Legacy');
  assert.equal(resumed.file, first.file);
  assert.equal(json(progress(dir, 'resume', 1)).session, '1-2');
  assert.equal(json(progress(dir, 'start', 'New')).session, 3);
  assert.equal(read(path.join(index, '2.json')), legacy);
});

test('shared hub allocates consecutive IDs without allowing cross-workspace reads', t => {
  const hub = fixture(t);
  const a = mkdir(hub, 'A');
  const b = mkdir(hub, 'B');
  for (const dir of [a, b]) {
    install(dir, '--hub', hub);
  }
  assert.equal(json(progress(a, 'start', 'Task A')).session, 1);
  assert.equal(json(progress(b, 'start', 'Task B')).session, 2);
  run(b, [entry, 'resume', 1], { error: /其他工作副本/ });
  run(a, [entry, 'read', 2], { error: /其他工作副本/ });
  run(a, [entry, 'read', '../2'], { error: /正整数/ });
  run(b, [entry, 'resume', 351], { error: /未找到/ });
  assert.equal(json(progress(a, 'resume', 1)).session, '1-1');
  run(b, [entry, 'resume', '1-1'], { error: /其他工作副本/ });
});

test('parent entry keeps child workspaces separate even when invoked from inside a subdirectory', t => {
  const parent = fixture(t);
  const left = mkdir(parent, 'left');
  const right = mkdir(parent, 'right');
  const nested = mkdir(left, 'src');
  const script = path.join(parent, entry);
  install(parent, '--child', 'left', '--child', 'right');
  for (const scope of [parent, left, right]) {
    const hooks = jsonFile(path.join(scope,'.codex/hooks.json')).hooks.SessionStart;
    assert.equal(hooks.length,1);
    const expected = useLauncher ? launcherCommand(path.dirname(script))+' progress' : 'session-progress/scripts/progress.mjs';
    assert.ok(hooks[0].hooks[0].command.includes(expected));
  }
  assert.equal(json(run(left, [script, 'start', 'Test'])).session, 1);
  assert.equal(json(run(nested, [script, 'resume', 1])).session, '1-1');
  run(right, [script, 'resume', 1], { error: /其他工作副本/ });
  assert.ok(!fs.existsSync(path.join(left, 'AGENTS.md')));
  install(parent,'--uninstall');
  for (const scope of [parent, left, right]) {
    assert.ok(!fs.existsSync(path.join(scope, '.codex/hooks.json')));
  }
});

test('concurrent resumes get distinct numbers and only one update can use a given revision', async t => {
  const dir = fixture(t);
  install(dir);
  const first = json(progress(dir, 'start', 'Run'));
  const exec = promisify(execFile);
  const invoke = (...args) => exec(process.execPath, [entry, ...args.map(String)], {
    cwd: dir, env: { ...process.env, CODEX_THREAD_ID: '' }, windowsHide: true, timeout: 20000,
  });
  const resumes = await Promise.all(Array.from({ length: 6 }, () => invoke('resume', 1)));
  const ids = resumes.map(result => json(result.stdout).session);
  assert.deepEqual(ids.sort(), ['1-1', '1-2', '1-3', '1-4', '1-5', '1-6']);
  assert.equal(json(progress(dir, 'start', 'Next')).session, 2);
  const saves = await Promise.allSettled(ids.map(id => invoke('save', id, first.rev, 'Writer ' + id)));
  assert.equal(saves.filter(r => r.status === 'fulfilled').length, 1);
  for (const result of saves) {
    if (result.status === 'rejected') {
      assert.match(result.reason.stderr, /其他会话更新/);
    }
  }
});

test('a linked progress folder cannot redirect writes to a different directory', t => {
  const base = fixture(t);
  const project = mkdir(base, 'project');
  const elsewhere = mkdir(base, 'elsewhere');
  install(project);
  fs.symlinkSync(elsewhere, path.join(project, '.scratch/progress'), 'junction');
  run(project, [entry, 'start', 'Draft'], { error: /链接/ });
  assert.deepEqual(fs.readdirSync(elsewhere), []);
});

// Replace only the temporary install's adapter. Tests never open a user's Codex home.
function localThreads(dir, names) {
  const adapter = path.join(dir, path.dirname(entry), 'codex.mjs');
  const file = path.join(dir, 'titles.json');
  fs.renameSync(adapter, adapter + '.original');
  fs.writeFileSync(adapter, [
    "import * as fs from 'node:fs';",
    "const load = () => JSON.parse(fs.readFileSync('titles.json', 'utf8'));",
    "const metadata = id => ({ id, cwd: process.cwd(), name: load()[id] });",
    "export async function connectCodex() {",
    "  return {",
    "    close() {},",
    "    async *threads() { for (const id of Object.keys(load())) { yield metadata(id); } },",
    "    async read(id) {",
    "      if (!load()[id]) { throw new Error('thread not loaded: ' + id); }",
    "      return metadata(id);",
    "    },",
    "    async rename(id, name) {",
    "      if (id === 'refuse') { return; }",
    "      fs.writeFileSync('titles.json', JSON.stringify({ ...load(), [id]: name }));",
    "    },",
    "  };",
    "}",
  ].join('\n'));
  fs.writeFileSync(file, JSON.stringify(names));
  return () => JSON.parse(read(file));
}

function openThread(dir, thread, ...args) {
  return json(run(dir, [entry, ...args], { thread }));
}

const capture = ['capture', 'current', 'session'];

function patchTurn(dir, rev, change, options = {}) {
  const args = [entry, ...capture, '--patch', ...(rev ? ['--rev', rev] : ['--title', 'Test'])];
  return run(dir, args, { thread: 'root', input: JSON.stringify(change), ...options });
}

test('protected facts survive compressed turns, plain saves, idle turns, archive and reopen', t => {
  const dir = fixture(t);
  install(dir);
  const initial = json(patchTurn(dir, null, {
    summary: '已复现导出异常',
    add: { scope:'只读，不修改业务文件', decision:'保留空行', evidence:'[样本](evidence/1/log.csv)', pending:'待核对第 101 行' },
  }));
  const middle = json(patchTurn(dir, initial.rev, {summary:'在看分页', add:{ result:'已排除表头' }}));
  const idle = openThread(dir, 'root', ...capture, '--rev', middle.rev, '--unchanged');
  assert.equal(idle.file, initial.file);
  const compact = json(progress(dir, 'save', 1, idle.rev, '继续排查'));
  const closed = archivedFixture(dir, 1, compact.rev, '本阶段结束');
  const history = path.join(path.dirname(closed.file), 'history');
  assert.equal(fs.readdirSync(history).length, 3);
  const earlier = fs.readdirSync(history).map(name => read(path.join(history, name))).join('\n');
  assert.ok(earlier.includes('已复现导出异常') && earlier.includes('在看分页'));
  const resumed = progress(dir, 'resume', 1);
  for (const fact of ['只读，不修改业务文件', '保留空行', 'evidence/1/log.csv', '待核对第 101 行', '已排除表头']) {
    assert.ok(resumed.includes(fact), fact);
  }
  assert.ok(!resumed.includes('已复现导出异常'));
  assert.equal(json(resumed).session, '1-1');
});

test('fact changes need explicit keys and reasons, and stale or invalid updates preserve the file', t => {
  const dir = fixture(t);
  install(dir);
  const initial = json(patchTurn(dir, null, {summary:'first',add:{rule:'first rule',todo:'open item'}}));
  const before = read(initial.file);
  for (const invalid of [
    {add:{rule:'silent overwrite'}}, {replace:{rule:{text:'new'}}},
    {resolve:{todo:''}}, {resolve:{missing:'reason'}}, {drop:['rule']},
  ]) {
    patchTurn(dir, initial.rev, { summary:'replace', ...invalid }, {error:/记录|理由|字段/});
    assert.equal(read(initial.file), before);
  }
  const current = json(patchTurn(dir, initial.rev, {
    summary:'latest',replace:{rule:{text:'new rule',reason:'user changed scope'}},
    resolve:{todo:'passed test 101'},
  }));
  const visible = read(current.file);
  assert.match(visible, /new rule/);
  assert.doesNotMatch(visible, /first rule|open item/);
  patchTurn(dir, initial.rev, {summary:'stale'}, {error:/其他会话更新/});
  assert.equal(read(current.file), visible);
  const history = path.join(path.dirname(current.file), 'history');
  assert.equal(fs.readdirSync(history).length, 1);
  const old = read(path.join(history, fs.readdirSync(history)[0]));
  assert.ok(old.startsWith(before));
  assert.match(old, /user changed scope/);
  assert.match(old, /passed test 101/);
});

test('older snapshots stay visible until explicitly reconciled and long summaries are preserved', t => {
  const dir = fixture(t);
  install(dir);
  const legacy = openThread(dir, 'root', ...capture, '--title', 'Legacy', '--summary', '## 已确认\n\n不可变更协议\n\n版本 2.0');
  const backup = read(legacy.file).replace('## 已确认', '## 版本一裁定\n\n## 已确认');
  fs.writeFileSync(legacy.file + '.bak', backup);
  const saved = json(patchTurn(dir, legacy.rev, {summary:'next', add:{task:'Test'}}));
  const history = path.join(path.dirname(legacy.file), 'history');
  assert.ok(fs.readdirSync(history).some(name => read(path.join(history, name)) === backup));
  assert.match(read(saved.file), /不可变更协议/);
  const long = '开头' + '内容'.repeat(3000) + '末尾';
  const updated = json(patchTurn(dir, saved.rev, {
    summary:long, add:{contract:'协议 2.0 不可变更'},resolve:{legacy:'已拆分到 contract'},
  }));
  assert.ok(read(updated.file).endsWith(long + '\n'));
  assert.ok(read(updated.file).includes('协议 2.0 不可变更'));
  assert.ok(!read(updated.file).includes('## 已确认'));
});

test('per-turn checkpoints preserve text on follow-ups, enforce revisions and never create a new number', t => {
  const dir = fixture(t);
  install(dir);
  const bound = openThread(dir, 'chat', 'start', 'Report');
  const unchanged = rev => [entry, ...capture, '--rev', rev, '--unchanged'];
  run(dir, unchanged(bound.rev), { thread: 'chat', error: /摘要/ });
  const text = '已验证\n\n- 第 1 条结论\n- [证据](evidence/1/report.md)';
  const first = openThread(dir, 'chat', ...capture, '--rev', bound.rev, '--summary', text);
  const before = read(first.file);
  const second = json(run(dir, unchanged(first.rev), { thread: 'chat' }));
  assert.equal(second.session, 1);
  assert.notEqual(second.rev, first.rev);
  assert.ok(read(first.file).endsWith(text + '\n'));
  assert.equal(read(first.file + '.bak'), before);
  run(dir, unchanged(first.rev), { thread: 'chat', error: /其他会话更新/ });
  run(dir, unchanged(second.rev), { thread: 'unbound', error: /未绑定/ });
  run(dir, [...unchanged(second.rev), '--summary', 'conflict'], { thread: 'chat', error: /unchanged/ });
  const final = openThread(dir, 'chat', ...capture, '--rev', second.rev, '--summary', '本轮新决定');
  assert.match(read(final.file), /本轮新决定/);
  assert.equal(json(progress(dir, 'start', 'Next')).session, 2);
});

test('per-turn updates work without a native thread ID and preserve archive status', t => {
  const dir = fixture(t);
  install(dir);
  const first = json(progress(dir, ...capture, '--title', 'History', '--summary', 'Initial'));
  const done = archivedFixture(dir, first.session, first.rev, 'Final');
  const idle = json(progress(dir, ...capture, '--session', first.session, '--rev', done.rev, '--unchanged'));
  assert.equal(idle.archived, true);
  assert.equal(idle.file, done.file);
  assert.ok(read(idle.file).endsWith('Final\n'));
});

test('capture current session writes a real checkpoint before numbering the existing chat', t => {
  const dir = fixture(t);
  install(dir);
  const titles = localThreads(dir, { current: '旧会话排查', unrelated: '旧会话排查' });
  const probe = () => openThread(dir, 'current', ...capture);
  assert.equal(probe().session, null);
  assert.ok(!fs.existsSync(path.join(dir, '.scratch/progress')));
  const meta = json(run(dir, [entry, ...capture, '--stdin', '--sync-title'], {
    thread: 'current', input: '目标与范围\r\n已排除表头问题。\r\n下一步查分页。',
  }));
  assert.equal(meta.title, '[1] 旧会话排查');
  assert.deepEqual(titles(), { current: meta.title, unrelated: '旧会话排查' });
  assert.match(read(meta.file), /已排除表头问题。\n下一步查分页。/);
  assert.ok(!fs.existsSync(meta.file + '.bak'));
  assert.equal(probe().rev, meta.rev);
  run(dir, [entry, ...capture, '--title', '其他标题', '--summary', '覆盖'], { thread: 'current', error: /--rev/ });
  const update = openThread(dir, 'current', ...capture, '--summary', '已检查分页', '--rev', meta.rev, '--sync-title');
  assert.equal(update.session, 1);
  assert.equal(update.title, meta.title);
  assert.equal(titles().current, meta.title);
  run(dir, [entry, ...capture, '--summary', '过期', '--rev', meta.rev], { thread: 'current', error: /其他会话更新/ });
  assert.match(read(meta.file), /已检查分页/);
  assert.equal(openThread(dir, 'new', 'resume', 1).session, '1-1');
  assert.equal(openThread(dir, 'another', 'start', '其他任务').task, 2);
});

test('capture current session preserves a continuation and never infers identity from a title', t => {
  const dir = fixture(t);
  install(dir);
  const titles = localThreads(dir, { continuation: '[1-1] 自定义标题' });
  const root = openThread(dir, 'one', 'start', '同名任务');
  const sub = openThread(dir, 'continuation', 'resume', root.task);
  const result = openThread(dir, 'continuation', ...capture, '--rev', sub.rev, '--summary', '续接成果', '--sync-title');
  assert.equal(result.session, '1-1');
  assert.equal(titles().continuation, '[1-1] 自定义标题');
  assert.match(read(root.file), /会话 1-1[\s\S]+续接成果/);
  const other = openThread(dir, 'two', ...capture, '--title', '同名任务', '--summary', '一个独立的任务');
  assert.equal(other.task, 2);
  assert.notEqual(other.file, root.file);
  assert.equal(openThread(dir, 'third', 'resume', 1).session, '1-2');
});

test('rename keeps the binding, evidence, facts and suffix, and changes the shared title', t => {
  const dir = fixture(t);
  install(dir);
  const titles = localThreads(dir, {root:'[1] Old', child:'[1-1] Old', other:'[1-2] Old'});
  const root = json(run(dir, [entry, ...capture, '--title', 'Old', '--patch'], {
    thread:'root', input:JSON.stringify({summary:'Next step', add:{scope:'Keep limits'}}),
  }));
  const child = openThread(dir, 'child', 'resume', '1');
  openThread(dir, 'other', 'resume', '1');
  const pathBefore = path.join(path.dirname(root.file), 'evidence.txt');
  fs.writeFileSync(pathBefore, 'sample');
  const oldText = read(root.file);
  const renamed = openThread(dir,'child',...capture,'--rev',child.rev,'--rename','New / 导出');
  assert.equal(renamed.title, '[1-1] New / 导出');
  assert.equal(renamed.file,root.file);
  assert.notEqual(renamed.rev,root.rev);
  assert.equal(read(root.file), oldText.replace('# Old', '# New / 导出'));
  assert.deepEqual(titles(), {root:'[1] Old',child:'[1-1] New / 导出',other:'[1-2] Old'});
  assert.equal(read(pathBefore),'sample');
  assert.deepEqual(json(progress(dir,'list','导出')), [{task:1,title:'New / 导出'}]);
  assert.deepEqual(json(progress(dir,'list','Old')), []);
  assert.equal(json(progress(dir,'read','1-2')).title, '[1-2] New / 导出');
  run(dir,[entry,...capture,'--rev',root.rev,'--rename','Stale'],{thread:'root',error:/其他会话更新/});
  assert.equal(titles().root, '[1] Old');
  const saved = openThread(dir,'root',...capture,'--rev',renamed.rev,'--summary','More','--sync-title');
  openThread(dir,'other',...capture,'--rev',saved.rev,'--summary','Another','--sync-title');
  assert.match(read(root.file),/^# New \/ 导出\n/);
  assert.match(read(root.file),/Keep limits/);
  assert.equal(openThread(dir,'fresh','resume','1-2').title,'[1-3] New / 导出');
});

test('sidebar title changes sync on reviewed saves, including a removed prefix, never on reads', t => {
  const items = [{id:'a',type:'agentMessage',text:'first'}];
  const {dir,initial,current,readPage,rows,refresh}=historyFixture(t,items);
  rows[0].name='[1] 手工修改';
  refresh();
  let page=readPage();
  assert.match(read(initial.file),/^# Test\n/);
  const step=current(...capture,'--rev',initial.rev,'--unchanged','--through',page.through);
  assert.equal(step.title,'[1] 手工修改');
  assert.equal(readPage().rows,0);
  rows[0].name='第二次改名';
  items.push({id:'b',type:'agentMessage',text:'second'});
  refresh();
  page=readPage();
  const next=current(...capture,'--rev',step.rev,'--summary','Saved again','--through',page.through);
  assert.equal(next.title,'[1] 第二次改名');
  assert.equal(jsonFile(path.join(dir,'fake-threads.json'))[0].name,next.title);
  assert.match(read(initial.file),/^# 第二次改名\n/);
  assert.equal(readPage().rows,0);
  rows[0].name='[999] Other task';
  items.push({id:'c',type:'agentMessage',text:'third'});
  refresh();
  const end=current(...capture,'--rev',next.rev,'--summary','Keep this','--through',readPage().through);
  assert.match(end.titleWarning,/编号/);
  assert.match(read(initial.file),/^# 第二次改名[\s\S]+Keep this/);
  assert.equal(readPage().rows,0);
});

test('rename rejects missing bindings, conflicting IDs, bad names and failed readback without changing data', t => {
  const dir=fixture(t);
  install(dir);
  const titles=localThreads(dir,{refuse:'[1] Original',unbound:'[1] Incorrect'});
  const start=openThread(dir,'refuse',...capture,'--title','Original','--summary','Keep me');
  const cmd=[entry,...capture,'--rev',start.rev,'--rename'];
  run(dir,[...cmd,'Attempt'],{thread:'unbound',error:/未绑定/});
  for (const name of ['[2] Bad','[1] [2] Bad','  ','a\nb','x'.repeat(81)]) {
    run(dir,[...cmd,name],{thread:'refuse',error:/编号|标题/});
  }
  run(dir,[...cmd,'Valid'],{thread:'refuse',error:/改名|标题/});
  assert.equal(titles().refuse,'[1] Original');
  assert.equal(json(progress(dir,'read','1')).rev,start.rev);
  assert.deepEqual(json(progress(dir,'list')),[{task:1,title:'Original'}]);
});

test('rename restores the previous title on disk and in the client if updating a child fails', t => {
  const dir = fixture(t);
  install(dir);
  const titles = localThreads(dir, {root:'[1] Original', child:'[1-1] Original'});
  const root = openThread(dir, 'root', ...capture, '--title','Original','--summary','Keep this');
  const child = openThread(dir, 'child', 'resume', 1);
  const index = path.join(dir, '.scratch/progress/.sessions');
  const before = read(path.join(index, '1.json'));
  fs.mkdirSync(path.join(index,'1-1.json.bak'));
  run(dir, [entry,...capture,'--rename','New','--rev',child.rev], {thread:'child',error:/EISDIR|EACCES|EPERM|EEXIST/});
  assert.equal(read(path.join(index,'1.json')),before);
  assert.equal(openThread(dir, 'root',...capture).rev,root.rev);
  assert.equal(titles().child,'[1-1] Original');
});

test('title sync adopts a manually edited name, preserving the ID and history on repeated calls', t => {
  const dir = fixture(t);
  install(dir);
  const titles = localThreads(dir, {root:'Manual'});
  const first = openThread(dir,'root',...capture,'--title','Old','--summary','Keep this');
  const sync = () => openThread(dir,'root',...capture,'--sync-title');
  const current = sync();
  assert.equal(titles().root,'[1] Manual');
  assert.equal(current.rev,sync().rev);
  assert.match(read(first.file),/^# Manual\n/);
  const folder = path.join(path.dirname(first.file),'history');
  assert.equal(fs.readdirSync(folder).length,1);
  assert.match(read(path.join(folder,fs.readdirSync(folder)[0])),/^# Old\n/);
});

test('explicit rename keeps an empty or archived checkpoint usable without a native ID', t => {
  const dir=fixture(t);
  install(dir);
  const first=json(progress(dir,'start','Old'));
  const named=json(progress(dir,...capture,'--session','1','--rev',first.rev,'--rename','[1] New'));
  assert.equal(named.title,'[1] New');
  const closed = archivedFixture(dir, 1, named.rev, 'Keep me');
  const renamed=json(progress(dir,...capture,'--session','1','--rev',closed.rev,'--rename','Closed'));
  assert.equal(renamed.archived,true);
  assert.match(read(renamed.file),/^# Closed[\s\S]+Keep me/);
  assert.equal(json(progress(dir,'resume',1)).title,'[1-1] Closed');
});

test('capture current session validates input and can retry the title without a second task', t => {
  const dir = fixture(t);
  install(dir);
  const titles = localThreads(dir, { refuse: '保留原标题' });
  run(dir, [entry, 'capture', 'session'], { error: /capture current session/ });
  run(dir, [entry, ...capture, '--title', '空白', '--summary', '  '], { error: /UTF-8/ });
  run(dir, [entry, ...capture, '--title', '损坏', '--summary', '乱码\uFFFD'], { error: /UTF-8/ });
  run(dir, [entry, ...capture, '--title', '[18] 未知绑定', '--summary', '拒绝猜号'], { error: /已有编号/ });
  run(dir, [entry, ...capture, '--sync-title', '--summary', '检查点'], { thread: 'refuse', error: /标题/ });
  const saved = openThread(dir, 'refuse', ...capture);
  assert.equal(saved.task, 1);
  assert.match(read(saved.file), /检查点/);
  run(dir, [entry, ...capture, '--sync-title'], { thread: 'refuse', error: /标题/ });
  assert.equal(titles().refuse, '保留原标题');
  assert.equal(json(progress(dir, 'list')).length, 1);
});

test('capture current session supports a client without a native ID and refuses foreign bindings', t => {
  const dir = fixture(t);
  install(dir);
  const first = json(progress(dir, ...capture, '--title', '本地任务', '--summary', '第一次整理'));
  const saved = json(progress(dir, ...capture, '--session', first.session, '--rev', first.rev, '--summary', '补充进度'));
  assert.equal(saved.session, 1);
  assert.match(read(first.file), /补充进度/);
  const other = openThread(dir, 'another', 'start', 'Other');
  run(dir, [entry, ...capture, '--session', first.session, '--rev', saved.rev, '--summary', '覆盖'],
    { thread: 'another', error: /绑定/ });
  run(dir, [entry, ...capture, '--session', other.session], { error: /绑定/ });
  assert.match(read(first.file), /补充进度/);
});

test('capture current session before installation reuses the same store after activation', t => {
  const hub = fixture(t);
  const dir = mkdir(hub, 'existing');
  const helper = path.join(root, 'skills/session-progress/scripts/progress.mjs');
  const initial = json(run(dir, [helper, ...capture, '--hub', hub, '--title', '旧项目', '--summary', '旧决定'],
    { thread: 'existing-chat' }));
  assert.ok(!fs.existsSync(path.join(dir, '.agents')));
  assert.ok(!fs.existsSync(path.join(dir, 'AGENTS.md')));
  assert.ok(initial.file.startsWith(path.join(hub, '.scratch/progress/existing') + path.sep));
  install(hub, '--child', 'existing');
  const second = json(run(dir, [path.join(hub, entry), ...capture], { thread: 'existing-chat' }));
  assert.equal(second.file, initial.file);
  assert.equal(second.rev, initial.rev);
  assert.equal(json(run(dir, [path.join(hub, entry), 'resume', 1], { thread: 'next' })).session, '1-1');
});

test('standalone handoff reuses an uninstalled shared store without enabling automatic startup', t => {
  const hub = fixture(t);
  const dir = mkdir(hub, 'project-b');
  const other = mkdir(hub, 'project-a');
  const helper = path.join(root, 'skills/session-progress/scripts/progress.mjs');
  const args = [helper,...capture,'--hub','..'];
  const initial = json(run(dir,[...args,'--title','Draft','--summary','Keep me'],{thread:'a'}));
  const resume = [helper,'resume','1','--hub','..'];
  run(other,resume,{thread:'b',error:/其他工作副本/});
  run(dir,[helper,'start','New'],{error:/已安装/});
  run(dir,[helper,'resume','1','--hub',other],{error:/工作副本/});
  assert.equal(json(run(dir,[helper,'list','--hub','..']))[0].task,1);
  assert.equal(json(run(dir,[helper,'read','1','--hub','..'])).rev,initial.rev);
  const next = json(run(dir,resume,{thread:'b'}));
  assert.equal(next.session,'1-1');
  assert.equal(next.file,initial.file);
  assert.deepEqual(json(run(dir,resume,{thread:'b'})),next);
  assert.deepEqual(json(run(dir,args,{thread:'b'})),next);
  assert.deepEqual(fs.readdirSync(dir),[]);
  install(dir,'--hub',hub);
  assert.deepEqual(openThread(dir,'b',...capture),next);
  run(dir,resume,{thread:'c',error:/不能临时更换/});
});

test('capture current session keeps a closed task archived and rejects a different hub', t => {
  const dir = fixture(t);
  install(dir);
  const first = openThread(dir, 'existing', 'start', '已结案');
  const closed = archivedFixture(dir, 1, first.rev, '旧结论');
  const saved = openThread(dir, 'existing', ...capture, '--rev', closed.rev, '--summary', '补齐结案证据');
  assert.equal(saved.archived, true);
  assert.equal(saved.file, closed.file);
  assert.match(read(saved.file), /补齐结案证据/);
  assert.deepEqual(json(progress(dir, 'list')), []);
  run(dir, [entry, ...capture, '--hub', '..'], { thread: 'existing', error: /不能临时更换/ });
});

test('renumber requires the sessions target for preview and apply', t => {
  const dir = fixture(t);
  install(dir);
  localThreads(dir, {});
  openThread(dir, 'gone', 'start', 'old');
  const flags = ['--deleted-through', 1];
  const { token } = json(progress(dir, 'renumber', 'sessions', ...flags));
  for (const args of [[], ['tasks'], flags, [...flags, '--apply', token]]) {
    run(dir, [entry, 'renumber', ...args], { error: /renumber sessions/ });
  }
  assert.equal(json(progress(dir, 'read', 1)).task, 1);
  assert.ok(!fs.existsSync(path.join(dir, '.scratch/progress/.renumber')));
});

test('renumber sessions keeps suffixes, titles, live bindings, evidence, archive and counters together', t => {
  const dir = fixture(t);
  install(dir);
  const titles = localThreads(dir, {
    root: '[2] 自定标题', child: '[2-1] 审查', other: '[3] 审查',
  });
  openThread(dir, 'gone', 'start', '审查');
  openThread(dir, 'root', 'start', '审查');
  const sub = openThread(dir, 'child', 'resume', 2);
  const evidence = path.join(path.dirname(sub.file), 'evidence/2-1');
  fs.mkdirSync(evidence, { recursive: true });
  fs.writeFileSync(path.join(evidence, 'notes.txt'), 'original');
  patchTurn(dir, sub.rev, {summary:'待检查',add:{proof:'原来有 2 行 [证据](evidence/2-1/notes.txt)'}}, {thread:'child'});
  const other = openThread(dir, 'other', 'start', '审查');
  archivedFixture(dir, 3, other.rev, 'done');
  const request = ['renumber', 'sessions', '--deleted-through', 1];
  const preview = json(progress(dir, ...request));
  assert.deepEqual(preview.tasks, [[1, null], [2, 1], [3, 2]]);
  assert.equal(titles().root, '[2] 自定标题');
  assert.ok(fs.existsSync(sub.file));
  const result = json(progress(dir, ...request, '--apply', preview.token));
  assert.equal(result.verified, 3);
  assert.deepEqual(titles(), { root: '[1] 自定标题', child: '[1-1] 审查', other: '[2] 审查' });
  assert.ok(fs.existsSync(path.join(result.backup, 'folders/1/progress.md')));
  const root = json(progress(dir, 'read', 1));
  assert.equal(openThread(dir, 'child', 'resume', 1).session, '1-1');
  assert.match(read(root.file), /任务 1 · 上次保存于会话 1-1/);
  assert.ok(read(root.file).includes('原来有 2 行 [证据](evidence/1-1/notes.txt)'));
  patchTurn(dir, root.rev, {summary:'新会话继续检查'}, {thread:'child'});
  assert.ok(read(root.file).includes('原来有 2 行 [证据](evidence/1-1/notes.txt)'));
  assert.equal(read(path.join(path.dirname(root.file), 'evidence/1-1/notes.txt')), 'original');
  assert.equal(json(progress(dir, 'read', 2)).archived, true);
  assert.equal(json(progress(dir, 'resume', '1-1')).session, '1-2');
  assert.equal(json(progress(dir, 'start', '新任务')).session, 3);
});

test('a failed client readback restores earlier titles and never commits the new index', t => {
  const dir = fixture(t);
  install(dir);
  const names = { ok: '[2] First', refuse: '[2-1] Second' };
  const titles = localThreads(dir, names);
  openThread(dir, 'gone', 'start', 'old');
  openThread(dir, 'ok', 'start', 'First');
  const previous = openThread(dir, 'refuse', 'resume', 2);
  const args = ['renumber', 'sessions', '--deleted-through', 1];
  const { token } = json(progress(dir, ...args));
  run(dir, [entry, ...args, '--apply', token], { error: /标题回读失败.*已撤回/ });
  assert.deepEqual(titles(), names);
  assert.equal(json(progress(dir, 'read', '2-1')).file, previous.file);
  assert.equal(openThread(dir, 'ok', 'resume', 2).session, 2);
});

test('a local evidence collision after title changes rolls back files and titles', t => {
  const dir = fixture(t);
  install(dir);
  const titles = localThreads(dir, { live: '[2] Report' });
  const old = openThread(dir, 'gone', 'start', 'Report');
  const current = openThread(dir, 'live', 'start', 'Report');
  const folder = path.dirname(current.file);
  const evidence = mkdir(folder, 'evidence');
  for (const id of ['1', '2']) {
    fs.writeFileSync(path.join(mkdir(evidence, id), 'note.txt'), id);
  }
  const args = ['renumber', 'sessions', '--deleted-through', 1];
  const preview = json(progress(dir, ...args));
  run(dir, [entry, ...args, '--apply', preview.token], { error: /占用.*已撤回/ });
  assert.equal(titles().live, '[2] Report');
  assert.equal(json(progress(dir, 'read', 1)).file, old.file);
  assert.equal(json(progress(dir, 'read', 2)).file, current.file);
  assert.equal(read(path.join(evidence, '1/note.txt')), '1');
  assert.equal(read(path.join(evidence, '2/note.txt')), '2');
});

test('renumber sessions rejects a live deletion, stale preview or unverified session', t => {
  const dir = fixture(t);
  install(dir);
  const titles = localThreads(dir, { live: '[2] Original' });
  openThread(dir, 'gone', 'start', 'old');
  const live = openThread(dir, 'live', 'start', 'Original');
  run(dir, [entry, 'renumber', 'sessions', '--deleted-through', 2], { error: /仍可读取/ });
  const args = ['renumber', 'sessions', '--deleted-through', 1];
  const { token } = json(progress(dir, ...args));
  progress(dir, 'save', 2, live.rev, 'changed');
  run(dir, [entry, ...args, '--apply', token], { error: /过期/ });
  progress(dir, 'start', 'No client ID');
  run(dir, [entry, ...args], { error: /缺少可核验/ });
  assert.equal(titles().live, '[2] Original');
  assert.ok(fs.existsSync(live.file));
});

test('legacy hashes identify client threads, with other workspaces reserved', t => {
  const hub = fixture(t);
  const dir = mkdir(hub, 'here');
  const other = mkdir(hub, 'elsewhere');
  install(dir, '--hub', hub);
  install(other, '--hub', hub);
  const titles = localThreads(dir, { old: '[3] Same', unrelated: '[3] Same' });
  openThread(dir, 'gone', 'start', 'gone');
  const keep = openThread(other, 'outside', 'start', 'outside');
  openThread(dir, 'old', 'start', 'Same');
  const file = path.join(hub, '.scratch/progress/.sessions/3.json');
  const old = JSON.parse(read(file));
  delete old.threadId;
  fs.writeFileSync(file, JSON.stringify(old));
  const args = ['renumber', 'sessions', '--deleted-through', 1];
  const { token } = json(progress(dir, ...args));
  progress(dir, ...args, '--apply', token);
  assert.deepEqual(titles(), { old: '[1] Same', unrelated: '[3] Same' });
  assert.equal(json(progress(other, 'read', 2)).file, keep.file);
  assert.equal(json(progress(dir, 'start', 'next')).task, 3);
});

test('after all confirmed deletions the next task starts at one', t => {
  const dir = fixture(t);
  install(dir);
  localThreads(dir, {});
  openThread(dir, 'gone', 'start', 'old');
  const args = ['renumber', 'sessions', '--deleted-through', 1];
  const preview = json(progress(dir, ...args));
  progress(dir, ...args, '--apply', preview.token);
  assert.deepEqual(json(progress(dir, 'list')), []);
  assert.equal(json(progress(dir, 'start', 'Fresh')).task, 1);
});

// All bulk tests replace the client inside a disposable project.
const bulk = ['capture', 'all', 'sessions'];

function batchFixture(dir, rows) {
  const adapter = path.join(dir, path.dirname(entry), 'codex.mjs');
  const file = path.join(dir, 'fake-threads.json');
  fs.renameSync(adapter, adapter + '.original');
  fs.writeFileSync(file, JSON.stringify(rows));
  fs.writeFileSync(adapter, [
    "import * as fs from 'node:fs';",
    "const load = () => JSON.parse(fs.readFileSync('fake-threads.json', 'utf8'));",
    "const save = rows => fs.writeFileSync('fake-threads.json', JSON.stringify(rows));",
    "const meta = ({messages, turn, ...row}) => ({cwd:process.cwd(), archived:false, status:'idle', ...row});",
    "const find = (rows,id) => rows.find(r=>r.id===id);",
    "export async function connectCodex(){ return {",
    "  close(){},",
    "  async *threads(){ for (const r of load()){yield meta(r);} },",
    "  async read(id){return meta(find(load(),id) || {id, name:'Controller',status:'active'});},",
    "  async opening(id){",
    "    const chat=find(load(),id);",
    "    return {turnId:'first-'+id, fresh:!chat?.existing};",
    "  },",
    "  async latestTurn(id){return find(load(),id).turn;},",
    "  async *items(id,after){",
    "    fs.appendFileSync('reads.txt', id+'\\n');",
    "    const chat=find(load(),id);",
    "    const items=chat.items || (chat.messages || []).map((text,i)=>({type:'userMessage',id:String(i),content:[{type:'text',text}]}));",
    "    let found=!after;",
    "    for (const item of items) {",
    "      const turnId=item.turnId || 'first';",
    "      if(after && turnId===after.turnId && item.id===after.itemId){found=true;}",
    "      if(found){yield {turnId,item,outputDeferred:item.deferred};}",
    "    }",
    "    const rows=load(); const row=find(rows,id);",
    "    if(row.busyAfterRead){row.status='active';save(rows);}",
    "  },",
    "  async readItem(id,turnId,key){",
    "    fs.appendFileSync('detail.txt', key+'\\n');",
    "    return {turnId,item:find(load(),id).items.find(item=>item.id===key)};",
    "  },",
    "  async rename(id,name){",
    "    const rows=load(); const row=find(rows,id);",
    "    if(row.archived){throw Error('no rollout found');}",
    "    row.name=name; save(rows);",
    "  },",
    "  async unarchive(id){const rows=load();find(rows,id).archived=false;save(rows);},",
    "  async archive(id){",
    "    const rows=load(); const row=find(rows,id);",
    "    if(row.restoreFailure){throw Error('test archive failure');}",
    "    row.archived=true; save(rows);",
    "  }",
    "};}",
  ].join('\n'));
  return file;
}

function batchRead(dir, rows, ...extra) {
  return json(progress(dir, ...bulk, ...extra, ...rows.flatMap(row => ['--read', row.key])));
}

test('automatic start leaves old, pre-install and unknown sessions untouched until explicit capture', t => {
  const dir = fixture(t);
  install(dir);
  const activated = JSON.parse(read(path.join(dir, '.agents/session-progress.json'))).activatedAt;
  assert.ok(activated > 0);
  install(dir);
  assert.equal(JSON.parse(read(path.join(dir, '.agents/session-progress.json'))).activatedAt, activated);
  const source = batchFixture(dir, [
    {id:'old', existing:true, name:'Old', createdAt:activated + 5},
    {id:'before', name:'Before', createdAt:activated - 3600},
    {id:'unknown', name:'Unknown'},
    {id:'new', name:'New', createdAt:activated + 1},
    {id:'agent', source:{subAgent:{}}, name:'Child', createdAt:activated + 1},
  ]);
  const original = read(source);
  const auto = id => openThread(dir, id, 'start', '--auto', 'Topic');
  for (const id of ['old', 'before', 'unknown', 'agent', '']) {
    assert.equal(auto(id).session, null);
  }
  assert.equal(openThread(dir, 'old', ...capture).session, null);
  run(dir, [entry, ...capture, '--rev', 'stale', '--summary', 'ignored'], {thread:'old', error:/未绑定/});
  run(dir, [entry, ...capture, '--rev', 'stale', '--unchanged'], {thread:'old', error:/未绑定/});
  assert.ok(!fs.existsSync(path.join(dir, '.scratch/progress')));
  assert.equal(read(source), original);
  const fresh = auto('new');
  assert.equal(fresh.session, 1);
  const first = openThread(dir, 'new', ...capture, '--rev', fresh.rev, '--summary', 'checkpoint');
  assert.equal(auto('new').rev, first.rev);
  run(dir, [entry, 'save', 1, first.rev, 'overwrite'], { thread:'old', error:/未绑定/ });
  const explicit = openThread(dir, 'old', ...capture, '--title', 'Old', '--summary', 'explicit');
  assert.equal(explicit.session, 2);
  assert.equal(auto('old').session, 2);
  assert.equal(json(progress(dir, 'list')).length, 2);
});

test('after compaction only the bound session receives a read reminder, without any checkpoint writes', t => {
  const dir = fixture(t);
  install(dir);
  const reminder = (id, changes = {}) => json(run(dir, [entry, 'compact-hook'], {
    thread: id, input: JSON.stringify({hook_event_name:'SessionStart',source:'compact',session_id:id,cwd:dir,...changes}),
  }));
  assert.deepEqual(reminder('old'), {});
  assert.ok(!fs.existsSync(path.join(dir,'.scratch/progress')));
  const text = '开头约束\n' + '中'.repeat(10000) + '\n末尾决定。private content stays in the file';
  const first = json(run(dir, [entry,...capture,'--title','Test','--patch'], {
    thread:'bound',input:JSON.stringify({summary:'本轮仍在处理',add:{evidence:text}}),
  }));
  const sub = openThread(dir,'new','resume',1);
  const result = reminder('new');
  assert.equal(result.hookSpecificOutput.hookEventName,'SessionStart');
  assert.match(result.hookSpecificOutput.additionalContext,/capture current session/);
  assert.match(result.hookSpecificOutput.additionalContext,/1-1/);
  assert.doesNotMatch(JSON.stringify(result),/private content/);
  for(const input of [{source:'startup'},{source:'resume'},{session_id:'bound'},{cwd:tmpdir()}]){
    assert.deepEqual(reminder('new',input),{});
  }
  const restored = run(dir,[entry,...capture],{thread:'new'});
  assert.ok(restored.includes('private content'));
  assert.ok(restored.includes('中'.repeat(10000)));
  assert.ok(restored.includes('开头约束') && restored.includes('末尾决定'));
  assert.ok(fs.statSync(first.file).size > 30000);
  assert.equal(json(restored).rev,sub.rev);
  assert.equal(json(restored).file,first.file);
  assert.equal(json(progress(dir,'list')).length,1);
});

test('the registered compact command runs from a nested cwd mid-turn and leaves a 10,000-character body intact', t => {
  const guardedPath = useLauncher && process.platform === 'win32';
  const rootDir = mkdir(fixture(t), guardedPath ? "work space's project" : "work space's $project");
  if (guardedPath) {
    const unsupported = mkdir(fixture(t), "work space's $project");
    run(unsupported,[installer,unsupported],{error:/特殊字符/});
    assert.deepEqual(fs.readdirSync(unsupported),[]);
  }
  const child = mkdir(rootDir, 'child');
  const cwd = mkdir(child, 'subdirectory');
  install(rootDir, '--child', 'child');
  const program = path.join(rootDir, entry);
  const id = 'mid-turn';
  const body = '保留范围' + '甲'.repeat(10000) + '保留证据';
  const saved = json(run(cwd, [program, ...capture, '--title', 'Task', '--stdin'], {thread:id, input:body}));
  const group = jsonFile(path.join(child, '.codex/hooks.json')).hooks.SessionStart[0];
  assert.match(group.matcher, /compact/);
  const command = group.hooks[0].command;
  const windows = process.platform === 'win32';
  const args = windows
    ? ['-NoProfile', '-NonInteractive', '-Command',
      '[Console]::InputEncoding = $OutputEncoding = [System.Text.UTF8Encoding]::new($false); $input | ' + command]
    : ['-c', command];
  const result = spawnSync(windows ? 'powershell.exe' : '/bin/sh', args, {
    cwd, windowsHide:true, timeout:15000, encoding:'utf8',
    env:{...process.env, CODEX_THREAD_ID:''},
    input: JSON.stringify({hook_event_name:'SessionStart',source:'compact',session_id:id,cwd}),
  });
  assert.equal(result.status, 0, result.stderr);
  const hint = json(result.stdout).hookSpecificOutput.additionalContext;
  assert.match(hint, /capture current session/);
  assert.match(hint, /capture current session --history/);
  assert.match(hint, /--through/);
  assert.ok(!hint.includes('保留范围'));
  // The launcher can find a system Node that was absent during installation.
  const match = hint.match(/run node (\S+) capture current session/);
  if (match) {
    assert.equal(path.resolve(cwd, match[1]),program);
  } else {
    assert.ok(useLauncher && hint.includes(launcherCommand(path.dirname(program))+' progress capture current session'));
  }
  const current = run(cwd, [program, ...capture], {thread:id});
  assert.equal(json(current).rev, saved.rev);
  assert.ok(current.includes(body));
});

test('Codex warns before compaction and requests at most one save retry on a verified missed turn', t => {
  const dir = fixture(t);
  install(dir);
  const id = 'chat';
  const now = Math.floor(Date.now()/1000);
  const turn = {id:'turn',startedAt:now,status:'interrupted'};
  const adapter = batchFixture(dir,[{id,turn}]);
  const event = {hook_event_name:'Stop',session_id:id,cwd:dir,turn_id:'turn',stop_hook_active:false};
  const check = (extra = {}) => json(run(dir,[entry,'save-hook'],{
    thread:id, input:JSON.stringify({...event,...extra}),
  }));
  assert.deepEqual(check(),{});
  assert.ok(!fs.existsSync(path.join(dir,'.scratch/progress')));
  const created = openThread(dir,id,'start','Title');
  const original = read(created.file);
  const pre = {hook_event_name:'PreCompact',trigger:'auto'};
  const warning = check(pre);
  assert.match(warning.systemMessage,/本轮尚未保存/);
  assert.deepEqual(check({...pre,trigger:'manual'}),warning);
  assert.deepEqual(Object.keys(warning),['systemMessage']);
  const retry = check();
  assert.equal(retry.decision,'block');
  assert.match(retry.reason,/read-only/);
  assert.match(retry.reason,/--history/);
  assert.match(retry.reason,/capture current session/);
  assert.equal(read(created.file),original);
  for (const skip of [{stop_hook_active:true},{permission_mode:'plan'},{turn_id:'other'},
    {agent_id:'sub'},{session_id:'other'},{cwd:tmpdir()},{...pre,trigger:'unknown'},{hook_event_name:'PostCompact'}]) {
    assert.deepEqual(check(skip),{});
  }
  const saved = openThread(dir,id,...capture,'--rev',created.rev,'--summary','private draft');
  assert.deepEqual(check(),{});
  assert.deepEqual(check(pre),{});
  fs.writeFileSync(adapter,JSON.stringify([{id,turn:{...turn,startedAt:now+20}}]));
  assert.deepEqual(check(),retry);
  fs.writeFileSync(adapter,JSON.stringify([{id,turn}]));
  const sub = openThread(dir,'other','resume',1);
  openThread(dir,'other',...capture,'--rev',sub.rev,'--summary','someone else');
  assert.deepEqual(check(),retry);
  assert.equal(saved.file,sub.file);
  fs.writeFileSync(adapter,'[]');
  assert.deepEqual(check(),{});
  assert.ok(!fs.existsSync(path.join(dir,'reads.txt')));
});

test('native Codex turn timestamps catch missed saves within one second without opening an app server', t => {
  const dir = fixture(t);
  install(dir);
  const id = 'native';
  const saved = openThread(dir,id,...capture,'--title','Native','--summary','Keep private');
  const original = read(saved.file);
  const start = Math.floor(Date.now()/1000)*1000 - 2000;
  const stamp = new Date(start+10).toISOString();
  fs.writeFileSync(saved.file,original.replace(/\d{4}-\d\d-\d\dT\S+Z/,stamp));
  const adapter = path.join(dir,path.dirname(entry),'codex.mjs');
  fs.renameSync(adapter,adapter+'.disabled');
  function check(time) {
    const hex = time.toString(16).padStart(12,'0');
    const turn = hex.slice(0,8)+'-'+hex.slice(8)+'-7000-8000-000000000000';
    const event = {hook_event_name:'Stop',session_id:id,cwd:dir,turn_id:turn,stop_hook_active:false};
    return json(run(dir,[entry,'save-hook'],{thread:id,input:JSON.stringify(event)}));
  }
  assert.deepEqual(check(start),{});
  assert.deepEqual(check(start+10),{});
  assert.equal(check(start+11).decision,'block');
  assert.deepEqual(check(Date.now()+60000),{});
});

function batchApply(dir, items, ...extra) {
  return json(run(dir, [entry, ...bulk, ...extra, '--apply', '--stdin'], {
    thread: 'controller', input: JSON.stringify(items),
  }));
}

test('capture all sessions requires a new unbound caller, including when an older chat has no number', t => {
  const dir = fixture(t);
  install(dir);
  batchFixture(dir, [
    {id:'old', existing:true, name:'Old chat'},
    {id:'bound', name:'Original'},
    {id:'other', name:'Eligible'},
  ]);
  run(dir, [entry, ...bulk], { error: /新会话/ });
  run(dir, [entry, ...bulk], { thread:'old', error: /新会话/ });
  openThread(dir, 'bound', 'start', 'Original');
  run(dir, [entry, ...bulk], { thread:'bound', error: /新会话/ });
  run(dir, [entry, ...bulk, '--read', 'fake'], { thread:'old', error: /预览/ });
  assert.equal(openThread(dir, 'old', ...capture, '--title', 'Old chat', '--summary', 'Only this').session, 2);
  assert.ok(!fs.existsSync(path.join(dir, 'reads.txt')));
});

test('the initiating chat stays outside capture and later turns can only finish its own preview', t => {
  const dir = fixture(t);
  install(dir);
  const rows = [
    {id:'controller', name:'Batch request'},
    {id:'target', name:'Untracked', messages:['sample']},
  ];
  const file = batchFixture(dir, rows);
  const plan = json(progress(dir, ...bulk));
  assert.deepEqual(plan.rows.map(row=>row.title), ['Untracked']);
  assert.equal(plan.sessions, 1);
  rows[0].existing = true;
  rows.push({id:'later', name:'Not approved', messages:['later']});
  fs.writeFileSync(file, JSON.stringify(rows));
  run(dir, [entry, ...bulk], {thread:'controller', error:/新会话/});
  const next = openThread(dir, 'next-controller', ...bulk);
  assert.ok(!next.rows.some(row => row.title==='Batch request'));
  const later = next.rows.find(row=>row.title==='Not approved');
  assert.equal(batchRead(dir, [later])[0].status, 'skipped');
  const [item] = batchRead(dir, plan.rows);
  assert.equal(batchApply(dir, [{ticket:item.ticket,summary:'Done'}])[0].task, 1);
  assert.equal(openThread(dir, 'controller', ...capture).session, null);
  assert.equal(JSON.parse(read(file))[0].name,'Batch request');
  assert.equal(json(progress(dir,'list')).length, 1);
});

test('capture all sessions previews only local primary chats and preserves distinct same-name IDs', t => {
  const hub = fixture(t);
  const child = mkdir(hub, 'child');
  const outside = mkdir(hub, 'outside');
  const dir = mkdir(hub, 'project-a');
  const nested = mkdir(dir, 'nested');
  install(dir, '--child', 'nested');
  const file = batchFixture(dir, [
    { id:'other', name:'private', cwd:outside },
    { id:'sibling', name:'different', cwd:child },
    { id:'child', name:'child project', cwd:nested },
    { id:'agent', name:'skip', source:{ subAgent:{} } },
    { id:'late', name:'Report', createdAt:2, messages:['second'] },
    { id:'early', name:'Report', createdAt:1, messages:['first'] },
    { id:'early', name:'Report', createdAt:1, messages:['first'] },
  ]);
  const plan = json(progress(dir, ...bulk));
  assert.equal(plan.counts.create, 2);
  assert.equal(plan.sessions, 2);
  assert.ok(!fs.existsSync(path.join(dir, 'reads.txt')));
  assert.ok(!fs.existsSync(path.join(dir, '.scratch/progress')));
  const items = batchRead(dir, plan.rows);
  assert.match(items[0].excerpt, /first/);
  assert.match(items[1].excerpt, /second/);
  const results = batchApply(dir, items.map(({ ticket }, i) => ({ ticket, summary: 'result ' + i })));
  assert.deepEqual(results.map(r => r.task), [1,2]);
  assert.deepEqual(json(progress(dir, ...bulk)).counts, { kept:2 });
  assert.equal(openThread(dir, 'early', 'capture', 'current', 'session').task, 1);
  assert.equal(openThread(dir, 'late', 'capture', 'current', 'session').task, 2);
  assert.equal(openThread(dir, 'controller', 'capture', 'current', 'session').session, null);
  assert.equal(JSON.parse(read(file))[0].name, 'private');
  assert.deepEqual(batchApply(dir, [{ticket:items[0].ticket, summary:'duplicate'}]).map(r=>r.status), ['skipped']);
  assert.equal(json(progress(dir, 'list')).length, 2);
});

test('capture all sessions skips bound roots and continuations even with a placeholder and changed names', t => {
  const dir = fixture(t);
  install(dir);
  const file = batchFixture(dir, [
    { id:'a', name:'Export', messages:['original'] },
    { id:'b', name:'[99] Wrong title', messages:['new evidence'] },
  ]);
  const original = openThread(dir, 'a', 'start', 'Export');
  openThread(dir, 'b', 'resume', 1);
  const before = read(file);
  const plan = json(progress(dir, ...bulk));
  assert.deepEqual(plan.counts, { kept:2 });
  assert.deepEqual(plan.rows, []);
  assert.equal(read(file), before);
  assert.equal(json(progress(dir, 'read', 1)).rev, original.rev);
  assert.ok(!fs.existsSync(path.join(dir, 'reads.txt')));
  run(dir, [entry, ...bulk, '--refresh'], { error: /refresh/ });
  assert.equal(json(progress(dir, 'resume', 1)).session, '1-2');
});

test('capture all sessions uses progress binding even if a different chat displays the same number', t => {
  const dir = fixture(t);
  install(dir);
  const file = batchFixture(dir, [
    { id:'bound', name:'Custom name', messages:['keep private'] },
    { id:'new', name:'[1-3] Custom name', messages:['unbound'] },
  ]);
  const saved = openThread(dir, 'bound', ...capture, '--title', 'Original', '--summary', 'Confirmed');
  const preview = json(progress(dir, ...bulk));
  assert.deepEqual(preview.counts, { kept:1, create:1 });
  assert.equal(preview.rows.length, 1);
  const [item] = batchRead(dir, preview.rows);
  const [result] = batchApply(dir, [{ticket:item.ticket, summary:'New summary'}]);
  assert.equal(result.task, 2);
  assert.deepEqual(JSON.parse(read(file)).map(row => row.name), ['Custom name', '[2] Custom name']);
  assert.equal(json(progress(dir, 'read', 1)).rev, saved.rev);
  assert.equal(json(progress(dir, 'read', 2)).title, '[2] Custom name');
  assert.doesNotMatch(read(path.join(dir, 'reads.txt')), /bound/);
});

test('sensitive titles are checked before creating a folder or allocating an ID', t => {
  const dir = fixture(t);
  install(dir);
  const candidate = 'Debug password=example-only';
  const titles = localThreads(dir, { chat: candidate });
  run(dir, [entry, 'start', candidate], {thread:'other', error:/凭据/});
  const args = [entry, ...capture, '--summary', 'Checked', '--sync-title'];
  run(dir, args, {thread:'chat', error:/凭据/});
  assert.equal(openThread(dir,'chat',...capture).session,null);
  const safe = json(run(dir,[...args,'--title','Debug'],{thread:'chat'}));
  assert.equal(safe.title,'[1] Debug');
  assert.equal(titles().chat,'[1] Debug');
  assert.doesNotMatch(safe.file + read(safe.file),/example-only/);
  const index = path.join(dir,'.scratch/progress/.sessions');
  assert.doesNotMatch(read(path.join(index,'1.json')),/example-only/);
  assert.deepEqual(fs.readdirSync(path.dirname(path.dirname(safe.file))),['1-Debug']);
});

test('history masks complete authorization and cookie headers in text and tool details', t => {
  const headers = 'Authorization: Basic demo-value\r\nProxy-Authorization: Digest demo-value\n' +
    'Cookie: session=demo-value; other=demo-value\nSet-Cookie: session=demo-value\nkeep this line';
  const {readPage} = historyFixture(t, [
    {id:'a',type:'agentMessage',text:headers},
    {id:'b',type:'commandExecution',command:'inspect',aggregatedOutput:headers},
    {id:'c',type:'mcpToolCall',tool:'demo',arguments:{'set-cookie':'demo-value','Proxy-Authorization':'demo-value'}},
  ]);
  const page = readPage();
  const refs = page.excerpt.trim().split('\n').map(line => JSON.parse(line)[1]);
  const output = readPage('--detail',refs[1],'--part','output').excerpt;
  const input = readPage('--detail',refs[2],'--part','input').excerpt;
  assert.doesNotMatch(page.excerpt + output + input,/demo-value/);
  assert.match(output,/keep this line/);
  assert.equal(output.match(/\[redacted\]/g).length,4);
});

test('Antigravity detects a late public message before a confirmed position', agTest, t => {
  const {cmd,file,runAs} = agFixture(t);
  const first = read(file(1)).trim().split('\n').map(line => JSON.parse(line));
  const rows = [...first, {...first[0],step_index:2,content:'late instruction'},
    {...first[1],step_index:3,content:'done'}];
  const writeLog = items => fs.writeFileSync(file(1),items.map(item=>JSON.stringify(item)).join('\n')+'\n');
  writeLog(rows.filter(item => item.step_index!==2));
  const page = cmd(1,...capture,'--history');
  const saved = cmd(1,...capture,'--title','Topic','--summary','old','--through',page.through);
  assert.equal(cmd(1,...capture,'--history').rows,0);
  writeLog(rows);
  runAs(1,[...capture,'--history'],{error:/--from-start/});
  assert.equal(cmd(1,...capture).rev,saved.rev);
  const full=cmd(1,...capture,'--history','--from-start');
  assert.equal(full.rows,4);
  assert.match(full.excerpt,/late instruction/);
  cmd(1,...capture,'--from-start','--rev',saved.rev,'--summary','reviewed','--through',full.through);
  assert.equal(cmd(1,...capture,'--history').rows,0);
});

test('an initial capture keeps an archived Antigravity chat archived', agTest, t => {
  const {cmd,add} = agFixture(t);
  add(2,{archived:1});
  const saved = cmd(2,...capture,'--title','Archive','--summary','Keep');
  assert.equal(saved.archived,true);
  assert.deepEqual(cmd(2,'list'),[]);
  assert.equal(cmd(2,'list','--archive')[0].task,saved.task);
});

test('a Codex bulk initiator cannot acquire a task by manual write or resume', t => {
  const dir=fixture(t);
  install(dir);
  batchFixture(dir,[{id:'controller',name:'Batch'}]);
  const first=openThread(dir,'original','start','Topic');
  progress(dir,...bulk);
  for (const args of [['start','Manual'],['resume','1'],['resume','--recycle','key'],
    [...capture,'--title','Manual','--summary','Skip']]) {
    run(dir,[entry,...args],{thread:'controller',error:/发起会话/});
  }
  assert.equal(openThread(dir,'controller',...capture).session,null);
  assert.equal(openThread(dir,'controller','read','1').rev,first.rev);
  assert.equal(openThread(dir,'controller','start','--auto','Skip').reason,'batch');
  assert.equal(openThread(dir,'other','resume','1').session,'1-1');
});

test('capture all sessions ignores an existing progress record when only its reverse pointer is missing', t => {
  const dir = fixture(t);
  install(dir);
  batchFixture(dir, [{ id:'original', name:'Unnumbered display', messages:['do not read'] }]);
  const saved = openThread(dir, 'original', ...capture, '--title', 'Original', '--summary', 'Keep');
  const index = path.join(dir, '.scratch/progress/.sessions');
  const pointer = fs.readdirSync(index).find(name => name.startsWith('thread-'));
  fs.renameSync(path.join(index, pointer), path.join(index, 'saved-pointer'));
  run(dir,[entry,...capture,'--title','Duplicate','--summary','No'],{thread:'original',error:/绑定索引/});
  run(dir,[entry,'resume','1'],{thread:'original',error:/绑定索引/});
  assert.equal(openThread(dir,'intact','resume','1').session,'1-1');
  const result = json(progress(dir, ...bulk));
  assert.deepEqual(result.rows, []);
  assert.equal(result.counts.kept, 1);
  assert.ok(!fs.existsSync(path.join(dir, 'reads.txt')));
  assert.equal(json(progress(dir, 'read', 1)).rev, saved.rev);
});

test('capture all sessions cannot reuse a ticket after another turn has created a binding', t => {
  const dir = fixture(t);
  install(dir);
  const file = batchFixture(dir, [{id:'busy', name:'Report', messages:['original']}]);
  const preview = json(progress(dir, ...bulk));
  const [item] = batchRead(dir, preview.rows);
  const saved = openThread(dir, 'busy', ...capture, '--title', 'Same session', '--summary', 'Newer decision');
  const [result] = batchApply(dir, [{ticket:item.ticket, summary:'Invalid overwrite'}]);
  assert.equal(result.status, 'skipped');
  assert.equal(read(path.join(dir, 'reads.txt')), 'busy\n');
  assert.equal(json(progress(dir, 'read', 1)).rev, saved.rev);
  assert.equal(JSON.parse(read(file))[0].name, 'Report');
  assert.equal(json(progress(dir, 'list')).length, 1);
});

test('capture all sessions leaves a saved archive alone even if its title could not be updated', t => {
  const dir = fixture(t);
  install(dir);
  const file = batchFixture(dir, [{id:'closed', name:'Archive', archived:true, messages:['done']}]);
  const plan = json(progress(dir, ...bulk));
  assert.equal(plan.archived, 1);
  const [item] = batchRead(dir, plan.rows);
  const result = batchApply(dir, [{ticket:item.ticket, summary:'archived work'}]);
  assert.equal(result[0].status, 'title-pending');
  const prior = json(progress(dir, 'read', 1));
  assert.ok(prior.archived);
  assert.ok(JSON.parse(read(file))[0].archived);
  assert.deepEqual(json(progress(dir, ...bulk)).rows, []);
  assert.equal(batchApply(dir, [{ ticket:item.ticket }], '--sync-archived')[0].status, 'skipped');
  const row = JSON.parse(read(file))[0];
  assert.ok(row.archived);
  assert.equal(row.name, 'Archive');
  assert.equal(json(progress(dir, 'read', 1)).rev, prior.rev);
  assert.deepEqual(json(progress(dir, 'list')), []);
});

test('capture all sessions stops the batch if restoring the archive cannot be confirmed', t => {
  const dir = fixture(t);
  install(dir);
  batchFixture(dir, [
    { id:'a', name:'Closed', archived:true, messages:['done'], restoreFailure:true },
    { id:'b', name:'Next', messages:['pending'] },
  ]);
  const items = batchRead(dir, json(progress(dir, ...bulk)).rows);
  const result = batchApply(dir, items.map(({ticket}) => ({ticket, summary:'safe'})), '--sync-archived');
  assert.equal(result.length, 1);
  assert.equal(result[0].status, 'archive-pending');
  assert.equal(json(progress(dir, 'read', 1)).archived, true);
  assert.equal(openThread(dir, 'b', 'capture', 'current', 'session').session, null);
});

test('capture all sessions skips stale or empty history and still saves the next task', t => {
  const dir = fixture(t);
  install(dir);
  const rows = [
    { id:'a', name:'Edited', messages:['initial'] },
    { id:'b', name:null, messages:['password=old-secret', 'x'.repeat(10000) + 'keep the middle decision' + 'y'.repeat(10000), 'final update'] },
    { id:'c', name:'Empty', messages:[] },
    { id:'d', name:'[15] Unverified' },
    { id:'e', name:'Busy', status:'active' },
  ];
  const file = batchFixture(dir, rows);
  const plan = json(progress(dir, ...bulk));
  assert.deepEqual(plan.counts, {create:4,busy:1});
  assert.equal(plan.rows.length, 4);
  const items = batchRead(dir, plan.rows);
  assert.ok(items[1].next);
  assert.equal(items[1].ticket, undefined);
  assert.ok(items[1].excerpt.length <= 8000);
  assert.doesNotMatch(items[1].excerpt, /old-secret/);
  const mid = json(progress(dir, ...bulk, '--read', items[1].next))[0];
  assert.match(mid.excerpt, /keep the middle decision/);
  assert.ok(mid.next);
  assert.equal(mid.ticket, undefined);
  const last = json(progress(dir, ...bulk, '--read', mid.next))[0];
  assert.match(last.excerpt, /final update/);
  assert.equal(last.next, null);
  assert.ok(last.ticket);
  assert.equal(batchApply(dir, [{ ticket:mid.next, summary:'premature' }])[0].status, 'skipped');
  assert.deepEqual(items.slice(2).map(r=>r.status), ['skipped','skipped']);
  rows[0].messages.push('changed after read');
  fs.writeFileSync(file, JSON.stringify(rows));
  const result = batchApply(dir, [
    {ticket:items[0].ticket, summary:'stale'},
    {ticket:last.ticket, title:'New task', summary:'final update', add:{decision:'keep the middle decision'}},
  ]);
  assert.equal(result[0].status, 'skipped');
  assert.equal(result[1].task, 1);
  assert.deepEqual(json(progress(dir, 'list')), [{task:1, title:'New task'}]);
  const saved = json(progress(dir, 'read', 1));
  assert.ok(!read(saved.file).includes('old-secret'));
  progress(dir, 'save', 1, saved.rev, 'short');
  assert.match(read(saved.file), /keep the middle decision/);
});

test('bulk pagination keeps Unicode intact and rejects a cursor when history changes', t => {
  const dir = fixture(t);
  install(dir);
  const rows = [{id:'long',name:'Long',messages:['a'.repeat(7990)+'🧭'+'中'.repeat(12000)]}];
  const file = batchFixture(dir, rows);
  const [first] = batchRead(dir, json(progress(dir, ...bulk)).rows);
  assert.ok(first.next);
  const take = cursor => json(progress(dir, ...bulk, '--read', cursor))[0];
  const middle = take(first.next);
  const last = take(middle.next);
  assert.equal(first.excerpt + middle.excerpt + last.excerpt, JSON.stringify(['user', rows[0].messages[0]]) + '\n');
  assert.doesNotMatch(first.excerpt, /[\uD800-\uDBFF]$/);
  rows[0].messages.push('changed');
  fs.writeFileSync(file, JSON.stringify(rows));
  assert.equal(take(first.next).status, 'skipped');
  assert.equal(batchApply(dir, [{ticket:last.ticket,summary:'stale'}])[0].status, 'skipped');
  assert.deepEqual(json(progress(dir, 'list')), []);
});

test('capture all sessions only offers idle unbound chats and needs a new scan after work ends', t => {
  const dir = fixture(t);
  install(dir);
  const rows = [
    {id:'current', name:'Invoking chat'},
    {id:'live', name:'Working', status:'active'},
    {id:'pending', name:'Awaiting approval', status:'notLoaded', turn:{status:'inProgress',completedAt:null}},
    {id:'remote', name:'Other window', status:'notLoaded', turn:{status:'interrupted',completedAt:null}},
    {id:'unknown', name:'Unknown', status:'systemError'},
    {id:'finished', name:'Ready', status:'notLoaded', turn:{status:'completed',completedAt:123}},
    {id:'stopped', name:'Stopped', status:'notLoaded', turn:{status:'interrupted',completedAt:234}},
  ];
  const file = batchFixture(dir, rows);
  const scan = () => openThread(dir, 'current', ...bulk);
  const plan = scan();
  assert.deepEqual(plan.rows.map(r => r.title), ['Ready', 'Stopped']);
  assert.equal(plan.counts.busy, 4);
  assert.ok(!fs.existsSync(path.join(dir, 'reads.txt')));
  rows[1].status = 'idle';
  rows[3].turn.completedAt = 345;
  fs.writeFileSync(file, JSON.stringify(rows));
  assert.equal(scan().counts.create, 4);
  assert.ok(!fs.existsSync(path.join(dir, '.scratch/progress')));
});

test('capture all sessions drops a chat that becomes busy before reading or during apply', t => {
  const dir = fixture(t);
  install(dir);
  const rows = [{id:'chat',name:'Old task',messages:['old user request']}];
  const file = batchFixture(dir, rows);
  const preview = json(progress(dir, ...bulk));
  rows[0].status = 'active';
  fs.writeFileSync(file, JSON.stringify(rows));
  assert.equal(batchRead(dir, preview.rows)[0].status, 'skipped');
  assert.ok(!fs.existsSync(path.join(dir, 'reads.txt')));
  rows[0].status = 'idle';
  fs.writeFileSync(file, JSON.stringify(rows));
  const [item] = batchRead(dir, json(progress(dir, ...bulk)).rows);
  rows[0].busyAfterRead = true;
  fs.writeFileSync(file, JSON.stringify(rows));
  const [result] = batchApply(dir, [{ticket:item.ticket,summary:'should not be written'}]);
  assert.equal(result.status, 'skipped');
  assert.equal(JSON.parse(read(file))[0].name, 'Old task');
  assert.equal(json(progress(dir, 'list')).length, 0);
  assert.equal(json(progress(dir, 'start', 'New task')).task, 1);
});

test('capture all sessions pages metadata and restricts batch size and command syntax', t => {
  const dir = fixture(t);
  install(dir);
  batchFixture(dir, Array.from({length:24}, (_,i)=>({id:String(i),name:'Topic '+i,createdAt:i})));
  const first = json(progress(dir, ...bulk));
  assert.equal(first.nextOffset, 20);
  const last = json(progress(dir, ...bulk, '--offset', first.nextOffset));
  assert.equal(last.rows.length, 4);
  assert.equal(last.nextOffset, null);
  run(dir, [entry,'capture','all'], { error: /capture all sessions/ });
  run(dir, [entry,...bulk,'--apply'], { error: /--stdin/ });
  run(dir, [entry,...bulk,...first.rows.slice(0,6).flatMap(r=>['--read', r.key])], { error: /最多/ });
  assert.ok(!fs.existsSync(path.join(dir,'.scratch/progress')));
});

const review = [...capture,'--history'];

function historyFixture(t, items, bound = true) {
  const dir = fixture(t);
  install(dir);
  const rows = [{id:'chat',name:'Test',items},{id:'other',name:'Other',items:[]}];
  const file = batchFixture(dir,rows);
  const refresh = () => fs.writeFileSync(file, JSON.stringify(rows));
  const current = (...args) => openThread(dir,'chat',...args);
  const readPage = (...args) => current(...review,...args);
  const fail = (args,error) => run(dir,[entry,...args],{thread:'chat',error});
  const initial = bound ? current(...capture,'--title','Test','--summary','Initial') : null;
  return {dir,rows,refresh,current,readPage,fail,initial};
}

test('first capture reviews all public text and records only an acknowledged item position', t => {
  const items = [
    {id:'a',type:'userMessage',content:[{type:'text',text:'first'},{type:'text',text:'second'}]},
    {id:'b',type:'agentMessage',phase:'commentary',text:'Investigating'},
    {id:'c',type:'agentMessage',phase:'partial_answer',text:'Partial'},
    {id:'d',type:'agentMessage',phase:'final_answer',text:'Answer'},
    {id:'e',type:'reasoning',summary:['private'],content:['private']},
    {id:'f',type:'hookPrompt',fragments:['private']},
    {id:'g',type:'contextCompaction'},
    {id:'h',type:'agentMessage',text:'Legacy message'},
  ];
  const {dir,current,readPage,refresh} = historyFixture(t,items,false);
  const first = readPage();
  assert.deepEqual(first.excerpt.trim().split('\n').map(line=>JSON.parse(line)), [
    ['user','first\nsecond'],['commentary','Investigating'],['partial','Partial'],
    ['assistant','Answer'],['assistant','Legacy message'],
  ]);
  assert.equal(first.session,null);
  assert.equal(first.rev,null);
  assert.ok(first.through);
  assert.ok(!fs.existsSync(path.join(dir,'.scratch/progress')));
  items.push({id:'i',type:'userMessage',content:[{type:'text',text:'same turn correction'}]});
  refresh();
  const saved = current(...capture,'--title','Title','--summary','Only summary','--through',first.through);
  const index = path.join(dir,'.scratch/progress/.sessions/1.json');
  assert.equal(jsonFile(index).history.itemId,'h');
  assert.doesNotMatch(read(index)+read(saved.file),/Investigating|Legacy message|private|same turn correction/);
  const more = readPage();
  assert.equal(more.rows,1);
  assert.match(more.excerpt,/same turn correction/);
  const newer = current(...capture,'--rev',saved.rev,'--summary','Confirmed','--through',more.through);
  assert.equal(jsonFile(index).history.itemId,'i');
  assert.equal(readPage().rows,0);
  assert.equal(readPage().through,undefined);
  items.push({turnId:'next',id:'a',type:'agentMessage',phase:'commentary',text:'Next turn'});
  refresh();
  const next = readPage();
  assert.equal(next.rows,1);
  assert.match(next.excerpt,/Next turn/);
  current(...capture,'--rev',newer.rev,'--unchanged','--through',next.through);
  assert.equal(jsonFile(index).history.turnId,'next');
  assert.equal(readPage().rows,0);
});

test('history freezes an appendable window, protects Unicode and refuses gaps or stale saves', t => {
  const items = [{id:'a',type:'agentMessage',text:'x'.repeat(7985)+'🧭'+'中'.repeat(10500)}];
  const {dir,initial,current,readPage,refresh,fail} = historyFixture(t,items);
  const save = [...capture,'--unchanged','--rev',initial.rev,'--through'];
  const first = readPage();
  assert.equal(first.through,undefined);
  assert.ok(first.next);
  fail([...save,first.next],/无效/);
  items.push({id:'b',type:'agentMessage',text:'arrived during review'});
  refresh();
  const middle = readPage('--next',first.next);
  const end = readPage('--next',middle.next);
  assert.ok(end.through);
  assert.equal(first.excerpt+middle.excerpt+end.excerpt,JSON.stringify(['assistant',items[0].text])+'\n');
  assert.doesNotMatch(first.excerpt,/[\uD800-\uDBFF]$/);
  const original = items[0].text;
  items[0].text = 'edited';
  refresh();
  fail([...review,'--next',first.next],/变化/);
  fail([...save,end.through],/变化/);
  assert.equal(current(...capture).rev,initial.rev);
  items[0].text = original;
  refresh();
  fail([...capture,'--summary',' ','--rev',initial.rev,'--through',end.through],/有效/);
  assert.equal(jsonFile(path.join(dir,'.scratch/progress/.sessions/1.json')).history,undefined);
  const saved = current(...save,end.through);
  const page = readPage();
  assert.equal(page.rows,1);
  assert.match(page.excerpt,/arrived during review/);
  const changed = current(...capture,'--unchanged','--rev',saved.rev);
  fail([...capture,'--unchanged','--rev',changed.rev,'--through',page.through],/变化/);
  assert.match(readPage().excerpt,/arrived during review/);
  items.shift();
  refresh();
  fail(review,/位置/);
  const reset = readPage('--from-start');
  assert.equal(reset.rows,1);
  fail([...capture,'--unchanged','--rev',changed.rev,'--through',reset.through],/无效/);
  current(...capture,'--unchanged','--rev',changed.rev,'--from-start','--through',reset.through);
  assert.equal(readPage().rows,0);
});

test('commands, tool results and file diffs require a scoped reference and a specific part', t => {
  const items = [
    {id:'cmd',type:'commandExecution',command:'build --password=abc',aggregatedOutput:'build log',exitCode:1,status:'failed'},
    {id:'mcp',type:'mcpToolCall',tool:'demo',arguments:{query:'pending',token:'hidden'},
      result:{content:[{type:'text',text:'bearer secret123\n'+'z'.repeat(9000)+'end'},{type:'image',data:'pixels'}]},deferred:true},
    {id:'diff',type:'fileChange',changes:[{path:'data.js',kind:{type:'add'},diff:'new code'}]},
    {id:'call',type:'dynamicToolCall',contentItems:[{type:'inputText',text:'tool reply'}]},
    {id:'note',type:'agentMessage',phase:'commentary',text:'password="two words"'},
    {id:'private',type:'reasoning',text:'internal'},
  ];
  const {dir,initial,readPage,fail} = historyFixture(t,items);
  const result = readPage();
  assert.equal(result.rows,5);
  assert.doesNotMatch(result.excerpt,/build|secret123|hidden|new code|tool reply|data\.js|two words|internal/);
  assert.match(result.excerpt,/redacted/);
  const refs = result.excerpt.trim().split('\n').map(line=>JSON.parse(line)[1]);
  const detail = (index,part,...args) => readPage('--detail',refs[index],'--part',part,...args);
  assert.match(detail(0,'input').excerpt,/build --password=\[redacted\]/);
  assert.equal(detail(0,'output').excerpt,'build log');
  assert.doesNotMatch(detail(1,'input').excerpt,/hidden/);
  assert.ok(!fs.existsSync(path.join(dir,'detail.txt')));
  const long = detail(1,'output');
  assert.ok(long.next);
  assert.equal(long.through,undefined);
  assert.equal(read(path.join(dir,'detail.txt')),'mcp\n');
  const more = detail(1,'output','--next',long.next);
  assert.doesNotMatch(long.excerpt,/secret123|pixels/);
  assert.ok(more.excerpt.endsWith('end'));
  assert.match(detail(2,'input').excerpt,/data\.js/);
  assert.doesNotMatch(detail(2,'input').excerpt,/new code/);
  assert.match(detail(2,'diff').excerpt,/new code/);
  assert.equal(detail(3,'output').excerpt,'tool reply');
  fail([...review,'--detail','wrong','--part','diff'],/找不到/);
  fail([...review,'--detail',refs[0],'--part','diff'],/没有/);
  fail([...review,'--detail',refs[0]],/part/);
  assert.equal(readPage().rev,initial.rev);
  assert.equal(readPage().through,result.through);
});

test('history is native-thread scoped, skips in-flight items and separates continuations', t => {
  const items = [{type:'agentMessage',id:'first',text:'First'},
    {type:'commandExecution',id:'cmd',status:'inProgress',command:'check'}];
  const {dir,rows,refresh,readPage,initial,current,fail} = historyFixture(t,items);
  const first = readPage();
  assert.equal(first.pending,true);
  assert.equal(first.rows,1);
  current(...capture,'--unchanged','--rev',initial.rev,'--through',first.through);
  assert.equal(readPage().pending,true);
  items[1].status='completed';
  rows[1].items=[{type:'agentMessage',id:'first',text:'New thread'}];
  refresh();
  const next=readPage();
  assert.equal(next.rows,1);
  assert.match(next.excerpt,/commandExecution/);
  const other = openThread(dir,'other','resume',1);
  run(dir,[entry,...capture,'--rev',other.rev,'--unchanged','--through',next.through],{thread:'other',error:/变化/});
  assert.match(openThread(dir,'other',...review).excerpt,/New thread/);
  assert.equal(readPage().rows,1);
  run(dir,[entry,...review],{error:/ID/});
  fail([...review,'--summary','override'],/只读/);
  for (const invalid of [{parentThreadId:'parent'},{cwd:path.dirname(dir)},{ephemeral:true}]) {
    rows[0]={id:'chat',name:'Test',items,...invalid};
    refresh();
    fail(review,/当前主会话/);
  }
});

test('batch capture includes process notes, supports scoped details and seeds the history position', t => {
  const dir = fixture(t);
  install(dir);
  const items = [{type:'agentMessage',id:'a',phase:'commentary',text:'progress'},
    {type:'commandExecution',id:'b',command:'run test',aggregatedOutput:'test result'}];
  batchFixture(dir,[{id:'chat',name:'Title',items}]);
  const {rows} = json(progress(dir,...bulk));
  const [page] = batchRead(dir,rows);
  assert.match(page.excerpt,/progress/);
  assert.doesNotMatch(page.excerpt,/run test|test result/);
  const ref = JSON.parse(page.excerpt.trim().split('\n')[1])[1];
  const [detail] = json(progress(dir,...bulk,'--read',rows[0].key,'--detail',ref,'--part','output'));
  assert.equal(detail.excerpt,'test result');
  assert.equal(detail.ticket,undefined);
  assert.equal(batchApply(dir,[{ticket:page.ticket,summary:'Saved'}])[0].status,'saved');
  assert.equal(openThread(dir,'chat',...review).rows,0);
});

test('Codex pages the unread turn suffix, asks for deferred output and stops at the saved turn', async () => {
  const { historyReader } = await import('../skills/session-progress/scripts/codex.mjs');
  const calls = [];
  const reader = historyReader(async (method, args) => {
    calls.push({method,...args});
    if (method === 'thread/turns/list') {
      assert.equal(args.itemsView,'notLoaded');
      assert.equal(args.sortDirection,'desc');
      assert.equal(args.cursor,null);
      return { data:[{id:'recent'},{id:'saved'},{id:'earlier'}],nextCursor:'should not fetch' };
    }
    if (method === 'thread/items/read') {
      assert.deepEqual(args.itemIds,['anchor']);
      return {data:[{turnId:'saved',item:{id:'anchor'}}]};
    }
    assert.equal(method,'thread/items/list');
    assert.deepEqual(args.deferOutput,{commandExecution:true,mcpToolCall:true});
    assert.equal(args.deferImages,true);
    const {turnId,cursor} = args;
    if (turnId==='saved') {
      assert.deepEqual(cursor,{type:'item',itemId:'anchor'});
      return {data:[{turnId,item:{id:'same-turn'}}]};
    }
    assert.equal(turnId,'recent');
    return {data:[{turnId,item:{id:cursor?'last':'first'}}],nextCursor:cursor?null:'cursor'};
  });
  const ids = [];
  for await (const row of reader.items('current',{turnId:'saved',itemId:'anchor'})) {
    ids.push(row.item.id);
  }
  assert.deepEqual(ids,['anchor','same-turn','first','last']);
  assert.equal(calls.length,5);
});

test('older stores fall back to full turns, but partial or repeated pages cannot advance a review', async () => {
  const { historyReader } = await import('../skills/session-progress/scripts/codex.mjs');
  async function load(mock,after) {
    const ids = [];
    for await (const row of historyReader(mock).items('current',after)) {
      ids.push(row.item.id);
    }
    return ids;
  }
  const anchor = {turnId:'t1',itemId:'b'};
  const legacy = async(method,args) => {
    if (method !== 'thread/turns/list') {
      throw new Error('unsupported method');
    }
    if (args.itemsView === 'notLoaded') {
      return {data:[{id:'t2'},{id:'t1'}]};
    }
    assert.equal(args.itemsView,'full');
    return {data:[{id:'t2',items:[{id:'d'}]},{id:'t1',items:[{id:'a'},{id:'b'},{id:'c'}]}]};
  };
  assert.deepEqual(await load(legacy,anchor),['b','c','d']);
  await assert.rejects(load(legacy,{turnId:'missing',itemId:'a'}),/轮次/);
  await assert.rejects(load(legacy,{turnId:'t1',itemId:'missing'}),/位置/);
  const repeat = async method => method === 'thread/turns/list' ? {data:[{id:'turn'}]}
    : {data:[{turnId:'turn',item:{id:'x'}}],nextCursor:'repeat'};
  await assert.rejects(load(repeat),/分页不完整/);
  await assert.rejects(load(async (method,args)=>{
    if (args.cursor) {
      throw new Error('unsupported after a partial read');
    }
    return repeat(method);
  }), /partial read/);
});

test('a changed anchor and a failed position write never silently skip unread messages', t => {
  const items = [{id:'a',type:'agentMessage',text:'Original'}];
  const {dir,initial,current,readPage,fail,refresh} = historyFixture(t,items);
  const first = readPage();
  const stored = current(...capture,'--rev',initial.rev,'--summary','First','--through',first.through);
  items[0].text = 'edited';
  refresh();
  fail(review,/变化/);
  items[0].text = 'Original';
  items.push({id:'b',type:'agentMessage',text:'Second'});
  refresh();
  const more = readPage();
  const dest = path.join(dir,'.scratch/progress/.sessions/1.json.bak');
  fs.renameSync(dest,path.join(dir,'old-index'));
  fs.mkdirSync(dest);
  fail([...capture,'--rev',stored.rev,'--summary','Second','--through',more.through],/历史位置未更新/);
  assert.match(read(stored.file),/Second/);
  assert.equal(readPage().rows,1);
  assert.match(readPage().excerpt,/Second/);
  items.push({...items[1]});
  refresh();
  fail(review,/重复/);
});

import { spawnSync } from 'node:child_process';
import { chmodSync, existsSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { beforeEach, describe, expect, it } from 'vitest';

// Runs the real infra/bin/cocon-deploy with stand-ins for docker, flock and systemd-creds on PATH.
// The docker stand-in logs every call and pretends the app serves whichever commit was started last.
const infra = resolve(import.meta.dirname, '..');
const OLD = 'a'.repeat(40);
const NEW = 'b'.repeat(40);
// The server's scripts are this repo's (COCON_HOME below).
const serverInfra = Number(/^version=(\d+)$/m.exec(readFileSync(join(infra, 'VERSION'), 'utf8'))?.[1]);

const stubs = {
  docker: `#!/usr/bin/env bash
echo "docker $*" >> "$STUB_DIR/calls"
case "$1" in
  pull) [ -n "\${STUB_FAIL_PULL:-}" ] && [[ "$*" == *"$STUB_FAIL_PULL"* ]] && exit 1; exit 0 ;;
  ps) echo db-container ;;
  run) [ -n "\${STUB_FAIL_MIGRATE:-}" ] && exit 1; exit 0 ;;
  create) echo fn-container ;;
  cp)
    case "$2" in
      # Images from before infra/VERSION have no infra-version.
      *infra-version) [ -n "\${STUB_IMAGE_INFRA:-}" ] || exit 1; printf 'version=%s\\n' "$STUB_IMAGE_INFRA" > "$3" ;;
      *) mkdir -p "$3/shared-recipe" "$3/main" && echo new > "$3/shared-recipe/index.ts" && echo theirs > "$3/main/index.ts" ;;
    esac ;;
  compose)
    [ -z "\${STUB_KEEP_NOTIFIER_ENV:-}" ] || cp "$COCON_RUN/$COCON_ENV/notifier.env" "$STUB_KEEP_NOTIFIER_ENV"
    echo "$COCON_SHA" > "$STUB_DIR/running" ;;
  exec)
    running=$(cat "$STUB_DIR/running" 2>/dev/null)
    [ "$running" = "\${STUB_BROKEN_SHA:-}" ] && exit 1
    echo "{\\"commit\\":\\"$running\\"}" ;;
esac
exit 0
`,
  flock: '#!/usr/bin/env bash\nexit 0\n',
  'systemd-creds': '#!/usr/bin/env bash\n# systemd-creds <encrypt|decrypt> --name=… <in> <out>\ncp "$3" "$4"\n',
};

let dir: string;

function deploy(args: string[], env: Record<string, string> = {}) {
  const result = spawnSync('bash', [join(infra, 'bin/cocon-deploy'), ...args], {
    encoding: 'utf8',
    env: {
      PATH: `${join(dir, 'stubs')}:${join(infra, 'bin')}:${process.env.PATH}`,
      HOME: dir,
      COCON_HOME: infra,
      COCON_SRV: join(dir, 'srv'),
      COCON_CREDS: join(dir, 'creds'),
      COCON_RUN: join(dir, 'run'),
      COCON_STATE: join(dir, 'state'),
      COCON_HEALTH_TIMEOUT: '1',
      STUB_DIR: dir,
      ...env,
    },
  });
  return { status: result.status, stderr: result.stderr };
}

const calls = () => (existsSync(join(dir, 'calls')) ? readFileSync(join(dir, 'calls'), 'utf8') : '');
const current = () => readFileSync(join(dir, 'srv/staging/current'), 'utf8').trim();

beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), 'cocon-deploy-'));
  mkdirSync(join(dir, 'stubs'));
  for (const [name, body] of Object.entries(stubs)) {
    writeFileSync(join(dir, 'stubs', name), body);
    chmodSync(join(dir, 'stubs', name), 0o755);
  }
  mkdirSync(join(dir, 'creds'));
  writeFileSync(join(dir, 'creds/staging-supabase.env.cred'), 'POSTGRES_PASSWORD=fake-db-password-7\nSERVICE_ROLE_KEY=service-key\nSMTP_SENDER_NAME=Our Cocon\n');
  writeFileSync(join(dir, 'creds/staging-app.env.cred'), 'SUPABASE_URL=https://api-staging.example.com\n');
  // OLD is live.
  mkdirSync(join(dir, 'srv/staging'), { recursive: true });
  writeFileSync(join(dir, 'srv/staging/current'), `${OLD}\n`);
  writeFileSync(join(dir, 'running'), OLD);
  // Supabase's own router and an older copy of our function.
  mkdirSync(join(dir, 'srv/staging/supabase/volumes/functions/main'), { recursive: true });
  writeFileSync(join(dir, 'srv/staging/supabase/volumes/functions/main/index.ts'), 'upstream');
  mkdirSync(join(dir, 'srv/staging/supabase/volumes/functions/shared-recipe'), { recursive: true });
  writeFileSync(join(dir, 'srv/staging/supabase/volumes/functions/shared-recipe/old.ts'), 'old');
});

describe('cocon-deploy', () => {
  it('pulls, migrates, switches and records the new commit', () => {
    const { status, stderr } = deploy(['staging', NEW]);
    expect(stderr).toContain('is live on staging');
    expect(status).toBe(0);
    expect(current()).toBe(NEW);
    expect(readFileSync(join(dir, 'srv/staging/previous'), 'utf8').trim()).toBe(OLD);
    const log = calls();
    expect(log).toContain(`pull -q ghcr.io/gabdeum/our-cocon-migrate:${NEW}`);
    // Spec 090: the website comes and is checked with the rest.
    expect(log).toContain(`pull -q ghcr.io/gabdeum/our-cocon-site:${NEW}`);
    expect(log).toContain('exec staging-site wget -qO- http://127.0.0.1:8080/version.json');
    expect(log).toMatch(/run --rm --network cocon-staging_default --env-file \S+migrate\.env/);
    expect(log.indexOf('docker run')).toBeLessThan(log.indexOf('docker compose'));
  });

  it('keeps the database password off the command line and locks secrets again', () => {
    deploy(['staging', NEW]);
    // A distinctive value: a short one ("pw") also matched random temp folder names (tmp.q6pwFYnJuN).
    expect(calls()).not.toContain('fake-db-password-7');
    expect(existsSync(join(dir, 'run/staging/supabase.env'))).toBe(false);
    expect(existsSync(join(dir, 'run/staging/migrate.env'))).toBe(false);
  });

  it('starts the notifier with the service role key in its own settings file, never on a command line (spec 046)', () => {
    let settings = '';
    const { status } = deploy(['staging', NEW], { STUB_KEEP_NOTIFIER_ENV: join(dir, 'notifier.env.copy') });
    if (existsSync(join(dir, 'notifier.env.copy'))) settings = readFileSync(join(dir, 'notifier.env.copy'), 'utf8');
    expect(status).toBe(0);
    expect(calls()).toContain(`pull -q ghcr.io/gabdeum/our-cocon-notifier:${NEW}`);
    expect(calls()).not.toContain('service-key');
    expect(settings).toBe('SUPABASE_URL=http://staging-api:8000\nSERVICE_ROLE_KEY=service-key\nEXPO_ACCESS_TOKEN=\nRESEND_API_KEY=\nPUBLIC_API_URL=https://api-staging.example.com\n');
    expect(calls()).toMatch(/exec staging-notifier node -e .*8789\/health/);
    expect(existsSync(join(dir, 'run/staging/notifier.env'))).toBe(false);
  });

  it('gives the notifier the Expo access token once it is sealed, and only the notifier (spec 046)', () => {
    writeFileSync(join(dir, 'creds/staging-expo-access-token.cred'), 'expo-token');
    const { status } = deploy(['staging', NEW], { STUB_KEEP_NOTIFIER_ENV: join(dir, 'notifier.env.copy') });
    expect(status).toBe(0);
    expect(readFileSync(join(dir, 'notifier.env.copy'), 'utf8')).toContain('EXPO_ACCESS_TOKEN=expo-token\n');
    expect(calls()).not.toContain('expo-token');
    expect(existsSync(join(dir, 'run/staging/expo-access-token'))).toBe(false);
  });

  it('gives the notifier the Resend key for check-in emails, never on a command line (spec 083)', () => {
    writeFileSync(join(dir, 'creds/resend-api-key.cred'), 're_key');
    const { status } = deploy(['staging', NEW], { STUB_KEEP_NOTIFIER_ENV: join(dir, 'notifier.env.copy') });
    expect(status).toBe(0);
    expect(readFileSync(join(dir, 'notifier.env.copy'), 'utf8')).toContain('RESEND_API_KEY=re_key\nPUBLIC_API_URL=https://api-staging.example.com\n');
    expect(calls()).not.toContain('re_key');
    expect(existsSync(join(dir, 'run/staging/resend-api-key'))).toBe(false);
  });

  it('stops before migrating when an image cannot be pulled', () => {
    const { status, stderr } = deploy(['staging', NEW], { STUB_FAIL_PULL: 'our-cocon-mcp' });
    expect(status).not.toBe(0);
    expect(stderr).toContain('staging is unchanged');
    expect(calls()).not.toContain('docker run');
    expect(calls()).not.toContain('docker compose');
    expect(current()).toBe(OLD);
  });

  it('stops before switching when a migration fails', () => {
    const { status, stderr } = deploy(['staging', NEW], { STUB_FAIL_MIGRATE: '1' });
    expect(status).not.toBe(0);
    expect(stderr).toContain('migrations failed');
    expect(calls()).not.toContain('docker compose');
    expect(current()).toBe(OLD);
  });

  it('goes back to the previous commit when the new one does not come up', () => {
    const { status, stderr } = deploy(['staging', NEW], { STUB_BROKEN_SHA: NEW });
    expect(status).not.toBe(0);
    expect(stderr).toContain('going back to aaaaaaa');
    expect(readFileSync(join(dir, 'running'), 'utf8').trim()).toBe(OLD);
    expect(current()).toBe(OLD);
  });

  it('stops before migrating when the commit needs newer server scripts than the server has', () => {
    const { status, stderr } = deploy(['staging', NEW], { STUB_IMAGE_INFRA: String(serverInfra + 1) });
    expect(status).not.toBe(0);
    expect(stderr).toContain(`needs server scripts v${serverInfra + 1}, the server has v${serverInfra}`);
    expect(stderr).toContain('bootstrap-from-laptop.sh');
    expect(calls()).not.toContain('docker run');
    expect(calls()).not.toContain('docker compose');
    expect(current()).toBe(OLD);
  });

  it.each([
    ['the same server scripts', () => String(serverInfra)],
    ['older server scripts (prod on an earlier tag)', () => String(serverInfra - 1)],
    ['an image from before infra/VERSION', () => ''],
  ])('deploys a commit that needs %s', (_, version) => {
    const { status } = deploy(['staging', NEW], { STUB_IMAGE_INFRA: version() });
    expect(status).toBe(0);
    expect(current()).toBe(NEW);
  });

  it.each([
    [['dev', NEW]],
    [['staging', 'abc123']],
    [['staging', `${NEW};id`]],
    [['prod']],
    [['staging', NEW, 'extra']],
  ])('refuses bad arguments %j before touching anything', (args) => {
    const { status } = deploy(args);
    expect(status).not.toBe(0);
    expect(calls()).toBe('');
  });

  it('installs the commit\'s Edge Functions next to Supabase\'s router and reloads them (spec 019)', () => {
    const { status } = deploy(['staging', NEW]);
    expect(status).toBe(0);
    const fns = join(dir, 'srv/staging/supabase/volumes/functions');
    expect(readFileSync(join(fns, 'shared-recipe/index.ts'), 'utf8').trim()).toBe('new');
    expect(existsSync(join(fns, 'shared-recipe/old.ts'))).toBe(false);
    expect(readFileSync(join(fns, 'main/index.ts'), 'utf8')).toBe('upstream');
    expect(calls()).toContain('docker restart db-container');
  });
});

// Upload a built APK to the portal's Mobile app page, as if chosen there.
//
//   node scripts/upload-apk.mjs                 → build/sps-prod-v<versionCode>.apk to prod
//   node scripts/upload-apk.mjs path/to/x.apk   → that file
//   APP_ENV=dev node scripts/upload-apk.mjs     → the dev portal
//
// Signs in as a portal user with mobile_app.manage, whose email and password
// are in .env.upload at the repo root (git-ignored, never committed):
//
//   SPS_UPLOAD_EMAIL=you@example.com
//   SPS_UPLOAD_PASSWORD=...
//
// The portal does every check itself (POST /api/portal/mobile-app runs the
// portal's own MobileAppController::upload): a real APK, its build number,
// not already uploaded, and marking it latest when it is the newest.
// The sign-in token is revoked again at the end.

import { existsSync, readFileSync } from 'node:fs';
import { basename, dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const env = process.env.APP_ENV || 'prod';

/** KEY=value lines, # comments ignored. */
function readEnvFile(file) {
  if (!existsSync(file)) return {};
  return Object.fromEntries(
    readFileSync(file, 'utf8')
      .split(/\r?\n/)
      .filter((line) => line.trim() && !line.trim().startsWith('#') && line.includes('='))
      .map((line) => {
        const i = line.indexOf('=');
        return [line.slice(0, i).trim(), line.slice(i + 1).trim().replace(/^["']|["']$/g, '')];
      }),
  );
}

function fail(message) {
  console.error(`✗ ${message}`);
  process.exit(1);
}

const apiUrl = readEnvFile(join(root, 'env', `${env}.env`)).API_URL;
if (!apiUrl) fail(`No API_URL in env/${env}.env.`);

const versionCode = JSON.parse(readFileSync(join(root, 'app.json'), 'utf8')).expo?.android?.versionCode;
const apk = process.argv[2] || join(root, 'build', `sps-${env}-v${versionCode}.apk`);
if (!existsSync(apk)) fail(`${apk} not found. Build it first.`);

const creds = { ...readEnvFile(join(root, '.env.upload')), ...process.env };
const email = creds.SPS_UPLOAD_EMAIL;
const password = creds.SPS_UPLOAD_PASSWORD;
if (!email || !password) fail('Put SPS_UPLOAD_EMAIL and SPS_UPLOAD_PASSWORD in .env.upload (see the top of this script).');

/** The server's own message from a JSON reply, else the HTTP status. */
async function messageOf(res) {
  try {
    const body = await res.json();
    const first = body?.errors && Object.values(body.errors).flat()[0];
    return first || body?.message || `HTTP ${res.status}`;
  } catch {
    return `HTTP ${res.status}`;
  }
}

const headers = { Accept: 'application/json' };

const login = await fetch(`${apiUrl}/login`, {
  method: 'POST',
  headers: { ...headers, 'Content-Type': 'application/json' },
  body: JSON.stringify({ email, password, device_name: 'APK upload script' }),
});
if (!login.ok) fail(`Sign-in refused: ${await messageOf(login)}`);
const loginBody = await login.json();
const token = loginBody?.data?.token || loginBody?.token;
if (!token) fail('Signed in, but no token came back.');
const auth = { ...headers, Authorization: `Bearer ${token}` };

try {
  console.log(`Uploading ${basename(apk)} to ${apiUrl.replace(/\/api$/, '')} …`);
  const form = new FormData();
  form.append('apk', new Blob([readFileSync(apk)], { type: 'application/vnd.android.package-archive' }), basename(apk));

  // Sent as one sized body (a Blob, so fetch sets Content-Length): fetch
  // streams FormData chunked, and the prod server then hands PHP an empty upload.
  const multipart = new Response(form);
  const body = await multipart.blob();
  const res = await fetch(`${apiUrl}/portal/mobile-app`, {
    method: 'POST',
    headers: { ...auth, 'Content-Type': multipart.headers.get('content-type') },
    body,
  });
  if (!res.ok) fail(`Upload refused: ${await messageOf(res)}`);
  console.log(`✓ ${(await res.json())?.message || 'Uploaded.'}`);
} finally {
  // A token per run, never left behind.
  await fetch(`${apiUrl}/logout`, { method: 'POST', headers: auth }).catch(() => undefined);
}

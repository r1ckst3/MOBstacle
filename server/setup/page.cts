'use strict';

function render() {
    return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>Mobstacle - Setup</title>
<style>
*{box-sizing:border-box}body{margin:0;background:#efe3c2;font-family:system-ui,-apple-system,Segoe UI,sans-serif;color:#332819;padding:24px}.card{width:min(900px,100%);margin:auto;background:#fffaf0;border:4px solid #49351e;box-shadow:0 12px 0 #c8ab72;padding:28px;border-radius:12px}h1{margin:0 0 6px;font-size:30px}h2{font-size:19px;margin:0}.sub{margin:0 0 24px;color:#6e5a3c}.badge{display:inline-block;background:#49351e;color:#fff7df;padding:5px 9px;border-radius:6px;font-size:12px;font-weight:800;letter-spacing:.06em}.grid{display:grid;grid-template-columns:1fr 1fr;gap:14px}.field{margin-top:14px}.full{grid-column:1/-1}label{display:block;font-weight:800;margin-bottom:6px}input,select{width:100%;border:2px solid #bda77b;background:#fff;padding:12px;border-radius:8px;font:inherit;outline:none}input:focus,select:focus{border-color:#6b4e2d}fieldset{border:1px solid #cfba8c;border-radius:9px;margin:20px 0 0;padding:16px}legend{font-weight:900;padding:0 6px}.check{display:flex;align-items:center;gap:8px;margin-top:16px}.check input{width:auto}.actions{display:flex;gap:10px;flex-wrap:wrap}.actions button{flex:1;min-width:180px}.primary{background:#704a24}.test{background:#4f6d43}button{margin-top:18px;border:0;border-radius:8px;color:white;padding:13px 18px;font-weight:900;font-size:15px;cursor:pointer}button:disabled{opacity:.55;cursor:wait}.note{margin-top:18px;padding:12px 14px;background:#f5e8c8;border-radius:8px;font-size:13px}.status{margin-top:10px;min-height:20px;font-weight:700}.ok{color:#20743a}.err{color:#aa2c22}.muted{color:#76664c;font-size:13px}@media(max-width:640px){.grid{grid-template-columns:1fr}.full{grid-column:auto}.card{padding:18px}.actions{display:block}.actions button{width:100%}}
</style>
</head>
<body><main class="card">
<span class="badge">FIRST-TIME SETUP</span>
<h1>Mobstacle</h1>
<p class="sub">Node.js + PostgreSQL + Redis. The installer tests the services before saving.</p>
<form id="setup">
<div class="grid">
<div class="field full"><label for="code">Setup code</label><input id="code" inputmode="numeric" maxlength="6" pattern="[0-9]{6}" placeholder="See the container logs" required></div>
<div class="field"><label for="worlds">Worlds</label><input id="worlds" type="number" min="1" max="20" value="1" required></div>
<div class="field"><label for="players">Players per world</label><input id="players" type="number" min="1" max="1000" value="20" required></div>
<div class="field full"><label for="accessMode">How players join</label><select id="accessMode"><option value="name_only" selected>Name only</option><option value="mixed">Account or guest</option><option value="account_only">Account only</option></select><div class="muted">You can change this later in the admin panel.</div></div>
</div>

<fieldset><legend>PostgreSQL — permanent data</legend>
<div class="grid">
<div class="field"><label for="pgHost">Host</label><input id="pgHost" value="postgres" required></div>
<div class="field"><label for="pgPort">Port</label><input id="pgPort" type="number" min="1" max="65535" value="5432" required></div>
<div class="field"><label for="pgDatabase">Database name</label><input id="pgDatabase" value="browserquest" required></div>
<div class="field"><label for="pgUser">Username</label><input id="pgUser" value="browserquest" required></div>
<div class="field full"><label for="pgPassword">Password</label><input id="pgPassword" type="password" autocomplete="new-password" required></div>
</div>
<label class="check"><input id="pgSsl" type="checkbox"> Use SSL for PostgreSQL</label>
<div class="actions"><button class="test" id="testPg" type="button">Test PostgreSQL</button></div>
<div id="pgStatus" class="status"></div>
</fieldset>

<fieldset><legend>Redis — sessions, cache and presence</legend>
<div class="grid">
<div class="field"><label for="redisHost">Host</label><input id="redisHost" value="redis" required></div>
<div class="field"><label for="redisPort">Port</label><input id="redisPort" type="number" min="1" max="65535" value="6379" required></div>
<div class="field"><label for="redisUsername">Username (optional)</label><input id="redisUsername" autocomplete="off"></div>
<div class="field"><label for="redisDatabase">Database</label><input id="redisDatabase" type="number" min="0" max="15" value="0" required></div>
<div class="field full"><label for="redisPassword">Password (optional for local Redis)</label><input id="redisPassword" type="password" autocomplete="new-password"></div>
</div>
<label class="check"><input id="redisTls" type="checkbox"> Use TLS for Redis</label>
<div class="actions"><button class="test" id="testRedis" type="button">Test Redis</button></div>
<div id="redisStatus" class="status"></div>
</fieldset>

<fieldset><legend>Owner / admin account</legend>
<div class="grid">
<div class="field full"><label for="adminUsername">Admin username</label><input id="adminUsername" minlength="3" maxlength="32" pattern="[A-Za-z0-9_-]+" value="admin" autocomplete="username" required></div>
<div class="field"><label for="adminPassword">Password</label><input id="adminPassword" type="password" minlength="10" maxlength="128" autocomplete="new-password" required></div>
<div class="field"><label for="adminPasswordConfirm">Confirm password</label><input id="adminPasswordConfirm" type="password" minlength="10" maxlength="128" autocomplete="new-password" required></div>
</div></fieldset>
<button class="primary" id="install" type="submit" style="width:100%">Test all, install and start</button>
</form>
<div class="note">PostgreSQL holds permanent data, Redis only temporary data. A Redis restart loses no progress.</div>
<div id="result" class="status" role="status"></div>
</main>
<script src="/setup/setup.js"></script></body></html>`;
}

const api = {render};
module.exports = api;
export type Api = typeof api;

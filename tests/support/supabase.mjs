import { createHmac, randomBytes, randomUUID } from 'node:crypto';
import { createServer } from 'node:http';
import { createTestDatabase, historicalSession, owner, stranger } from './postgres.mjs';

export const localPublishableKey = 'life-os-local-smoke-publishable';
export const localPassword = 'test-only-local-password';
const testUsers = new Map([['owner@example.invalid', owner], ['stranger@example.invalid', stranger]]);

export async function listen(server) {
  await new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(0, '127.0.0.1', resolve);
  });
  return server.address().port;
}

async function jsonInput(request) {
  const chunks = [];
  for await (const chunk of request) chunks.push(chunk);
  return JSON.parse(Buffer.concat(chunks).toString());
}

function user(id) {
  const email = [...testUsers].find(([, uid]) => uid === id)[0];
  return {
    id, email, aud: 'authenticated', role: 'authenticated', is_anonymous: false,
    app_metadata: { provider: 'email', providers: ['email'] }, user_metadata: {}, created_at: '2026-01-01T00:00:00Z',
  };
}

export async function startTestSupabase() {
  const db = await createTestDatabase();
  const tokens = new Map();
  const refreshTokens = new Map();
  const signingKey = randomBytes(32);
  let refreshCount = 0;
  await db.query(`insert into public.wake_sessions (owner_id, id, wake_at, ended_at, timezone)
    values ($1, $2, '2026-11-27 22:00:00+08', '2026-11-28 01:00:00+08', 'Asia/Kuala_Lumpur')`, [owner, historicalSession]);
  await db.query(`insert into public.time_entries (owner_id, kind, wake_session_id, started_at, ended_at, category, source)
    values ($1, 'activity', $2, '2026-11-27 22:30:00+08', '2026-11-27 23:30:00+08', 'leisure', 'manual'),
    ($1, 'activity', $2, '2026-11-27 23:30:00+08', '2026-11-28 00:15:00+08', 'physical_health', 'manual'),
    ($1, 'sleep', null, '2026-11-28 01:00:00+08', '2026-11-28 08:00:00+08', null, 'manual')`, [owner, historicalSession]);

  function session(id, expiresIn = 3600) {
    const now = Math.floor(Date.now() / 1000);
    const claims = { sub: id, aud: 'authenticated', role: 'authenticated', is_anonymous: false, iat: now, exp: now + expiresIn, session_id: randomUUID() };
    const encode = value => Buffer.from(JSON.stringify(value)).toString('base64url');
    const signed = `${encode({ alg: 'HS256', typ: 'JWT' })}.${encode(claims)}`;
    const access = `${signed}.${createHmac('sha256', signingKey).update(signed).digest('base64url')}`;
    const refresh = randomUUID();
    tokens.set(access, claims);
    refreshTokens.set(refresh, id);
    return { access_token: access, refresh_token: refresh, token_type: 'bearer', expires_at: claims.exp, expires_in: expiresIn, user: user(id) };
  }

  async function queryAs(claims, sql, params) {
    return db.transaction(async transaction => {
      await transaction.exec(claims ? 'set local role authenticated' : 'set local role anon');
      await transaction.query("select set_config('request.jwt.claims', $1, true)", [JSON.stringify(claims ?? {})]);
      return transaction.query(sql, params);
    });
  }

  const server = createServer(async (request, response) => {
    const url = new URL(request.url, 'http://127.0.0.1');
    const access = request.headers.authorization?.replace(/^Bearer /i, '');
    const claims = tokens.get(access);
    const send = (status, data) => {
      response.writeHead(status, { 'Content-Type': 'application/json' });
      response.end(data === undefined ? undefined : JSON.stringify(data));
    };
    if (request.headers.apikey !== localPublishableKey) return send(403, { message: 'Unknown test client' });
    try {
      if (url.pathname === '/auth/v1/token' && request.method === 'POST') {
        const input = await jsonInput(request);
        if (url.searchParams.get('grant_type') === 'password') {
          const id = input.password === localPassword && testUsers.get(input.email);
          return id ? send(200, session(id, id === owner ? 20 : 3600)) : send(400, { code: 'invalid_credentials', msg: 'Invalid credentials' });
        }
        if (url.searchParams.get('grant_type') === 'refresh_token') {
          const id = refreshTokens.get(input.refresh_token);
          if (id) {
            refreshTokens.delete(input.refresh_token);
            refreshCount++;
            return send(200, session(id));
          }
          return send(401, { code: 'refresh_token_not_found', msg: 'Invalid refresh token' });
        }
      }
      if (url.pathname === '/auth/v1/user') return claims ? send(200, user(claims.sub)) : send(401, { msg: 'Unauthorized' });
      if (url.pathname === '/auth/v1/logout' && request.method === 'POST') return send(204);
      if (url.pathname === '/rest/v1/profiles') {
        const ownerId = url.searchParams.get('owner_id')?.replace(/^eq\./, '');
        const { rows } = await queryAs(claims, 'select owner_id from public.profiles where owner_id = $1', [ownerId]);
        return send(200, rows);
      }
      if (url.pathname === '/rest/v1/projects' && request.method === 'GET') {
        const { rows } = await queryAs(claims, 'select * from public.projects where archived_at is null order by title', []);
        return send(200, rows);
      }
      if (url.pathname === '/rest/v1/projects' && request.method === 'POST') {
        const input = await jsonInput(request);
        const { rows } = await queryAs(claims, 'insert into public.projects (title,category,status,next_action) values ($1,$2,$3,$4) returning id',
          [input.title, input.category, input.status, input.next_action]);
        return send(201, rows[0]);
      }
      if (url.pathname === '/rest/v1/delegated_tasks' && request.method === 'GET') {
        return send(200, (await queryAs(claims, 'select * from public.delegated_tasks order by created_at desc', [])).rows);
      }
      if (url.pathname === '/rest/v1/delegated_tasks' && request.method === 'POST') {
        const input = await jsonInput(request);
        await queryAs(claims, `insert into public.delegated_tasks (title,execution_type,project_id,scope,expected_output,
          acceptance_checks,constraints_and_risk,manual_fallback,next_action) values ($1,$2,$3,$4,$5,$6,$7,$8,$9)`,
        [input.title, input.execution_type, input.project_id, input.scope, input.expected_output, input.acceptance_checks,
          input.constraints_and_risk, input.manual_fallback, input.next_action]);
        return send(201);
      }
      if (url.pathname === '/rest/v1/delegated_tasks' && request.method === 'PATCH') {
        const input = await jsonInput(request);
        const { rows } = await queryAs(claims, 'update public.delegated_tasks set status=$1,next_action=$2,manual_fallback=$3,evidence=$4 where id=$5 and status=$6 returning id',
          [input.status, input.next_action, input.manual_fallback, input.evidence,
            url.searchParams.get('id')?.replace(/^eq\./, ''), url.searchParams.get('status')?.replace(/^eq\./, '')]);
        return send(200, rows);
      }
      if (url.pathname === '/rest/v1/ai_runs' && request.method === 'GET') {
        return send(200, (await queryAs(claims, 'select * from public.ai_runs order by observed_at desc', [])).rows);
      }
      if (url.pathname === '/rest/v1/ai_runs' && request.method === 'POST') {
        const input = await jsonInput(request);
        await queryAs(claims, `insert into public.ai_runs (task_id,surface,model,effort,runtime_seconds,
          runtime_provenance,credits,amount,currency,cost_basis,source_reference) values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11)`,
        [input.task_id, input.surface, input.model, input.effort, input.runtime_seconds, input.runtime_provenance,
          input.credits, input.amount, input.currency, input.cost_basis, input.source_reference]);
        return send(201);
      }
      if (url.pathname === '/rest/v1/rpc/tracker_snapshot') {
        const input = await jsonInput(request);
        const { rows } = await queryAs(claims, 'select public.tracker_snapshot($1) as snapshot', [input.p_session_id ?? null]);
        return send(200, rows[0].snapshot);
      }
      if (url.pathname === '/rest/v1/rpc/change_tracker') {
        const input = await jsonInput(request);
        const { rows } = await queryAs(claims, 'select public.change_tracker($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16) as result', [
          input.p_request_id, input.p_expected_revision, input.p_operation, input.p_expected_session, input.p_expected_entry,
          input.p_category, input.p_label, input.p_target_session, input.p_target_entry, input.p_started_at, input.p_ended_at,
          input.p_project, input.p_task, input.p_purposeful, input.p_ai_involvement, input.p_apply_metadata ?? false,
        ].map(value => value ?? null));
        return send(200, rows[0].result);
      }
      if (url.pathname === '/rest/v1/rpc/read_plan') {
        const input = await jsonInput(request);
        const { rows } = await queryAs(claims, 'select public.read_plan($1) as result', [input.p_session]);
        return send(200, rows[0].result);
      }
      if (url.pathname === '/rest/v1/rpc/save_plan') {
        const input = await jsonInput(request);
        const { rows } = await queryAs(claims, 'select public.save_plan($1,$2,$3,$4,$5,$6,$7,$8,$9,$10) as result', [
          input.p_request_id, input.p_session, input.p_sequence, input.p_mode, input.p_reset, input.p_available,
          input.p_committed, input.p_purposeful, input.p_reason, JSON.stringify(input.p_objectives),
        ]);
        return send(200, rows[0].result);
      }
      if (url.pathname === '/rest/v1/rpc/weekly_review') {
        const input = await jsonInput(request);
        const { rows } = await queryAs(claims, 'select public.weekly_review($1) as result', [input.p_monday ?? null]);
        return send(200, rows[0].result);
      }
      if (url.pathname === '/rest/v1/rpc/export_life_os') {
        const { rows } = await queryAs(claims, 'select public.export_life_os() as result', []);
        return send(200, rows[0].result);
      }
      return send(404, { message: 'Unexpected test endpoint' });
    } catch (error) {
      return send(error.code === '42501' ? 403 : 400, { code: error.code, message: error.message });
    }
  });
  const port = await listen(server);
  return {
    url: `http://127.0.0.1:${port}`,
    get refreshCount() { return refreshCount; },
    async close() {
      server.closeAllConnections();
      await new Promise(resolve => server.close(resolve));
      await db.close();
    },
  };
}

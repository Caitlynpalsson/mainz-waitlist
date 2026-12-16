/** Food request routes. Not deployed. The shared D1 is not touched from here until a preview worker applies the migration. */
import { HttpError, json } from './http';
import { deliverMail, requestMatchedMail, type MailHook } from './subscriptionMail';
import {
  aggregateDemand,
  demandForFarm,
  demandLine,
  matchingOpenRequests,
  validateFoodRequest,
  type FoodRequest,
} from './foodRequests';

export type RequestEnv = {
  DB: D1Database;
  RESEND_API_KEY?: string;
  EMAIL_FROM?: string;
};

type RequestRow = {
  id: number;
  food: string;
  amount: string;
  cadence: string;
  area: string;
  zip: string;
  email: string;
  would_subscribe: number;
  status: string;
  created_at: string;
};

export async function routeFoodRequests(request: Request, env: RequestEnv, method: string, path: string): Promise<Response> {
  if (method === 'POST' && path === '/api/food-requests') return createFoodRequest(env, await readJson(request));
  throw new HttpError('not found.', 404);
}

export async function foodDemand(env: RequestEnv, farm: { slug?: string; name?: string; city?: string; zip?: string }): Promise<Response> {
  const rows = await loadRequests(env);
  const demand = demandForFarm(farm, rows).map((row) => ({ ...row, line: demandLine(row) }));
  return json({ demand });
}

export async function notifyMatchingRequests(
  env: RequestEnv,
  farm: { id: number; name: string },
  item: string,
): Promise<number> {
  let rows: FoodRequest[] = [];
  try {
    rows = await loadRequests(env);
  } catch {
    return 0;
  }
  const matched = matchingOpenRequests(rows, item);
  for (const row of matched) {
    await env.DB.prepare(`UPDATE food_requests SET status = 'offered', offered_by_farm_id = ? WHERE id = ? AND status = 'open'`).bind(farm.id, row.id).run();
    const mail = requestMatchedMail(row.email, row.food, farm.name);
    await logMail(env, mail);
  }
  return matched.length;
}

async function createFoodRequest(env: RequestEnv, body: Record<string, unknown>): Promise<Response> {
  const parsed = validateFoodRequest(body);
  if (!parsed.ok) throw new HttpError(parsed.error);
  const value = parsed.value;
  await env.DB.prepare(
    `INSERT INTO food_requests (food, amount, cadence, area, zip, email, would_subscribe, status)
     VALUES (?, ?, ?, ?, ?, ?, ?, 'open')`,
  ).bind(value.food, value.amount, value.cadence, value.area, value.zip, value.email, value.wouldSubscribe ? 1 : 0).run();
  return json({ ok: true }, 201);
}

async function loadRequests(env: RequestEnv): Promise<FoodRequest[]> {
  const rows = await env.DB.prepare(
    `SELECT id, food, amount, cadence, area, zip, email, would_subscribe, status, created_at
     FROM food_requests ORDER BY id DESC LIMIT 500`,
  ).all<RequestRow>();
  return rows.results.map((row) => ({
    id: Number(row.id),
    food: row.food,
    amount: row.amount,
    cadence: row.cadence,
    area: row.area,
    zip: row.zip,
    email: row.email,
    wouldSubscribe: Number(row.would_subscribe) === 1,
    status: row.status === 'offered' ? 'offered' : 'open',
    createdAt: row.created_at || '',
  }));
}

async function logMail(env: RequestEnv, mail: MailHook): Promise<void> {
  try {
    await env.DB.prepare(
      `INSERT INTO subscription_mail_log (kind, to_email, subject, body) VALUES (?, ?, ?, ?)`,
    ).bind(mail.kind, mail.to, mail.subject, mail.text).run();
  } catch {
    // The mail table arrives with the unapplied migration.
  }
  await deliverMail(env, mail);
}

async function readJson(request: Request): Promise<Record<string, unknown>> {
  const text = await request.text();
  if (text.length > 20_000) throw new HttpError('that is too large.');
  try {
    const body = JSON.parse(text) as unknown;
    if (!body || typeof body !== 'object') throw new Error('bad');
    return body as Record<string, unknown>;
  } catch {
    throw new HttpError('that was not valid.');
  }
}

export { aggregateDemand };

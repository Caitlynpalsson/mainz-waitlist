/** Email hook for a spot opening or a farm offering a requested food. Sends only when Resend is configured. */

export type MailHook = {
  kind: 'waitlist' | 'request';
  to: string;
  subject: string;
  text: string;
};

export function waitlistMail(email: string, item: string, farmName: string): MailHook {
  const farm = farmName.trim() || 'a farm';
  return {
    kind: 'waitlist',
    to: email.trim().toLowerCase(),
    subject: 'a spot opened',
    text: `a spot opened for ${item.trim().toLowerCase()} from ${farm}. you are next in line. subscribe if you still want it.`,
  };
}

export function requestMatchedMail(email: string, food: string, farmName: string): MailHook {
  const farm = farmName.trim() || 'a farm';
  return {
    kind: 'request',
    to: email.trim().toLowerCase(),
    subject: 'a farm offered this',
    text: `${farm} is offering ${food.trim().toLowerCase()}. open the farm to subscribe.`,
  };
}

export async function deliverMail(
  env: { RESEND_API_KEY?: string; EMAIL_FROM?: string },
  mail: MailHook,
  fetchImpl: typeof fetch = fetch,
): Promise<'sent' | 'logged'> {
  const key = (env.RESEND_API_KEY || '').trim();
  const from = (env.EMAIL_FROM || '').trim();
  if (!key || !from) {
    console.log(`email off: ${mail.kind} ${mail.subject}`);
    return 'logged';
  }
  await fetchImpl('https://api.resend.com/emails', {
    method: 'POST',
    headers: { authorization: `Bearer ${key}`, 'content-type': 'application/json' },
    body: JSON.stringify({ from, to: mail.to, subject: mail.subject, text: mail.text }),
  });
  return 'sent';
}

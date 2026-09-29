import { fetch, ProxyAgent } from 'undici';

// 센드온(sendon.io) 문자 발송. https://sdk.sendon.io/docs/문자-메시지-전송
// 환경변수가 없으면 발송하지 않고 false 반환 (문의 저장 자체는 영향 없음).
// 센드온은 IP 화이트리스트가 필수인데 Vercel은 발신 IP가 고정되지 않으므로,
// FIXIE_URL 이 설정되어 있으면 Fixie 고정 IP 프록시를 거쳐 호출한다.

// 통신사 기준 바이트 수: 한글 등 비ASCII 2바이트, ASCII 1바이트
function smsBytes(text: string): number {
  let bytes = 0;
  for (const ch of text) bytes += ch.charCodeAt(0) > 0x7f ? 2 : 1;
  return bytes;
}

export async function sendSms(text: string): Promise<boolean> {
  const id = process.env.SENDON_ID;
  const apiKey = process.env.SENDON_API_KEY;
  const from = process.env.SMS_SENDER?.replace(/\D/g, '');
  const recipients = (process.env.SMS_ADMIN_RECEIVERS || '')
    .split(',')
    .map((n) => n.replace(/\D/g, ''))
    .filter(Boolean);

  if (!id || !apiKey || !from || recipients.length === 0) {
    console.warn('SMS 알림 건너뜀: SENDON_ID / SENDON_API_KEY / SMS_SENDER / SMS_ADMIN_RECEIVERS 미설정');
    return false;
  }

  const proxyUrl = process.env.FIXIE_URL;

  const res = await fetch('https://api.sendon.io/v2/messages/sms', {
    method: 'POST',
    dispatcher: proxyUrl ? new ProxyAgent(proxyUrl) : undefined,
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Basic ${Buffer.from(`${id}:${apiKey}`).toString('base64')}`,
    },
    body: JSON.stringify({
      type: smsBytes(text) <= 90 ? 'SMS' : 'LMS',
      from,
      to: recipients,
      message: text,
      isAd: false,
    }),
  });

  const body = await res.text();
  let code: number | undefined;
  try {
    code = JSON.parse(body).code;
  } catch {}

  if (!res.ok || code !== 200) {
    console.error('SMS 발송 실패:', res.status, body);
    return false;
  }
  return true;
}

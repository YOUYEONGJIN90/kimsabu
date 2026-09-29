import { NextResponse, after } from 'next/server';
import { supabase } from '@/lib/supabase';
import { sendSms } from '@/lib/sms';

export async function POST(request: Request) {
  try {
    const body = await request.json();
    const { name, phone, email, service, location, message } = body;

    if (!name || !phone || !service || !message) {
      return NextResponse.json({ error: '필수 항목이 누락되었습니다.' }, { status: 400 });
    }

    const { error } = await supabase.from('inquiries').insert({
      name,
      phone,
      email: email || null,
      service,
      location: location || null,
      message,
      status: 'pending',
    });

    if (error) throw error;

    // 관리자에게 문자 알림 — 응답 이후 실행되며 실패해도 문의 저장에는 영향 없음
    after(async () => {
      try {
        // 90바이트 이내 단문(SMS)으로 발송되도록 이름/연락처만 보냄
        await sendSms(`${name} / ${phone}\n상담 신청했어요.`);
      } catch (e) {
        console.error('SMS 알림 오류:', e);
      }
    });

    return NextResponse.json({ success: true });
  } catch (err) {
    console.error('Contact API error:', err);
    return NextResponse.json({ error: '저장 중 오류가 발생했습니다.' }, { status: 500 });
  }
}

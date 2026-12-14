import { NextRequest, NextResponse } from 'next/server';
import { supabase } from '@/lib/supabase';

// Supabase 무료 플랜은 일정 기간 요청이 없으면 프로젝트를 일시정지한다.
// 블로그 수집 크론은 전날 글이 없으면 DB를 조회하지 않으므로, 매일 가벼운 조회를 따로 보낸다.
export const dynamic = 'force-dynamic';

export async function GET(req: NextRequest) {
  // Vercel Cron 요청 검증 — CRON_SECRET 미설정 시 항상 거부 (fail-closed)
  const cronSecret = process.env.CRON_SECRET;
  const authHeader = req.headers.get('authorization');
  if (!cronSecret || authHeader !== `Bearer ${cronSecret}`) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  const { error } = await supabase.from('works').select('id').limit(1);

  if (error) {
    console.error(`[cron] db-keepalive 실패: ${error.message.slice(0, 300)}`);
    return NextResponse.json({ success: false, error: error.message.slice(0, 300) }, { status: 500 });
  }

  console.log('[cron] db-keepalive ok');
  return NextResponse.json({ success: true });
}

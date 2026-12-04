import { NextRequest, NextResponse } from 'next/server';
import { crawlBlog } from '@/lib/blog-crawl';

export const maxDuration = 300; // 5분 (Hobby 플랜 최대)

export async function GET(req: NextRequest) {
  // Vercel Cron 요청 검증 — CRON_SECRET 미설정 시 항상 거부 (fail-closed)
  const cronSecret = process.env.CRON_SECRET;
  const authHeader = req.headers.get('authorization');
  if (!cronSecret || authHeader !== `Bearer ${cronSecret}`) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  // D-1 날짜 계산 (KST 기준)
  const now = new Date();
  const kst = new Date(now.getTime() + 9 * 60 * 60 * 1000);
  kst.setUTCDate(kst.getUTCDate() - 1);
  const yyyy = kst.getUTCFullYear();
  const mm = String(kst.getUTCMonth() + 1).padStart(2, '0');
  const dd = String(kst.getUTCDate()).padStart(2, '0');
  const date = `${yyyy}-${mm}-${dd}`;

  // HTTP로 자기 자신을 재호출하지 않는다. Vercel Cron은 *.vercel.app 호스트로 들어오므로
  // Deployment Protection에 막혀 수집이 실행되지 않는다.
  try {
    const result = await crawlBlog(yyyy, Number(mm), Number(dd));

    // 글 저장 실패, 또는 블로그 목록 자체를 읽지 못한 경우는 실패로 처리
    const hasItemError = result.results.some((r) => !r.success && !r.skipped);
    const listUnavailable = !!result.scrapeDebug && !result.scrapeDebug.pages[0]?.logNosFound;
    const failed = hasItemError || listUnavailable;

    const log = `[cron] blog-crawl ${date}: ${JSON.stringify(result)}`;
    if (failed) console.error(log);
    else console.log(log);

    return NextResponse.json({ date, ...result, success: !failed }, { status: failed ? 500 : 200 });
  } catch (e) {
    console.error(`[cron] blog-crawl ${date} 실패:`, e);
    return NextResponse.json({ date, success: false, error: String(e) }, { status: 500 });
  }
}

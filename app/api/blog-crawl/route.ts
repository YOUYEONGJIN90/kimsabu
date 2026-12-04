import { NextRequest, NextResponse } from 'next/server';
import { crawlBlog } from '@/lib/blog-crawl';

export async function POST(req: NextRequest) {
  try {
    const { date } = (await req.json()) as { date: string };
    const [yyyy, mm, dd] = date.split('-').map(Number);
    if (!yyyy || !mm || !dd) {
      return NextResponse.json({ success: false, error: '날짜 형식이 올바르지 않습니다.' }, { status: 400 });
    }

    return NextResponse.json(await crawlBlog(yyyy, mm, dd));
  } catch (e) {
    return NextResponse.json({ success: false, error: String(e) }, { status: 500 });
  }
}

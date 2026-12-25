import type {
  DouyinVideoMeta,
  InterestProfile,
  VideoAnalysisResult,
} from '@dafeiyu/shared';

export function buildVideoAnalysisPrompt(
  meta: DouyinVideoMeta,
  interests: InterestProfile[],
  hasFrame: boolean,
): string {
  const interestText =
    interests.length > 0
      ? interests.map((i) => `${i.topic}（权重${i.weight.toFixed(2)}，关键词：${i.keywords.join('/')}）`).join('；')
      : '暂无预设兴趣（请按通用知识价值评估）';

  return [
    '请分析当前抖音视频信息' + (hasFrame ? '与附带的画面截图' : '') + '，严格只返回 JSON 对象，不要包含额外解释文字。',
    '',
    `视频标题/描述：${meta.title || '（未读取到）'}`,
    `作者：${meta.author || '（未知）'}`,
    `链接：${meta.videoUrl}`,
    `时长：${meta.durationSec ? `${meta.durationSec}秒` : '未知'}`,
    `页面文本摘录：${meta.captionText.slice(0, 700)}`,
    `当前兴趣画像：${interestText}`,
    '',
    '返回 JSON 格式：',
    '{',
    '  "summary": "1-2句客观中文总结",',
    '  "keyPoints": ["要点1", "要点2"],',
    '  "interestMatchScore": 0.0,',
    '  "matchedTopics": ["命中的兴趣主题名"],',
    '  "worthNote": true,',
    '  "suggestedTags": ["标签1"],',
    '  "suggestedMemory": null',
    '}',
    '说明：interestMatchScore 范围 0~1；如确有长期价值，suggestedMemory 可为 {"title":"...","content":"...","importance":3}，否则为 null。',
  ].join('\n');
}

export function parseAnalysisJson(rawText: string): VideoAnalysisResult {
  const trimmed = rawText.trim();
  const fenced = trimmed.match(/```(?:json)?\s*([\s\S]*?)```/i);
  const candidate = fenced ? fenced[1].trim() : trimmed;
  const start = candidate.indexOf('{');
  const end = candidate.lastIndexOf('}');
  if (start === -1 || end === -1 || end <= start) {
    throw new Error('模型未返回有效 JSON 格式的视频分析结果');
  }
  const parsed = JSON.parse(candidate.slice(start, end + 1)) as Record<string, unknown>;
  const scoreRaw = Number(parsed.interestMatchScore ?? 0);
  const interestMatchScore = Number.isFinite(scoreRaw)
    ? Math.min(1, Math.max(0, Number(scoreRaw.toFixed(2))))
    : 0;

  const keyPoints = Array.isArray(parsed.keyPoints)
    ? parsed.keyPoints.map((x) => String(x).trim()).filter(Boolean).slice(0, 8)
    : [];
  const matchedTopics = Array.isArray(parsed.matchedTopics)
    ? parsed.matchedTopics.map((x) => String(x).trim()).filter(Boolean).slice(0, 8)
    : [];
  const suggestedTags = Array.isArray(parsed.suggestedTags)
    ? parsed.suggestedTags.map((x) => String(x).trim()).filter(Boolean).slice(0, 8)
    : [];

  let suggestedMemory: VideoAnalysisResult['suggestedMemory'] = null;
  if (parsed.suggestedMemory && typeof parsed.suggestedMemory === 'object') {
    const m = parsed.suggestedMemory as Record<string, unknown>;
    const title = String(m.title ?? '').trim();
    const content = String(m.content ?? '').trim();
    if (title && content) {
      suggestedMemory = {
        title: title.slice(0, 120),
        content: content.slice(0, 1000),
        importance: Math.min(5, Math.max(1, Math.round(Number(m.importance ?? 3)))),
      };
    }
  }

  return {
    summary: String(parsed.summary ?? '').trim() || '（模型未提供摘要）',
    keyPoints,
    interestMatchScore,
    matchedTopics,
    worthNote: Boolean(parsed.worthNote),
    suggestedTags,
    suggestedMemory,
  };
}

export function computeInterestDelta(score: number): number {
  if (score >= 0.75) return 0.03;
  if (score <= 0.25) return -0.01;
  return 0;
}

import type { LearningNote, VideoAnalysis, VideoRecord } from '@dafeiyu/shared';

function csvCell(value: unknown): string {
  const str = value === null || value === undefined ? '' : String(value);
  if (/[",\r\n]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

/** UTF-8 BOM prefix ensures Windows Excel opens Chinese CSV cleanly without mojibake. */
const UTF8_BOM = '\uFEFF';

export function exportNotesToMarkdown(notes: LearningNote[]): string {
  if (notes.length === 0) {
    return '# 大肥鱼 Douyin Agent — 学习笔记导出\n\n（当前暂无笔记记录）\n';
  }
  const sections = notes.map((n, idx) => {
    const tagsLine = n.tags.length > 0 ? `标签：${n.tags.join('、')}` : '标签：无';
    return [
      `## ${idx + 1}. ${n.title}`,
      '',
      `- 更新时间：${n.updatedAt}`,
      `- ${tagsLine}`,
      '',
      n.content,
    ].join('\n');
  });
  return ['# 大肥鱼 Douyin Agent — 学习笔记导出', '', ...sections].join('\n\n') + '\n';
}

export function exportNotesToCsv(notes: LearningNote[]): string {
  const header = ['ID', '标题', '内容', '标签', '关联视频ID', '创建时间', '更新时间'];
  const rows = notes.map((n) =>
    [n.id, n.title, n.content, n.tags.join('|'), n.videoRecordId ?? '', n.createdAt, n.updatedAt]
      .map(csvCell)
      .join(','),
  );
  return UTF8_BOM + [header.map(csvCell).join(','), ...rows].join('\r\n') + '\r\n';
}

export function exportAnalysesToCsv(
  analyses: Array<VideoAnalysis & { videoTitle?: string; videoUrl?: string; author?: string }>,
): string {
  const header = ['ID', '视频标题', '作者', '链接', '摘要', '要点', '兴趣匹配度', '分析时间'];
  const rows = analyses.map((a) =>
    [
      a.id,
      a.videoTitle ?? '',
      a.author ?? '',
      a.videoUrl ?? '',
      a.summary,
      a.keyPoints.join('；'),
      a.interestMatchScore !== null ? a.interestMatchScore.toFixed(2) : '',
      a.createdAt,
    ]
      .map(csvCell)
      .join(','),
  );
  return UTF8_BOM + [header.map(csvCell).join(','), ...rows].join('\r\n') + '\r\n';
}

export function exportAnalysesToMarkdown(
  analyses: Array<VideoAnalysis & { videoTitle?: string; videoUrl?: string; author?: string }>,
): string {
  if (analyses.length === 0) {
    return '# 大肥鱼 Douyin Agent — 视频分析导出\n\n（当前暂无分析记录）\n';
  }
  const sections = analyses.map((a, idx) => {
    const score = a.interestMatchScore !== null ? a.interestMatchScore.toFixed(2) : '—';
    return [
      `## ${idx + 1}. ${a.videoTitle || '抖音视频'}`,
      '',
      `- 作者：${a.author || '未知'}`,
      `- 链接：${a.videoUrl || '—'}`,
      `- 兴趣匹配度：${score}`,
      `- 分析时间：${a.createdAt}`,
      '',
      `摘要：${a.summary}`,
      ...(a.keyPoints.length > 0 ? ['', ...a.keyPoints.map((p) => `- ${p}`)] : []),
    ].join('\n');
  });
  return ['# 大肥鱼 Douyin Agent — 视频分析导出', '', ...sections].join('\n\n') + '\n';
}

export function exportVideosToCsv(videos: VideoRecord[]): string {
  const header = ['ID', '平台', '视频ID', '标题', '作者', '链接', '时长(秒)', '状态', '观看时间'];
  const rows = videos.map((v) =>
    [
      v.id,
      v.platform,
      v.videoId ?? '',
      v.title,
      v.author,
      v.videoUrl,
      v.durationSec ?? '',
      v.status,
      v.watchedAt,
    ]
      .map(csvCell)
      .join(','),
  );
  return UTF8_BOM + [header.map(csvCell).join(','), ...rows].join('\r\n') + '\r\n';
}

export function exportVideosToMarkdown(videos: VideoRecord[]): string {
  if (videos.length === 0) {
    return '# 大肥鱼 Douyin Agent — 观看记录导出\n\n（当前暂无观看记录）\n';
  }
  const rows = videos.map(
    (v, i) =>
      `| ${i + 1} | ${v.title.replace(/\|/g, '\\|')} | ${v.author || '—'} | ${v.status} | ${v.watchedAt} |`,
  );
  return [
    '# 大肥鱼 Douyin Agent — 观看记录导出',
    '',
    '| # | 标题 | 作者 | 状态 | 观看时间 |',
    '| --- | --- | --- | --- | --- |',
    ...rows,
    '',
  ].join('\n');
}

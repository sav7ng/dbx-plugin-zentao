import React, { useCallback, useState } from 'react';
import {
  Alert,
  Button,
  Checkbox,
  Input,
  Modal,
  Segmented,
  Space,
  Spin,
  Tag,
  Tooltip,
  message,
} from 'antd';
import {
  CopyOutlined,
  FileTextOutlined,
  ReloadOutlined,
} from '@ant-design/icons';
import { copyText, invokeRPC } from '../bridge/dbx';
import { useWorkbench } from '../context/WorkbenchContext';
import type { DynamicItem, MyDynamicsResult } from '../types/zentao';

export type ReportPeriodKey =
  | 'today'
  | 'yesterday'
  | 'thisWeek'
  | 'lastWeek'
  | 'thisMonth'
  | 'lastMonth';

type AnyPeriodKey = 'all' | ReportPeriodKey;

interface DynamicWorkReportActionProps {
  activePeriod: AnyPeriodKey;
  currentData: MyDynamicsResult | null;
}

interface ReportEntry {
  key: string;
  objectType: string;
  objectID: number;
  objectLabel: string;
  title: string;
  actionLabel: string;
  date: string;
  time: string;
  comment?: string;
  url?: string;
}

interface ReportSummary {
  period: ReportPeriodKey;
  author: string;
  rawCount: number;
  recTotal: number;
  completedTasks: ReportEntry[];
  resolvedBugs: ReportEntry[];
  activeTasks: ReportEntry[];
  stories: ReportEntry[];
  others: ReportEntry[];
  dailyGroups: Array<{ date: string; items: ReportEntry[] }>;
}

interface ReportFormatOptions {
  mode: 'grouped' | 'daily';
  format: 'plain' | 'markdown';
  includeId: boolean;
  includeStats: boolean;
  includeComments: boolean;
  includeLinks: boolean;
  locale: 'zh-CN' | 'en';
}

function buildZenTaoUrl(baseUrl: string | undefined, objectType: string, id: number, objectLink?: string): string {
  const base = (baseUrl || '').trim().replace(/\/+$/, '');
  if (!base || id <= 0) return '';
  const raw = (objectLink || '').trim();
  if (raw) {
    if (/^https?:\/\//i.test(raw)) return raw;
    if (raw.startsWith('/')) {
      try {
        return new URL(raw, `${base}/`).toString();
      } catch {
        // Fall through to canonical route.
      }
    }
  }
  const ot = (objectType || '').toLowerCase();
  if (ot === 'task') return `${base}/index.php?m=task&f=view&taskID=${id}`;
  if (ot === 'bug') return `${base}/index.php?m=bug&f=view&bugID=${id}`;
  if (ot === 'story') return `${base}/index.php?m=story&f=view&storyID=${id}`;
  if (ot === 'todo') return `${base}/index.php?m=todo&f=view&todoID=${id}`;
  if (ot) return `${base}/index.php?m=${encodeURIComponent(ot)}&f=view&id=${id}`;
  return '';
}

const REPORT_PERIODS: Array<{
  value: ReportPeriodKey;
  shortZh: string;
  shortEn: string;
  titleZh: string;
  titleEn: string;
}> = [
  { value: 'today', shortZh: '今天 (日报)', shortEn: 'Today', titleZh: '工作日报（今天）', titleEn: 'Daily Report (Today)' },
  { value: 'yesterday', shortZh: '昨天', shortEn: 'Yesterday', titleZh: '昨日工作日报', titleEn: 'Daily Report (Yesterday)' },
  { value: 'thisWeek', shortZh: '本周 (周报)', shortEn: 'This Week', titleZh: '工作周报（本周）', titleEn: 'Weekly Report (This Week)' },
  { value: 'lastWeek', shortZh: '上周', shortEn: 'Last Week', titleZh: '上周工作周报', titleEn: 'Weekly Report (Last Week)' },
  { value: 'thisMonth', shortZh: '本月 (月报)', shortEn: 'This Month', titleZh: '工作月报（本月）', titleEn: 'Monthly Report (This Month)' },
  { value: 'lastMonth', shortZh: '上月 (月报)', shortEn: 'Last Month', titleZh: '上月工作月报', titleEn: 'Monthly Report (Last Month)' },
];

function toReportPeriod(p: AnyPeriodKey): ReportPeriodKey {
  if (p === 'all') return 'today';
  return p;
}

function getPeriodMeta(p: ReportPeriodKey) {
  return REPORT_PERIODS.find((item) => item.value === p) || REPORT_PERIODS[0];
}

function isLoginItem(item: DynamicItem): boolean {
  const ot = (item.objectType || '').toLowerCase();
  const act = (item.action || '').toLowerCase();
  return ot === 'user' || act === 'login' || act === 'logout';
}

function isTaskFinished(item: DynamicItem): boolean {
  const act = (item.action || '').toLowerCase();
  const label = item.actionLabel || '';
  return act === 'finished' || act === 'finish' || act === 'closed' || label.includes('完成') || label.includes('关闭');
}

function isBugResolved(item: DynamicItem): boolean {
  const act = (item.action || '').toLowerCase();
  const label = item.actionLabel || '';
  return act.includes('resolve') || act.includes('close') || label.includes('解决') || label.includes('关闭');
}

function summarizeDynamics(
  dyn: MyDynamicsResult,
  period: ReportPeriodKey,
  author: string,
  baseUrl?: string,
): ReportSummary {
  const completedTaskMap = new Map<string, ReportEntry>();
  const resolvedBugMap = new Map<string, ReportEntry>();
  const activeTaskMap = new Map<string, ReportEntry>();
  const storyMap = new Map<string, ReportEntry>();
  const otherMap = new Map<string, ReportEntry>();
  const dailyGroups: Array<{ date: string; items: ReportEntry[] }> = [];
  let rawCount = 0;

  for (const group of dyn.groups || []) {
    const daySeen = new Set<string>();
    const dayItems: ReportEntry[] = [];

    for (const item of group.items || []) {
      rawCount += 1;
      if (isLoginItem(item)) continue;

      const objType = (item.objectType || '').toLowerCase();
      const objKey = `${objType}:${item.objectID || item.id}`;
      const entry: ReportEntry = {
        key: objKey,
        objectType: objType,
        objectID: item.objectID,
        objectLabel: item.objectLabel || objType,
        title: (item.objectName || `${item.objectLabel || objType} #${item.objectID || item.id}`).trim(),
        actionLabel: (item.actionLabel || item.action || '').trim(),
        date: group.date,
        time: item.time || '',
        comment: item.comment?.trim() || undefined,
        url: buildZenTaoUrl(baseUrl, objType, item.objectID, item.objectLink),
      };

      const dailyDedupeKey = `${group.date}:${objKey}:${entry.actionLabel}`;
      if (!daySeen.has(dailyDedupeKey)) {
        daySeen.add(dailyDedupeKey);
        dayItems.push(entry);
      }

      if (objType === 'task') {
        if (isTaskFinished(item)) {
          if (!completedTaskMap.has(objKey)) {
            completedTaskMap.set(objKey, entry);
          }
          activeTaskMap.delete(objKey);
        } else if (!completedTaskMap.has(objKey) && !activeTaskMap.has(objKey)) {
          activeTaskMap.set(objKey, entry);
        }
      } else if (objType === 'bug') {
        if (isBugResolved(item)) {
          if (!resolvedBugMap.has(objKey)) {
            resolvedBugMap.set(objKey, entry);
          }
        } else if (!resolvedBugMap.has(objKey) && !otherMap.has(objKey)) {
          otherMap.set(objKey, entry);
        }
      } else if (objType === 'story') {
        if (!storyMap.has(objKey)) {
          storyMap.set(objKey, entry);
        }
      } else if (!otherMap.has(objKey)) {
        otherMap.set(objKey, entry);
      }
    }

    if (dayItems.length > 0) {
      dailyGroups.push({ date: group.date, items: dayItems });
    }
  }

  return {
    period,
    author,
    rawCount,
    recTotal: dyn.recTotal || rawCount,
    completedTasks: Array.from(completedTaskMap.values()),
    resolvedBugs: Array.from(resolvedBugMap.values()),
    activeTasks: Array.from(activeTaskMap.values()),
    stories: Array.from(storyMap.values()),
    others: Array.from(otherMap.values()),
    dailyGroups,
  };
}

function formatReport(summary: ReportSummary, opts: ReportFormatOptions): string {
  const isEn = opts.locale === 'en';
  const isMd = opts.format === 'markdown';
  const meta = getPeriodMeta(summary.period);
  const titleBase = isEn ? meta.titleEn : meta.titleZh;
  const authorSuffix = summary.author ? (isEn ? ` (${summary.author})` : `（${summary.author}）`) : '';

  const lines: string[] = [];
  lines.push(isMd ? `## ${titleBase}${authorSuffix}` : `【${titleBase}】${authorSuffix}`);

  if (opts.includeStats) {
    const statParts: string[] = [];
    if (summary.completedTasks.length > 0) {
      statParts.push(isEn ? `${summary.completedTasks.length} tasks done` : `完成任务 ${summary.completedTasks.length} 项`);
    }
    if (summary.resolvedBugs.length > 0) {
      statParts.push(isEn ? `${summary.resolvedBugs.length} bugs resolved` : `解决 Bug ${summary.resolvedBugs.length} 个`);
    }
    if (summary.activeTasks.length > 0) {
      statParts.push(isEn ? `${summary.activeTasks.length} tasks updated` : `推进任务 ${summary.activeTasks.length} 项`);
    }
    if (summary.stories.length > 0) {
      statParts.push(isEn ? `${summary.stories.length} stories` : `需求协作 ${summary.stories.length} 项`);
    }
    if (summary.others.length > 0) {
      statParts.push(isEn ? `${summary.others.length} others` : `其他协作 ${summary.others.length} 项`);
    }
    if (statParts.length > 0) {
      lines.push('');
      lines.push(isEn ? `Summary: ${statParts.join(' | ')}` : `概览：${statParts.join(' ｜ ')}`);
    }
  }

  const totalItems =
    summary.completedTasks.length +
    summary.resolvedBugs.length +
    summary.activeTasks.length +
    summary.stories.length +
    summary.others.length;

  if (totalItems === 0) {
    lines.push('');
    lines.push(isEn ? 'No R&D activity recorded for this period.' : '当前周期暂无研发操作动态。');
    return lines.join('\n').trim();
  }

  const pushEntry = (item: ReportEntry, idx: number, showAction: boolean) => {
    const hasLink = opts.includeLinks && Boolean(item.url);
    const prefix = isMd ? '-' : `${idx + 1}.`;
    const idPart = opts.includeId && item.objectID > 0
      ? (isMd && hasLink ? `[#${item.objectID}](${item.url}) ` : `[#${item.objectID}] `)
      : '';
    const actPart = showAction && item.actionLabel ? `${item.actionLabel}${item.objectLabel ? item.objectLabel : ''} ` : '';
    const linkTail = hasLink
      ? (isMd
        ? (opts.includeId && item.objectID > 0 ? '' : ` ([${isEn ? 'link' : '链接'}](${item.url}))`)
        : ` ${item.url}`)
      : '';
    lines.push(`${prefix} ${actPart}${idPart}${item.title}${linkTail}`.trimEnd());
    if (opts.includeComments && item.comment) {
      const compactComment = item.comment.replace(/\s+/g, ' ').slice(0, 120);
      lines.push(isMd ? `  > ${compactComment}` : `   备注：${compactComment}`);
    }
  };

  if (opts.mode === 'daily') {
    for (const group of summary.dailyGroups) {
      lines.push('');
      lines.push(isMd ? `### ${group.date}` : `${group.date}：`);
      group.items.forEach((item, idx) => pushEntry(item, idx, true));
    }
    return lines.join('\n').trim();
  }

  const sections: Array<{ heading: string; items: ReportEntry[]; showAction: boolean }> = [
    {
      heading: isEn ? `Completed Tasks (${summary.completedTasks.length})` : `已完成任务（${summary.completedTasks.length}项）`,
      items: summary.completedTasks,
      showAction: false,
    },
    {
      heading: isEn ? `Resolved / Closed Bugs (${summary.resolvedBugs.length})` : `已解决 / 关闭 Bug（${summary.resolvedBugs.length}个）`,
      items: summary.resolvedBugs,
      showAction: false,
    },
    {
      heading: isEn ? `In Progress / Updated Tasks (${summary.activeTasks.length})` : `推进中 / 新建任务（${summary.activeTasks.length}项）`,
      items: summary.activeTasks,
      showAction: true,
    },
    {
      heading: isEn ? `Stories & Reviews (${summary.stories.length})` : `需求协作与评审（${summary.stories.length}项）`,
      items: summary.stories,
      showAction: true,
    },
    {
      heading: isEn ? `Other R&D Activity (${summary.others.length})` : `其他研发协作（${summary.others.length}项）`,
      items: summary.others,
      showAction: true,
    },
  ];

  for (const sec of sections) {
    if (sec.items.length === 0) continue;
    lines.push('');
    lines.push(isMd ? `### ${sec.heading}` : `${sec.heading}：`);
    sec.items.forEach((item, idx) => pushEntry(item, idx, sec.showAction));
  }

  return lines.join('\n').trim();
}

export const DynamicWorkReportAction: React.FC<DynamicWorkReportActionProps> = ({
  activePeriod,
  currentData,
}) => {
  const { connectionId, locale, status } = useWorkbench();
  const isEn = locale === 'en';

  const [modalOpen, setModalOpen] = useState(false);
  const [loading, setLoading] = useState(false);
  const [reportPeriod, setReportPeriod] = useState<ReportPeriodKey>(toReportPeriod(activePeriod));
  const [mode, setMode] = useState<'grouped' | 'daily'>('grouped');
  const [format, setFormat] = useState<'plain' | 'markdown'>('plain');
  const [includeId, setIncludeId] = useState(true);
  const [includeStats, setIncludeStats] = useState(true);
  const [includeComments, setIncludeComments] = useState(false);
  const [includeLinks, setIncludeLinks] = useState(false);
  const [summary, setSummary] = useState<ReportSummary | null>(null);
  const [draftText, setDraftText] = useState('');
  const [error, setError] = useState('');

  const author = status?.profile?.realname || status?.profile?.account || '';

  const renderText = useCallback(
    (
      nextSummary: ReportSummary,
      overrides?: Partial<Omit<ReportFormatOptions, 'locale'>>,
    ) =>
      formatReport(nextSummary, {
        mode: overrides?.mode ?? mode,
        format: overrides?.format ?? format,
        includeId: overrides?.includeId ?? includeId,
        includeStats: overrides?.includeStats ?? includeStats,
        includeComments: overrides?.includeComments ?? includeComments,
        includeLinks: overrides?.includeLinks ?? includeLinks,
        locale,
      }),
    [mode, format, includeId, includeStats, includeComments, includeLinks, locale],
  );

  const loadPeriodSummary = useCallback(
    async (targetPeriod: ReportPeriodKey, forceFetch = false): Promise<ReportSummary | null> => {
      if (!connectionId) return null;
      setLoading(true);
      setError('');
      try {
        let dyn: MyDynamicsResult | null = null;
        if (!forceFetch && targetPeriod === activePeriod && currentData) {
          dyn = currentData;
        } else {
          dyn = await invokeRPC<MyDynamicsResult>('zentao/my/dynamics', {
            connectionId,
            type: targetPeriod,
            hideLogin: true,
          });
        }
        const nextSummary = summarizeDynamics(dyn, targetPeriod, author, status?.baseUrl);
        setSummary(nextSummary);
        setDraftText(renderText(nextSummary));
        return nextSummary;
      } catch (err) {
        setError(err instanceof Error ? err.message : String(err));
        return null;
      } finally {
        setLoading(false);
      }
    },
    [connectionId, activePeriod, currentData, author, status?.baseUrl, renderText],
  );

  const handleOpenModal = async () => {
    const initial = toReportPeriod(activePeriod);
    setReportPeriod(initial);
    setModalOpen(true);
    await loadPeriodSummary(initial, false);
  };

  const handleQuickCopy = async () => {
    const initial = toReportPeriod(activePeriod);
    setReportPeriod(initial);
    const nextSummary = await loadPeriodSummary(initial, false);
    if (!nextSummary) {
      setModalOpen(true);
      return;
    }
    const count =
      nextSummary.completedTasks.length +
      nextSummary.resolvedBugs.length +
      nextSummary.activeTasks.length +
      nextSummary.stories.length +
      nextSummary.others.length;

    if (count === 0) {
      setModalOpen(true);
      message.info(
        isEn
          ? 'No R&D actions found for this period—opened preview so you can switch periods.'
          : '当前周期暂无研发操作动态，已打开弹窗可切换其他周期',
      );
      return;
    }

    const text = renderText(nextSummary);
    setDraftText(text);
    const ok = await copyText(text);
    const meta = getPeriodMeta(initial);
    if (ok) {
      message.success(
        isEn
          ? `Copied ${meta.titleEn} (${count} items)`
          : `已复制${meta.titleZh}（共 ${count} 条研发记录）`,
      );
    } else {
      setModalOpen(true);
      message.warning(isEn ? 'Auto-copy blocked; please copy manually.' : '自动复制失败，请在预览框内手动复制');
    }
  };

  const handleOptionChange = (overrides: Partial<Omit<ReportFormatOptions, 'locale'>>) => {
    if (overrides.mode !== undefined) setMode(overrides.mode);
    if (overrides.format !== undefined) setFormat(overrides.format);
    if (overrides.includeId !== undefined) setIncludeId(overrides.includeId);
    if (overrides.includeStats !== undefined) setIncludeStats(overrides.includeStats);
    if (overrides.includeComments !== undefined) setIncludeComments(overrides.includeComments);
    if (overrides.includeLinks !== undefined) setIncludeLinks(overrides.includeLinks);
    if (summary) {
      setDraftText(renderText(summary, overrides));
    }
  };

  const handleCopyDraft = async () => {
    const ok = await copyText(draftText);
    if (ok) {
      message.success(isEn ? 'Work report copied to clipboard' : '工作报告已复制到剪贴板');
      setModalOpen(false);
    } else {
      message.warning(isEn ? 'Copy failed; please select and copy manually.' : '复制失败，请手动全选复制');
    }
  };

  return (
    <>
      <Space.Compact>
        <Button
          type="primary"
          icon={<FileTextOutlined />}
          disabled={!connectionId}
          onClick={() => void handleOpenModal()}
        >
          {isEn ? 'Generate Report' : '生成工作报告'}
        </Button>
        <Tooltip title={isEn ? 'Quick copy current period report' : '一键复制当前周期工作报告'}>
          <Button
            icon={<CopyOutlined />}
            loading={loading && !modalOpen}
            disabled={!connectionId}
            aria-label={isEn ? 'Quick copy work report' : '一键复制工作报告'}
            onClick={() => void handleQuickCopy()}
          />
        </Tooltip>
      </Space.Compact>

      <Modal
        open={modalOpen}
        width={780}
        title={isEn ? 'Work Report Generator' : '工作报告生成器（日报 / 周报 / 月报）'}
        onCancel={() => setModalOpen(false)}
        footer={
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', width: '100%' }}>
            <Button
              icon={<ReloadOutlined spin={loading} />}
              loading={loading}
              onClick={() => void loadPeriodSummary(reportPeriod, true)}
            >
              {isEn ? 'Re-fetch' : '重新抓取'}
            </Button>
            <Space size={8}>
              <Button onClick={() => setModalOpen(false)}>
                {isEn ? 'Cancel' : '取消'}
              </Button>
              <Button type="primary" icon={<CopyOutlined />} disabled={loading} onClick={() => void handleCopyDraft()}>
                {isEn ? 'Copy to Clipboard' : '复制到剪贴板'}
              </Button>
            </Space>
          </div>
        }
      >
        <Spin spinning={loading}>
          <Space direction="vertical" size={12} style={{ width: '100%' }}>
            <Segmented<ReportPeriodKey>
              block
              value={reportPeriod}
              onChange={(val) => {
                setReportPeriod(val);
                void loadPeriodSummary(val, false);
              }}
              options={REPORT_PERIODS.map((p) => ({
                value: p.value,
                label: isEn ? p.shortEn : p.shortZh,
              }))}
            />

            {error && <Alert type="error" showIcon message={error} />}

            {summary && summary.recTotal > summary.rawCount && (
              <Alert
                type="info"
                showIcon
                message={
                  isEn
                    ? `ZenTao returned ${summary.rawCount} of ${summary.recTotal} records for this period.`
                    : `禅道当前分页返回了该周期的 ${summary.rawCount} / ${summary.recTotal} 条动态记录，报告已基于已加载记录去重汇总。`
                }
              />
            )}

            <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 12 }}>
              <Segmented<'grouped' | 'daily'>
                size="small"
                value={mode}
                onChange={(v) => handleOptionChange({ mode: v })}
                options={[
                  { value: 'grouped', label: isEn ? 'Grouped Summary' : '智能分类汇总' },
                  { value: 'daily', label: isEn ? 'Daily Timeline' : '按日明细' },
                ]}
              />
              <Segmented<'plain' | 'markdown'>
                size="small"
                value={format}
                onChange={(v) => handleOptionChange({ format: v })}
                options={[
                  { value: 'plain', label: isEn ? 'Plain Text' : '简洁文本' },
                  { value: 'markdown', label: 'Markdown' },
                ]}
              />
              <Checkbox checked={includeId} onChange={(e) => handleOptionChange({ includeId: e.target.checked })}>
                {isEn ? 'IDs' : '包含 ID'}
              </Checkbox>
              <Checkbox checked={includeStats} onChange={(e) => handleOptionChange({ includeStats: e.target.checked })}>
                {isEn ? 'Summary line' : '包含概览'}
              </Checkbox>
              <Checkbox checked={includeComments} onChange={(e) => handleOptionChange({ includeComments: e.target.checked })}>
                {isEn ? 'Comments' : '附带备注'}
              </Checkbox>
              <Checkbox checked={includeLinks} onChange={(e) => handleOptionChange({ includeLinks: e.target.checked })}>
                {isEn ? 'ZenTao links' : '附加禅道链接'}
              </Checkbox>
            </div>

            {summary && (
              <Space size={6} wrap>
                <Tag color="success" style={{ margin: 0 }}>
                  {isEn ? `Tasks Done: ${summary.completedTasks.length}` : `完成任务 ${summary.completedTasks.length}`}
                </Tag>
                <Tag color="processing" style={{ margin: 0 }}>
                  {isEn ? `Tasks Active: ${summary.activeTasks.length}` : `推进任务 ${summary.activeTasks.length}`}
                </Tag>
                <Tag color="error" style={{ margin: 0 }}>
                  {isEn ? `Bugs Resolved: ${summary.resolvedBugs.length}` : `解决 Bug ${summary.resolvedBugs.length}`}
                </Tag>
                <Tag color="warning" style={{ margin: 0 }}>
                  {isEn ? `Stories: ${summary.stories.length}` : `需求协作 ${summary.stories.length}`}
                </Tag>
              </Space>
            )}

            <Input.TextArea
              rows={14}
              value={draftText}
              onChange={(e) => setDraftText(e.target.value)}
              placeholder={isEn ? 'Generated work report...' : '工作报告内容...'}
              style={{ fontFamily: 'ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace', fontSize: 13 }}
            />
          </Space>
        </Spin>
      </Modal>
    </>
  );
};

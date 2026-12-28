import React, { useCallback, useState } from 'react';
import {
  Alert,
  Button,
  Checkbox,
  Input,
  Modal,
  Segmented,
  Space,
  Tooltip,
  message,
} from 'antd';
import {
  CopyOutlined,
  EyeOutlined,
  ReloadOutlined,
} from '@ant-design/icons';
import { copyText, invokeRPC } from '../bridge/dbx';
import { useWorkbench } from '../context/WorkbenchContext';
import type { MyDashboardData, MyDynamicsResult, Task } from '../types/zentao';

interface DailyReportActionProps {
  data: MyDashboardData | null;
}

interface ReportItem {
  id: number;
  title: string;
  consumed?: number;
  time?: string;
  url?: string;
}

interface CollectedReportData {
  date: string;
  author: string;
  completedTasks: ReportItem[];
  resolvedBugs: ReportItem[];
  inProgressTasks: ReportItem[];
  usedFallback: boolean;
}

interface FormatOptions {
  format: 'plain' | 'markdown';
  includeId: boolean;
  includeHours: boolean;
  includeBugs: boolean;
  includeInProgress: boolean;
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

function getLocalToday(): string {
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
}

function formatHours(h?: number): string {
  if (!h || h <= 0) return '';
  return Number.isInteger(h) ? `${h}h` : `${h.toFixed(1)}h`;
}

function formatDailyReport(report: CollectedReportData, opts: FormatOptions): string {
  const isEn = opts.locale === 'en';
  const isMd = opts.format === 'markdown';
  const lines: string[] = [];

  if (isMd) {
    lines.push(
      isEn
        ? `## Daily Report · ${report.date}${report.author ? ` (${report.author})` : ''}`
        : `## 工作日报 · ${report.date}${report.author ? `（${report.author}）` : ''}`,
    );
  } else {
    lines.push(
      isEn
        ? `[Daily Report] ${report.date}${report.author ? ` (${report.author})` : ''}`
        : `【工作日报】${report.date}${report.author ? `（${report.author}）` : ''}`,
    );
  }

  const renderItem = (item: ReportItem, idx: number): string => {
    const hasLink = opts.includeLinks && Boolean(item.url);
    const idPart = opts.includeId && item.id > 0
      ? (isMd && hasLink ? `[#${item.id}](${item.url}) ` : `[#${item.id}] `)
      : '';
    const hoursStr = opts.includeHours ? formatHours(item.consumed) : '';
    const hoursPart = hoursStr
      ? (isEn ? ` (${hoursStr})` : `（消耗 ${hoursStr}）`)
      : '';
    const linkTail = hasLink
      ? (isMd
        ? (opts.includeId && item.id > 0 ? '' : ` ([${isEn ? 'link' : '链接'}](${item.url}))`)
        : ` ${item.url}`)
      : '';
    const prefix = isMd ? '-' : `${idx + 1}.`;
    return `${prefix} ${idPart}${item.title}${hoursPart}${linkTail}`;
  };

  lines.push('');
  if (report.completedTasks.length > 0) {
    const heading = isEn
      ? `Completed Tasks (${report.completedTasks.length})`
      : `今日完成任务（${report.completedTasks.length}项）`;
    lines.push(isMd ? `### ${heading}` : `${heading}：`);
    report.completedTasks.forEach((item, idx) => lines.push(renderItem(item, idx)));
  } else {
    const heading = isEn ? 'Completed Tasks (0)' : '今日完成任务（0项）';
    lines.push(isMd ? `### ${heading}` : `${heading}：`);
    lines.push(isEn ? '- No tasks marked finished today yet.' : '暂无今日标记完成的任务。');
  }

  if (opts.includeBugs && report.resolvedBugs.length > 0) {
    lines.push('');
    const heading = isEn
      ? `Resolved Bugs (${report.resolvedBugs.length})`
      : `今日解决 Bug（${report.resolvedBugs.length}项）`;
    lines.push(isMd ? `### ${heading}` : `${heading}：`);
    report.resolvedBugs.forEach((item, idx) => lines.push(renderItem(item, idx)));
  }

  if (opts.includeInProgress && report.inProgressTasks.length > 0) {
    lines.push('');
    const heading = isEn
      ? `In Progress / Next (${report.inProgressTasks.length})`
      : `进行中 / 明日计划（${report.inProgressTasks.length}项）`;
    lines.push(isMd ? `### ${heading}` : `${heading}：`);
    report.inProgressTasks.forEach((item, idx) => lines.push(renderItem(item, idx)));
  }

  return lines.join('\n').trim();
}

export const DailyReportAction: React.FC<DailyReportActionProps> = ({ data }) => {
  const { connectionId, locale, status } = useWorkbench();
  const isEn = locale === 'en';

  const [loading, setLoading] = useState(false);
  const [modalOpen, setModalOpen] = useState(false);
  const [collected, setCollected] = useState<CollectedReportData | null>(null);
  const [format, setFormat] = useState<'plain' | 'markdown'>('plain');
  const [includeId, setIncludeId] = useState(true);
  const [includeHours, setIncludeHours] = useState(true);
  const [includeBugs, setIncludeBugs] = useState(true);
  const [includeInProgress, setIncludeInProgress] = useState(false);
  const [includeLinks, setIncludeLinks] = useState(false);
  const [draftText, setDraftText] = useState('');

  const buildReport = useCallback(
    (
      nextCollected: CollectedReportData,
      overrides?: Partial<Omit<FormatOptions, 'locale'>>,
    ) => {
      return formatDailyReport(nextCollected, {
        format: overrides?.format ?? format,
        includeId: overrides?.includeId ?? includeId,
        includeHours: overrides?.includeHours ?? includeHours,
        includeBugs: overrides?.includeBugs ?? includeBugs,
        includeInProgress: overrides?.includeInProgress ?? includeInProgress,
        includeLinks: overrides?.includeLinks ?? includeLinks,
        locale,
      });
    },
    [format, includeId, includeHours, includeBugs, includeInProgress, includeLinks, locale],
  );

  const collectTodayReport = useCallback(async (): Promise<CollectedReportData> => {
    const today = getLocalToday();
    const author =
      data?.profile?.realname ||
      data?.profile?.account ||
      status?.profile?.realname ||
      status?.profile?.account ||
      '';

    const assignedTasks = data?.assignedTasks || [];
    const taskById = new Map<number, Task>();
    for (const task of assignedTasks) {
      taskById.set(task.id, task);
    }

    const completedMap = new Map<number, ReportItem>();
    const resolvedBugMap = new Map<number, ReportItem>();
    let usedFallback = false;

    if (connectionId) {
      try {
        const dyn = await invokeRPC<MyDynamicsResult>('zentao/my/dynamics', {
          connectionId,
          type: 'today',
          hideLogin: true,
        });
        for (const group of dyn?.groups || []) {
          for (const item of group.items || []) {
            const objType = (item.objectType || '').toLowerCase();
            const act = (item.action || '').toLowerCase();
            const actLabel = item.actionLabel || '';

            if (
              objType === 'task' &&
              item.objectID > 0 &&
              (act === 'finished' || act === 'finish' || actLabel.includes('完成'))
            ) {
              if (!completedMap.has(item.objectID)) {
                const known = taskById.get(item.objectID);
                completedMap.set(item.objectID, {
                  id: item.objectID,
                  title: (item.objectName || known?.name || `#${item.objectID}`).trim(),
                  consumed: known?.consumed,
                  time: item.time,
                  url: buildZenTaoUrl(status?.baseUrl, 'task', item.objectID, item.objectLink),
                });
              }
            }

            if (
              objType === 'bug' &&
              item.objectID > 0 &&
              (act.includes('resolve') || actLabel.includes('解决'))
            ) {
              if (!resolvedBugMap.has(item.objectID)) {
                resolvedBugMap.set(item.objectID, {
                  id: item.objectID,
                  title: (item.objectName || `#${item.objectID}`).trim(),
                  time: item.time,
                  url: buildZenTaoUrl(status?.baseUrl, 'bug', item.objectID, item.objectLink),
                });
              }
            }
          }
        }
      } catch {
        usedFallback = true;
      }
    } else {
      usedFallback = true;
    }

    // Merge tasks assigned to me whose finishedDate matches today.
    for (const task of assignedTasks) {
      const st = (task.status || '').toLowerCase();
      if (['done', 'closed'].includes(st) && (task.finishedDate || '').startsWith(today)) {
        if (!completedMap.has(task.id)) {
          completedMap.set(task.id, {
            id: task.id,
            title: task.name,
            consumed: task.consumed,
            url: buildZenTaoUrl(status?.baseUrl, 'task', task.id),
          });
        }
      }
    }

    const doingTasks = assignedTasks.filter((t) => (t.status || '').toLowerCase() === 'doing');
    const candidateNext =
      doingTasks.length > 0
        ? doingTasks
        : assignedTasks.filter((t) => (t.status || '').toLowerCase() === 'wait');

    const inProgressTasks: ReportItem[] = candidateNext.slice(0, 8).map((t) => ({
      id: t.id,
      title: t.name,
      consumed: t.consumed,
      url: buildZenTaoUrl(status?.baseUrl, 'task', t.id),
    }));

    const completedTasks = Array.from(completedMap.values()).sort((a, b) => b.id - a.id);
    const resolvedBugs = Array.from(resolvedBugMap.values()).sort((a, b) => b.id - a.id);

    return {
      date: today,
      author,
      completedTasks,
      resolvedBugs,
      inProgressTasks,
      usedFallback,
    };
  }, [connectionId, data, status?.profile, status?.baseUrl]);

  const handleQuickCopy = async () => {
    setLoading(true);
    try {
      const report = await collectTodayReport();
      setCollected(report);
      const hasCompleted = report.completedTasks.length > 0 || report.resolvedBugs.length > 0;
      if (!hasCompleted) {
        const autoIncludeNext = report.inProgressTasks.length > 0;
        setIncludeInProgress(autoIncludeNext);
        setDraftText(
          formatDailyReport(report, {
            format,
            includeId,
            includeHours,
            includeBugs,
            includeInProgress: autoIncludeNext,
            includeLinks,
            locale,
          }),
        );
        setModalOpen(true);
        message.info(
          isEn
            ? 'No completed tasks found today—opened preview so you can customize or edit.'
            : '暂未查询到今日已完成的任务，已打开预览框供补充或编辑',
        );
        return;
      }

      const text = buildReport(report);
      setDraftText(text);
      const ok = await copyText(text);
      if (ok) {
        const parts: string[] = [];
        if (report.completedTasks.length > 0) {
          parts.push(
            isEn
              ? `${report.completedTasks.length} completed tasks`
              : `${report.completedTasks.length} 项任务`,
          );
        }
        if (includeBugs && report.resolvedBugs.length > 0) {
          parts.push(
            isEn
              ? `${report.resolvedBugs.length} resolved bugs`
              : `${report.resolvedBugs.length} 个 Bug`,
          );
        }
        message.success(
          isEn
            ? `Daily report copied (${parts.join(', ')})`
            : `已复制今日日报（共整合 ${parts.join('、')}）`,
        );
      } else {
        setModalOpen(true);
        message.warning(isEn ? 'Clipboard blocked; please copy manually.' : '自动复制失败，请在预览框内手动复制');
      }
    } finally {
      setLoading(false);
    }
  };

  const handleOpenPreview = async () => {
    setModalOpen(true);
    setLoading(true);
    try {
      const report = await collectTodayReport();
      setCollected(report);
      setDraftText(buildReport(report));
    } finally {
      setLoading(false);
    }
  };

  const applyOptionChange = (overrides: Partial<Omit<FormatOptions, 'locale'>>) => {
    if (overrides.format !== undefined) setFormat(overrides.format);
    if (overrides.includeId !== undefined) setIncludeId(overrides.includeId);
    if (overrides.includeHours !== undefined) setIncludeHours(overrides.includeHours);
    if (overrides.includeBugs !== undefined) setIncludeBugs(overrides.includeBugs);
    if (overrides.includeInProgress !== undefined) setIncludeInProgress(overrides.includeInProgress);
    if (overrides.includeLinks !== undefined) setIncludeLinks(overrides.includeLinks);
    if (collected) {
      setDraftText(buildReport(collected, overrides));
    }
  };

  const handleCopyDraft = async () => {
    const ok = await copyText(draftText);
    if (ok) {
      message.success(isEn ? 'Copied to clipboard' : '日报内容已复制到剪贴板');
      setModalOpen(false);
    } else {
      message.warning(isEn ? 'Copy failed; please select and copy manually.' : '复制失败，请手动全选复制');
    }
  };

  return (
    <>
      <Space.Compact>
        <Button
          icon={<CopyOutlined />}
          loading={loading && !modalOpen}
          disabled={!connectionId}
          onClick={() => void handleQuickCopy()}
        >
          {isEn ? 'Copy Daily Report' : '一键复制日报'}
        </Button>
        <Tooltip title={isEn ? 'Preview & customize format' : '预览与自定义日报格式'}>
          <Button
            icon={<EyeOutlined />}
            disabled={!connectionId}
            aria-label={isEn ? 'Preview daily report' : '预览日报'}
            onClick={() => void handleOpenPreview()}
          />
        </Tooltip>
      </Space.Compact>

      <Modal
        open={modalOpen}
        width={620}
        title={isEn ? "Today's Daily Report" : '今日工作日报预览'}
        onCancel={() => setModalOpen(false)}
        footer={
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', width: '100%' }}>
            <Button
              icon={<ReloadOutlined spin={loading} />}
              loading={loading}
              onClick={() => void handleOpenPreview()}
            >
              {isEn ? 'Refresh' : '重新抓取'}
            </Button>
            <Space size={8}>
              <Button onClick={() => setModalOpen(false)}>
                {isEn ? 'Cancel' : '取消'}
              </Button>
              <Button type="primary" icon={<CopyOutlined />} onClick={() => void handleCopyDraft()}>
                {isEn ? 'Copy to Clipboard' : '复制到剪贴板'}
              </Button>
            </Space>
          </div>
        }
      >
        <Space direction="vertical" size={12} style={{ width: '100%' }}>
          {collected?.usedFallback && (
            <Alert
              type="warning"
              showIcon
              message={
                isEn
                  ? 'Could not fetch today dynamics; showing assigned tasks finished today only.'
                  : '暂时无法拉取今日动态接口，仅基于当前指派列表中今日完成的任务汇总。'
              }
            />
          )}

          <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 12 }}>
            <Segmented<'plain' | 'markdown'>
              size="small"
              value={format}
              onChange={(v) => applyOptionChange({ format: v })}
              options={[
                { value: 'plain', label: isEn ? 'Plain Text' : '简洁文本' },
                { value: 'markdown', label: 'Markdown' },
              ]}
            />
            <Checkbox
              checked={includeId}
              onChange={(e) => applyOptionChange({ includeId: e.target.checked })}
            >
              {isEn ? 'Include ID' : '包含 ID'}
            </Checkbox>
            <Checkbox
              checked={includeHours}
              onChange={(e) => applyOptionChange({ includeHours: e.target.checked })}
            >
              {isEn ? 'Include hours' : '包含工时'}
            </Checkbox>
            <Checkbox
              checked={includeBugs}
              onChange={(e) => applyOptionChange({ includeBugs: e.target.checked })}
            >
              {isEn ? 'Resolved bugs' : '包含今日解决 Bug'}
            </Checkbox>
            <Checkbox
              checked={includeInProgress}
              onChange={(e) => applyOptionChange({ includeInProgress: e.target.checked })}
            >
              {isEn ? 'In-progress / Next' : '附带进行中任务'}
            </Checkbox>
            <Checkbox
              checked={includeLinks}
              onChange={(e) => applyOptionChange({ includeLinks: e.target.checked })}
            >
              {isEn ? 'Include ZenTao links' : '附加禅道链接'}
            </Checkbox>
          </div>

          <Input.TextArea
            rows={11}
            value={draftText}
            onChange={(e) => setDraftText(e.target.value)}
            placeholder={isEn ? 'Daily report content...' : '日报内容...'}
            style={{ fontFamily: 'ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace', fontSize: 13 }}
          />
        </Space>
      </Modal>
    </>
  );
};

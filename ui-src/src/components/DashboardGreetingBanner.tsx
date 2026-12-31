import React, { useEffect, useMemo, useState } from 'react';
import { Button, Flex, Space, Tag, Tooltip, Typography } from 'antd';
import {
  CheckCircleOutlined,
  ClockCircleOutlined,
  CoffeeOutlined,
  RestOutlined,
  SmileOutlined,
  SyncOutlined,
} from '@ant-design/icons';
import { useWorkbench } from '../context/WorkbenchContext';
import type { MyDashboardData } from '../types/zentao';
import { AnimatedNumber } from './AnimatedNumber';
import { formatUserRole } from '../utils/zentaoEnums';

interface DashboardGreetingBannerProps {
  data: MyDashboardData | null;
  extra?: React.ReactNode;
  autoRefresh?: boolean;
  onToggleAutoRefresh?: () => void;
  refreshing?: boolean;
  lastUpdatedAt?: number | null;
}

interface GreetingSlot {
  id: string;
  greetingZh: string;
  greetingEn: string;
  badgeZh: string;
  badgeEn: string;
  badgeColor: string;
  icon: 'coffee' | 'clock' | 'check' | 'rest' | 'smile';
  tipsZh: string[];
  tipsEn: string[];
}

function getGreetingSlot(date: Date): GreetingSlot {
  const minutes = date.getHours() * 60 + date.getMinutes();

  if (minutes >= 5 * 60 && minutes < 8 * 60 + 30) {
    return {
      id: 'early-morning',
      greetingZh: '早安',
      greetingEn: 'Good morning',
      badgeZh: '晨间唤醒 · 打卡',
      badgeEn: 'Morning · Check-in',
      badgeColor: 'cyan',
      icon: 'coffee',
      tipsZh: [
        '新的一天开始啦，记得上班打卡，先喝杯温水唤醒身体。',
        '晨光刚好，泡杯热茶或现磨咖啡，理清今天的头等任务。',
        '早起状态最清爽，别忘打卡并检查一下今日待办清单。',
      ],
      tipsEn: [
        'Fresh day ahead! Remember to clock in and start with warm water.',
        'Brew a cup of coffee or tea and pick your top priorities for today.',
        'Clear mind in the morning—check in and review your todo list.',
      ],
    };
  }
  if (minutes >= 8 * 60 + 30 && minutes < 10 * 60) {
    return {
      id: 'morning-start',
      greetingZh: '上午好',
      greetingEn: 'Good morning',
      badgeZh: '上班打卡 · 冲刺',
      badgeEn: 'Clock-in · Focus',
      badgeColor: 'blue',
      icon: 'clock',
      tipsZh: [
        '开工前确认一下上班打卡成功了吗？先来杯咖啡或清茶提提神。',
        '上午精力最充沛，优先攻克高优先级任务吧！',
        '喝口水打开任务列表，把今天要完成的事项排个先后顺序。',
      ],
      tipsEn: [
        'Double-check your clock-in! Grab a coffee or tea to kick off.',
        'Morning energy is peak—tackle your highest-priority tasks first.',
        'Have some water and line up the tasks you want to finish today.',
      ],
    };
  }
  if (minutes >= 10 * 60 && minutes < 11 * 60 + 30) {
    return {
      id: 'late-morning',
      greetingZh: '上午好',
      greetingEn: 'Good morning',
      badgeZh: '补水 · 活动肩颈',
      badgeEn: 'Hydrate · Stretch',
      badgeColor: 'processing',
      icon: 'coffee',
      tipsZh: [
        '专注一小时了，起来喝杯水、活动下肩颈，顺便眺望一下远处。',
        '稳步推进中，完成子项后记得及时更新任务状态哦。',
        '来一杯温水或淡茶，保持好节奏比赶进度更重要。',
      ],
      tipsEn: [
        'Take a quick water break, stretch your shoulders, and rest your eyes.',
        'Great momentum—remember to update task status as you wrap items.',
        'A cup of water or light tea keeps your focus steady.',
      ],
    };
  }
  if (minutes >= 11 * 60 + 30 && minutes < 13 * 60 + 30) {
    return {
      id: 'noon',
      greetingZh: '中午好',
      greetingEn: 'Good afternoon',
      badgeZh: '午餐 · 午休',
      badgeEn: 'Lunch · Nap',
      badgeColor: 'gold',
      icon: 'rest',
      tipsZh: [
        '饭点到啦，记得按时吃午饭，别饿着肚子写代码。',
        '吃饱后小憩 20 分钟，下午处理任务更有精神。',
        '先把手头的事暂存一下，喝口温水、好好休息一会儿吧。',
      ],
      tipsEn: [
        'Lunchtime! Take a real break and enjoy a proper meal.',
        'A 20-minute nap after lunch works wonders for afternoon focus.',
        'Save your progress, sip some water, and recharge for a bit.',
      ],
    };
  }
  if (minutes >= 13 * 60 + 30 && minutes < 15 * 60 + 30) {
    return {
      id: 'early-afternoon',
      greetingZh: '下午好',
      greetingEn: 'Good afternoon',
      badgeZh: '咖啡 · 茶 · 专注',
      badgeEn: 'Coffee · Tea · Focus',
      badgeColor: 'orange',
      icon: 'coffee',
      tipsZh: [
        '午后容易犯困，来杯冰美式或热茶提提神，继续推进核心任务。',
        '先挑一个容易收尾的任务热热身，快速找回进入状态的手感。',
        '喝杯水伸个懒腰，把待办和指派给我的任务再过一遍吧。',
      ],
      tipsEn: [
        'Post-lunch slump? A coffee or cup of tea will wake you right up.',
        'Knock out one quick task to ease back into deep focus.',
        'Sip some water and glance through your assigned tasks.',
      ],
    };
  }
  if (minutes >= 15 * 60 + 30 && minutes < 17 * 60 + 30) {
    return {
      id: 'tea-time',
      greetingZh: '下午好',
      greetingEn: 'Good afternoon',
      badgeZh: '下午茶 · 收尾冲刺',
      badgeEn: 'Tea Break · Finish Up',
      badgeColor: 'blue',
      icon: 'check',
      tipsZh: [
        '下午茶时间到，喝杯水、茶或咖啡歇 5 分钟，再冲刺完成今日任务。',
        '快接近下班了，可以顺手把已完成的任务点完成并登记工时啦。',
        '别一直盯着屏幕，眨眨眼、喝口水，保持好状态完成最后一段。',
      ],
      tipsEn: [
        'Tea time! Grab water, tea, or coffee for 5 minutes before finishing up.',
        'Start wrapping up completed tasks and logging your workhours.',
        'Blink, hydrate, and cruise through the final stretch of the day.',
      ],
    };
  }
  if (minutes >= 17 * 60 + 30 && minutes < 19 * 60 + 30) {
    return {
      id: 'evening',
      greetingZh: '傍晚好',
      greetingEn: 'Good evening',
      badgeZh: '下班打卡 · 工时同步',
      badgeEn: 'Clock-out · Log Hours',
      badgeColor: 'volcano',
      icon: 'clock',
      tipsZh: [
        '辛苦一天啦！收尾已完成任务、同步工时，千万别忘了下班打卡。',
        '今天进度不错，记得打卡再回家，晚饭好好犒劳自己。',
        '喝口温水，把未完成事项留给明天，准时下班打卡也很重要。',
      ],
      tipsEn: [
        'Great work today! Sync your workhours and remember to clock out.',
        'Wrap up your done tasks, punch out, and enjoy a good dinner.',
        'Sip some water and leave the rest for tomorrow—time to wind down.',
      ],
    };
  }
  if (minutes >= 19 * 60 + 30 && minutes < 22 * 60) {
    return {
      id: 'night',
      greetingZh: '晚上好',
      greetingEn: 'Good evening',
      badgeZh: '该放松休息了',
      badgeEn: 'Time to Unwind',
      badgeColor: 'purple',
      icon: 'smile',
      tipsZh: [
        '晚上好，如果还在忙碌记得确认下班打卡，喝杯温水早点休息。',
        '放下工作节奏，泡杯花茶或热水，留点时间给生活和家人。',
        '已经够努力啦，收个尾就准备放松吧，保护眼睛和肩颈。',
      ],
      tipsEn: [
        'Still around? Make sure you clocked out, drink warm water, and rest.',
        'Slow down with a warm tea and enjoy your evening off screen.',
        'You have done plenty today—give your eyes and mind a break.',
      ],
    };
  }
  return {
    id: 'late-night',
    greetingZh: '夜深了',
    greetingEn: 'It is late',
    badgeZh: '早点休息 · 护眼',
    badgeEn: 'Rest · Sleep Well',
    badgeColor: 'magenta',
    icon: 'rest',
    tipsZh: [
      '夜深了，该休息了！明天又是元气满满的一天，早点睡吧。',
      '熬夜最伤身体，记得保存进度、喝口温水，尽快上床休息。',
      '任务明天可以继续做，身体和睡眠才是第一位，晚安。',
    ],
    tipsEn: [
      'It is late—time to rest! Tomorrow is a fresh day, get some sleep.',
      'Late nights take a toll. Save your work, sip water, and turn in.',
      'Tasks can wait until morning. Your health comes first—good night.',
    ],
  };
}

function renderSlotIcon(kind: GreetingSlot['icon']): React.ReactNode {
  switch (kind) {
    case 'coffee':
      return <CoffeeOutlined />;
    case 'clock':
      return <ClockCircleOutlined />;
    case 'check':
      return <CheckCircleOutlined />;
    case 'rest':
      return <RestOutlined />;
    default:
      return <SmileOutlined />;
  }
}

function isValidDateString(v?: string): boolean {
  return Boolean(v && /^\d{4}-\d{2}-\d{2}/.test(v) && !v.startsWith('0000'));
}

export const DashboardGreetingBanner: React.FC<DashboardGreetingBannerProps> = ({
  data,
  extra,
  autoRefresh = true,
  onToggleAutoRefresh,
  refreshing = false,
  lastUpdatedAt,
}) => {
  const { locale, status } = useWorkbench();
  const isEn = locale === 'en';
  const [now, setNow] = useState(() => new Date());
  const [tipOffset, setTipOffset] = useState(0);

  const lastUpdatedText = useMemo(() => {
    if (!lastUpdatedAt) return '';
    const d = new Date(lastUpdatedAt);
    if (Number.isNaN(d.getTime())) return '';
    const hh = String(d.getHours()).padStart(2, '0');
    const mm = String(d.getMinutes()).padStart(2, '0');
    const ss = String(d.getSeconds()).padStart(2, '0');
    return `${hh}:${mm}:${ss}`;
  }, [lastUpdatedAt]);

  useEffect(() => {
    const timer = window.setInterval(() => {
      setNow(new Date());
    }, 60_000);
    return () => window.clearInterval(timer);
  }, []);

  const slot = useMemo(() => getGreetingSlot(now), [now]);
  const tips = isEn ? slot.tipsEn : slot.tipsZh;
  const activeTipIndex = (Math.floor(now.getMinutes() / 20) + tipOffset) % tips.length;
  const activeTip = tips[activeTipIndex];

  const profile = data?.profile || status?.profile;
  const displayName = profile?.realname || profile?.account || '';
  const greetingLine = displayName
    ? `${isEn ? slot.greetingEn : slot.greetingZh}，${displayName}`
    : (isEn ? slot.greetingEn : slot.greetingZh);

  const timeText = useMemo(() => {
    const hh = String(now.getHours()).padStart(2, '0');
    const mm = String(now.getMinutes()).padStart(2, '0');
    if (isEn) {
      const dateStr = now.toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric' });
      return `${dateStr} · ${hh}:${mm}`;
    }
    const weekdays = ['周日', '周一', '周二', '周三', '周四', '周五', '周六'];
    return `${now.getMonth() + 1}月${now.getDate()}日 ${weekdays[now.getDay()]} · ${hh}:${mm}`;
  }, [now, isEn]);

  const workload = useMemo(() => {
    const tasks = data?.assignedTasks || [];
    const today = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
    let openCount = 0;
    let dueCount = 0;
    for (const item of tasks) {
      const st = (item.status || '').toLowerCase();
      if (['done', 'closed', 'cancel'].includes(st)) continue;
      openCount += 1;
      if (isValidDateString(item.deadline) && (item.deadline as string).slice(0, 10) <= today) {
        dueCount += 1;
      }
    }
    return { total: tasks.length, openCount, dueCount };
  }, [data?.assignedTasks, now]);

  return (
    <div className="zt-greeting-banner">
      <Flex align="center" justify="space-between" gap={20} wrap="wrap">
        <div style={{ minWidth: 260, flex: 1, display: 'flex', flexDirection: 'column', gap: 10 }}>
          <Flex align="center" gap={10} wrap="wrap">
            <Typography.Text
              className="tabular-nums mono-text"
              style={{ fontSize: 12.5, color: 'var(--zt-text-tertiary)' }}
            >
              {timeText}
            </Typography.Text>
            <Tag
              color={slot.badgeColor}
              icon={renderSlotIcon(slot.icon)}
              style={{ margin: 0, borderRadius: 999, paddingInline: 10 }}
            >
              {isEn ? slot.badgeEn : slot.badgeZh}
            </Tag>
            {profile?.account && (
              <Typography.Text className="mono-text" style={{ fontSize: 12, color: 'var(--zt-text-tertiary)' }}>
                @{profile.account}{profile.role ? ` · ${formatUserRole(profile.role, locale)}` : ''}
              </Typography.Text>
            )}
            {onToggleAutoRefresh && (
              <Tooltip
                title={
                  autoRefresh
                    ? (isEn ? 'Auto-refresh every 60s in background. Click to pause.' : '每 60 秒后台静默刷新，点击暂停')
                    : (isEn ? 'Auto-refresh paused. Click to resume (60s).' : '后台自动刷新已暂停，点击开启（60s）')
                }
              >
                <button
                  type="button"
                  onClick={onToggleAutoRefresh}
                  aria-pressed={autoRefresh}
                  className={`zt-auto-refresh-pill ${autoRefresh ? 'zt-auto-refresh-pill--active' : 'zt-auto-refresh-pill--paused'}`}
                >
                  <SyncOutlined spin={Boolean(refreshing)} style={{ fontSize: 11 }} />
                  <span className="tabular-nums">
                    {autoRefresh
                      ? (isEn ? 'Auto 60s' : '60s 自动刷新')
                      : (isEn ? 'Auto off' : '自动刷新已暂停')}
                    {lastUpdatedText ? ` · ${lastUpdatedText}` : ''}
                  </span>
                </button>
              </Tooltip>
            )}
          </Flex>

          <h1 className="zt-hero-title">
            {greetingLine}
          </h1>

          <Flex align="center" gap={12} wrap="wrap">
            <Flex align="center" gap={6}>
              <Typography.Text style={{ fontSize: 14, lineHeight: 1.6, color: 'var(--zt-text-secondary)' }}>
                {activeTip}
              </Typography.Text>
              <Tooltip title={isEn ? 'Next tip' : '换一条提醒'}>
                <Button
                  type="text"
                  size="small"
                  icon={<SyncOutlined style={{ fontSize: 12 }} />}
                  onClick={() => setTipOffset((n) => n + 1)}
                  style={{ width: 24, height: 24, minWidth: 24, color: 'var(--zt-text-tertiary)' }}
                />
              </Tooltip>
            </Flex>

            {data && workload.total > 0 && (
              <Space size={8} wrap>
                {workload.openCount > 0 && (
                  <Tag color="blue" style={{ margin: 0, fontSize: 12, borderRadius: 999, paddingInline: 10 }}>
                    {isEn ? (
                      <>
                        <AnimatedNumber value={workload.openCount} duration={460} bounceOnChange={false} /> open tasks
                      </>
                    ) : (
                      <>
                        待完成任务 <AnimatedNumber value={workload.openCount} duration={460} bounceOnChange={false} /> 项
                      </>
                    )}
                  </Tag>
                )}
                {workload.dueCount > 0 && (
                  <Tag color="error" style={{ margin: 0, fontSize: 12, borderRadius: 999, paddingInline: 10 }}>
                    {isEn
                      ? `${workload.dueCount} due today/overdue`
                      : `今日到期/已逾期 ${workload.dueCount} 项`}
                  </Tag>
                )}
                {workload.openCount === 0 && (
                  <Tag color="success" icon={<CheckCircleOutlined />} style={{ margin: 0, fontSize: 12, borderRadius: 999, paddingInline: 10 }}>
                    {isEn ? 'All listed tasks completed!' : '当前列表任务已全部完成！'}
                  </Tag>
                )}
              </Space>
            )}
          </Flex>
        </div>

        {extra && <div style={{ flexShrink: 0, paddingTop: 4 }}>{extra}</div>}
      </Flex>
    </div>
  );
};

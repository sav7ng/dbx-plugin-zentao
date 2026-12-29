import React, { useState } from 'react';
import { Alert, Badge, Button, Card, Descriptions, Input, Space, Table, Tag, Typography, message } from 'antd';
import { ReloadOutlined } from '@ant-design/icons';
import { PageHeader } from '../components/PageHeader';
import { compareRank, compareText } from '../utils/sort';
import { formatMcpAccess, formatMcpToolset } from '../utils/zentaoEnums';
import { useWorkbench } from '../context/WorkbenchContext';

const ACCESS_RANK: Record<string, number> = { read: 1, write: 2, full: 3 };

interface McpToolRow {
  toolset: string;
  name: string;
  access: 'read' | 'write' | 'full';
  descZh: string;
  descEn: string;
}

const MCP_TOOLS: McpToolRow[] = [
  { toolset: 'my', name: 'my_profile', access: 'read', descZh: '当前登录用户信息及可见范围', descEn: 'Current user profile & scope' },
  { toolset: 'my', name: 'my_dashboard', access: 'read', descZh: '我的地盘统计与列表汇总', descEn: 'My Dashboard summary' },
  { toolset: 'my', name: 'my_assigned_items', access: 'read', descZh: '指派给我的任务/Bug/需求（支持状态与关键字筛选）', descEn: 'Assigned tasks/bugs/stories with optional status/keyword filters' },
  { toolset: 'my', name: 'my_dynamics', access: 'read', descZh: '按日期分组的个人动态时间线（适合写日报/周报）', descEn: 'Personal activity timeline grouped by date' },
  { toolset: 'my', name: 'generate_work_report', access: 'read', descZh: '一键生成日报/昨日/周报/上周/月报/上月工作报告（含去重汇总、工时与 RenderedText）', descEn: 'Generate daily/weekly/monthly work report with stats & rendered text' },
  { toolset: 'my', name: 'list_todos', access: 'read', descZh: '查询我的待办列表', descEn: 'List personal todos' },
  { toolset: 'my', name: 'create_todo', access: 'write', descZh: '创建待办事项', descEn: 'Create a todo' },
  { toolset: 'my', name: 'update_todo', access: 'write', descZh: '编辑待办事项', descEn: 'Update a todo' },
  { toolset: 'my', name: 'transition_todo', access: 'write', descZh: '流转待办状态/指派', descEn: 'Transition or assign todo' },
  { toolset: 'my', name: 'delete_todo', access: 'full', descZh: '删除待办（高危）', descEn: 'Delete a todo' },
  { toolset: 'my', name: 'get_unread_message_count', access: 'read', descZh: '轻量查询未读站内消息数量', descEn: 'Lightweight poll for unread message count' },
  { toolset: 'my', name: 'list_messages', access: 'read', descZh: '查询站内未读/全部消息（按日期分组并解析对象引用）', descEn: 'List unread or all ZenTao messages grouped by date' },
  { toolset: 'my', name: 'mark_messages_read', access: 'write', descZh: '标记单条/全部消息为已读，或标记单条为未读', descEn: 'Mark one/all messages read or one unread' },
  { toolset: 'my', name: 'delete_messages', access: 'full', descZh: '删除单条/已读/全部站内消息（高危）', descEn: 'Delete one, all read, or all messages' },
  { toolset: 'products', name: 'list_products', access: 'read', descZh: '列出可见产品', descEn: 'List products' },
  { toolset: 'products', name: 'list_product_plans', access: 'read', descZh: '列出产品计划', descEn: 'List product plans' },
  { toolset: 'products', name: 'list_stories', access: 'read', descZh: '查询需求列表', descEn: 'List stories' },
  { toolset: 'products', name: 'get_story', access: 'read', descZh: '获取需求详情与历史', descEn: 'Get story detail & history' },
  { toolset: 'products', name: 'create_story', access: 'write', descZh: '创建需求', descEn: 'Create a story' },
  { toolset: 'products', name: 'update_story', access: 'write', descZh: '编辑/变更需求', descEn: 'Update/change a story' },
  { toolset: 'products', name: 'transition_story', access: 'write', descZh: '评审/指派/关闭/激活/备注需求', descEn: 'Transition or comment story' },
  { toolset: 'products', name: 'delete_story', access: 'full', descZh: '删除需求（高危）', descEn: 'Delete a story' },
  { toolset: 'projects', name: 'list_projects', access: 'read', descZh: '列出可见项目', descEn: 'List projects' },
  { toolset: 'projects', name: 'list_executions', access: 'read', descZh: '列出项目执行/迭代', descEn: 'List executions' },
  { toolset: 'projects', name: 'get_execution', access: 'read', descZh: '获取执行详情与工时', descEn: 'Get execution detail' },
  { toolset: 'tasks', name: 'list_tasks', access: 'read', descZh: '查询任务列表', descEn: 'List tasks' },
  { toolset: 'tasks', name: 'get_task', access: 'read', descZh: '获取任务详情、工时与历史', descEn: 'Get task detail & efforts' },
  { toolset: 'tasks', name: 'create_task', access: 'write', descZh: '创建任务', descEn: 'Create a task' },
  { toolset: 'tasks', name: 'update_task', access: 'write', descZh: '编辑任务', descEn: 'Update a task' },
  { toolset: 'tasks', name: 'transition_task', access: 'write', descZh: '开始/暂停/继续/完成/关闭/激活/取消/指派任务', descEn: 'Transition or comment task' },
  { toolset: 'tasks', name: 'record_task_workhour', access: 'write', descZh: '登记任务工时（recordWorkhour）', descEn: 'Log task workhours' },
  { toolset: 'tasks', name: 'delete_task', access: 'full', descZh: '删除任务（高危）', descEn: 'Delete a task' },
  { toolset: 'bugs', name: 'list_bugs', access: 'read', descZh: '查询 Bug 列表', descEn: 'List bugs' },
  { toolset: 'bugs', name: 'get_bug', access: 'read', descZh: '获取 Bug 详情与历史', descEn: 'Get bug detail & history' },
  { toolset: 'bugs', name: 'create_bug', access: 'write', descZh: '创建 Bug', descEn: 'Create a bug' },
  { toolset: 'bugs', name: 'update_bug', access: 'write', descZh: '编辑 Bug', descEn: 'Update a bug' },
  { toolset: 'bugs', name: 'transition_bug', access: 'write', descZh: '确认/指派/解决/关闭/激活/备注 Bug', descEn: 'Transition or comment bug' },
  { toolset: 'bugs', name: 'delete_bug', access: 'full', descZh: '删除 Bug（高危）', descEn: 'Delete a bug' },
  { toolset: 'users', name: 'list_users', access: 'read', descZh: '查询团队用户目录', descEn: 'List users' },
  { toolset: 'users', name: 'list_builds', access: 'read', descZh: '查询项目/执行版本列表', descEn: 'List builds' },
];

export const ConnectionMcpPage: React.FC = () => {
  const { locale, t, status, statusError, relogin } = useWorkbench();
  const [keyword, setKeyword] = useState('');
  const [reloading, setReloading] = useState(false);

  const handleRelogin = async () => {
    setReloading(true);
    try {
      await relogin();
      message.success(locale === 'en' ? 'Session refreshed' : '双通道会话已刷新');
    } catch (err) {
      message.error(err instanceof Error ? err.message : String(err));
    } finally {
      setReloading(false);
    }
  };

  const filtered = MCP_TOOLS.filter((item) => {
    const q = keyword.trim().toLowerCase();
    if (!q) return true;
    return (
      item.name.toLowerCase().includes(q) ||
      item.toolset.toLowerCase().includes(q) ||
      formatMcpToolset(item.toolset, locale).toLowerCase().includes(q) ||
      item.descZh.toLowerCase().includes(q) ||
      item.descEn.toLowerCase().includes(q)
    );
  });

  return (
    <Space direction="vertical" size={16} style={{ width: '100%' }}>
      <PageHeader
        title={t.navMcp}
        extra={
          <Button icon={<ReloadOutlined spin={reloading} />} onClick={() => void handleRelogin()}>
            {t.relogin}
          </Button>
        }
      />

      {statusError && <Alert type="error" showIcon message={statusError} />}

      <Card bordered title={locale === 'en' ? 'Dual-API Channel Diagnostics' : '双通道连接诊断'}>
        <Descriptions bordered size="small" column={2}>
          <Descriptions.Item label={locale === 'en' ? 'ZenTao Base URL' : '禅道地址'}>
            <span className="mono-text">{status?.baseUrl || '-'}</span>
          </Descriptions.Item>
          <Descriptions.Item label={locale === 'en' ? 'Authenticated User' : '当前用户'}>
            {status?.profile ? `${status.profile.realname || status.profile.account} (@${status.profile.account})` : '-'}
          </Descriptions.Item>
          <Descriptions.Item label="RESTful API v1 (/api.php/v1)">
            <Badge
              status={status?.restApiAvailable ? 'success' : 'error'}
              text={
                status?.restApiAvailable
                  ? (locale === 'en' ? 'OK' : '正常')
                  : (status?.restApiError || (locale === 'en' ? 'Unavailable' : '不可用'))
              }
            />
          </Descriptions.Item>
          <Descriptions.Item label={locale === 'en' ? 'Built-in JSON (/index.php?t=json)' : '内置页面 JSON 通道'}>
            <Badge
              status={status?.pageApiAvailable ? 'success' : 'warning'}
              text={
                status?.pageApiAvailable
                  ? (locale === 'en' ? 'OK' : '正常')
                  : (status?.pageApiError || (locale === 'en' ? 'Degraded' : '已降级'))
              }
            />
          </Descriptions.Item>
        </Descriptions>
      </Card>

      <Card
        bordered
        title={locale === 'en' ? 'Exposed DBX MCP Tools (40)' : 'DBX MCP 暴露工具清单（共 40 个）'}
        extra={<Input.Search allowClear style={{ width: 240 }} placeholder={t.search} onChange={(e) => setKeyword(e.target.value)} />}
      >
        <Alert
          type="info"
          showIcon
          style={{ marginBottom: 14 }}
          message={
            locale === 'en'
              ? 'External AI clients access these tools as dbx_zentao__<tool_name>. Recommended flows: call generate_work_report for daily/weekly/monthly reports, get_unread_message_count + list_messages for notifications, and my_assigned_items + transition_task for closing/finishing tasks.'
              : '外部 AI（Claude Code / Cursor 等）接入 DBX MCP 后将以 dbx_zentao__<工具名> 调用。常用联动：generate_work_report（日报/周报/月报）、get_unread_message_count + list_messages（消息巡检）、my_assigned_items + transition_task / record_task_workhour（任务推进与工时）。'
          }
        />
        <Table<McpToolRow>
          rowKey="name"
          size="middle"
          dataSource={filtered}
          pagination={{ pageSize: 20 }}
          columns={[
            {
              title: locale === 'en' ? 'Toolset' : '工具集',
              dataIndex: 'toolset',
              width: 118,
              sorter: (a, b) => compareText(formatMcpToolset(a.toolset, locale), formatMcpToolset(b.toolset, locale)),
              render: (v) => <Tag>{formatMcpToolset(v, locale)}</Tag>,
            },
            {
              title: locale === 'en' ? 'External MCP Tool Name' : '外部 MCP 工具名',
              dataIndex: 'name',
              width: 288,
              sorter: (a, b) => compareText(a.name, b.name),
              render: (v) => <Typography.Text code className="mono-text">{`dbx_zentao__${v}`}</Typography.Text>,
            },
            {
              title: locale === 'en' ? 'Access' : '权限级别',
              dataIndex: 'access',
              width: 108,
              sorter: (a, b) => compareRank(ACCESS_RANK)(a.access, b.access),
              render: (v: McpToolRow['access']) => (
                <Tag color={v === 'read' ? 'green' : v === 'write' ? 'blue' : 'red'}>{formatMcpAccess(v, locale)}</Tag>
              ),
            },
            {
              title: locale === 'en' ? 'Description' : '说明',
              render: (_, r) => (locale === 'en' ? r.descEn : r.descZh),
            },
          ]}
        />
      </Card>
    </Space>
  );
};

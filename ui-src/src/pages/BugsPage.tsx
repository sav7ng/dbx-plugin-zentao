import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Alert,
  Button,
  Card,
  Col,
  Descriptions,
  Divider,
  Drawer,
  Empty,
  Form,
  Input,
  InputNumber,
  Modal,
  Popconfirm,
  Row,
  Select,
  Space,
  Table,
  message,
} from 'antd';
import { DeleteOutlined, PlusOutlined, PushpinFilled, PushpinOutlined } from '@ant-design/icons';
import { invokeRPC } from '../bridge/dbx';
import { ActionHistoryList } from '../components/ActionHistoryList';
import { CopyableId } from '../components/CopyableId';
import { StringDatePicker } from '../components/DateInputs';
import { FilterToolbar } from '../components/FilterToolbar';
import { PageHeader } from '../components/PageHeader';
import { SafeHtml } from '../components/SafeHtml';
import { PriorityTag, SeverityTag, StatusTag } from '../components/StatusTag';
import { TableActionButton, TableActionGroup } from '../components/TableActionButton';
import { compareDate, compareNumber, compareText } from '../utils/sort';
import {
  formatBugResolution,
  formatBugType,
  formatBuildLabel,
  getBugResolutionOptions,
  getBugSeverityOptions,
  getBugTypeOptions,
  getPriorityOptions,
  getStatusFilterOptions,
} from '../utils/zentaoEnums';
import { useWorkbench } from '../context/WorkbenchContext';
import type { Bug, Build, PagedResult } from '../types/zentao';

export const BugsPage: React.FC = () => {
  const {
    connectionId,
    locale,
    t,
    refreshTick,
    status,
    products,
    projects,
    users,
    remember,
    recall,
    pendingBugNav,
    setPendingBugNav,
    isPinned,
    togglePin,
  } = useWorkbench();
  const currentAccount = status?.profile?.account || '';
  const assigneeInitRef = useRef(Boolean(currentAccount));
  const [productId, setProductId] = useState(0);
  const [statusFilter, setStatusFilter] = useState('all');
  const [severityFilter, setSeverityFilter] = useState(0);
  const [assigneeFilter, setAssigneeFilter] = useState(currentAccount);
  const [keyword, setKeyword] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [result, setResult] = useState<PagedResult<Bug>>({ items: [], total: 0, page: 1, limit: 50 });
  const [builds, setBuilds] = useState<Build[]>([]);
  const [detail, setDetail] = useState<Bug | null>(null);
  const [createOpen, setCreateOpen] = useState(false);
  const [form] = Form.useForm();
  const [transForm] = Form.useForm();

  useEffect(() => {
    if (products.length === 0 || productId > 0) return;
    void recall<number>('lastProductId').then((saved) => {
      if (saved && products.some((p) => p.id === saved)) {
        setProductId(saved);
      } else {
        setProductId(products[0].id);
      }
    });
  }, [products, productId, recall]);

  useEffect(() => {
    if (!connectionId || projects.length === 0) return;
    invokeRPC<{ items: Build[] }>('zentao/builds', { connectionId, projectId: projects[0].id })
      .then((res) => setBuilds(res.items || []))
      .catch(() => {});
  }, [connectionId, projects]);

  const loadBugs = useCallback(async () => {
    if (!connectionId || !productId) return;
    setLoading(true);
    setError('');
    try {
      const res = await invokeRPC<PagedResult<Bug>>('zentao/bugs/list', {
        connectionId,
        productId,
        status: statusFilter,
        severity: severityFilter,
        assignedTo: assigneeFilter,
        keyword,
        page: 1,
        limit: 100,
      });
      setResult(res);
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setLoading(false);
    }
  }, [connectionId, productId, statusFilter, severityFilter, assigneeFilter, keyword]);

  useEffect(() => {
    void loadBugs();
  }, [loadBugs, refreshTick]);

  useEffect(() => {
    if (currentAccount && !assigneeInitRef.current) {
      assigneeInitRef.current = true;
      setAssigneeFilter(currentAccount);
    }
  }, [currentAccount]);

  const assigneeOptions = useMemo(() => {
    const map = new Map<string, string>();
    if (status?.profile?.account) {
      map.set(status.profile.account, status.profile.realname || status.profile.account);
    }
    for (const u of users) {
      if (u.account) map.set(u.account, u.realname || u.account);
    }
    for (const item of result.items) {
      if (item.assignedTo && item.assignedTo !== 'closed' && !map.has(item.assignedTo)) {
        map.set(item.assignedTo, item.assignedName || item.assignedTo);
      }
    }
    return Array.from(map.entries())
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([account, name]) => ({
        value: account,
        label: name && name !== account ? `${name} (${account})` : account,
      }));
  }, [status?.profile, users, result.items]);

  const openDetail = useCallback(async (id: number) => {
    try {
      const bug = await invokeRPC<Bug>('zentao/bugs/get', { connectionId, id });
      setDetail(bug);
      transForm.resetFields();
      transForm.setFieldsValue({
        action: 'confirm',
        resolution: 'fixed',
        resolvedBuild: 'trunk',
        assignedTo: (bug.assignedTo && bug.assignedTo !== 'closed' ? bug.assignedTo : undefined) || status?.profile?.account,
      });
    } catch (err) {
      message.error(err instanceof Error ? err.message : String(err));
    }
  }, [connectionId, transForm, status?.profile?.account]);

  useEffect(() => {
    if (!connectionId || !pendingBugNav) return;
    if (pendingBugNav.productId && pendingBugNav.productId > 0) {
      setProductId(pendingBugNav.productId);
      void remember('lastProductId', pendingBugNav.productId);
    }
    const targetId = pendingBugNav.bugId;
    setPendingBugNav(null);
    if (targetId > 0) {
      void openDetail(targetId);
    }
  }, [connectionId, pendingBugNav, setPendingBugNav, remember, openDetail]);

  const handleCreate = async () => {
    try {
      const vals = await form.validateFields();
      await invokeRPC('zentao/bugs/create', {
        connectionId,
        product: productId,
        ...vals,
        openedBuild: vals.openedBuild?.length ? vals.openedBuild : ['trunk'],
      });
      message.success(locale === 'en' ? 'Bug created' : 'Bug 已创建');
      setCreateOpen(false);
      form.resetFields();
      void loadBugs();
    } catch (err) {
      if (err instanceof Error) message.error(err.message);
    }
  };

  const handleTransition = async () => {
    if (!detail) return;
    try {
      const vals = await transForm.validateFields();
      await invokeRPC('zentao/bugs/transition', { connectionId, id: detail.id, ...vals });
      message.success(locale === 'en' ? 'Updated' : '操作成功');
      void openDetail(detail.id);
      void loadBugs();
    } catch (err) {
      if (err instanceof Error) message.error(err.message);
    }
  };

  const handleDelete = async (id: number) => {
    try {
      await invokeRPC('zentao/bugs/delete', { connectionId, id });
      message.success(locale === 'en' ? 'Bug deleted' : 'Bug 已删除');
      setDetail(null);
      void loadBugs();
    } catch (err) {
      message.error(err instanceof Error ? err.message : String(err));
    }
  };

  const buildOptions = [
    { value: 'trunk', label: formatBuildLabel('trunk', locale) },
    ...builds.map((b) => ({ value: String(b.id), label: `${b.name} (#${b.id})` })),
  ];

  if (!connectionId) return <Empty description={t.noConnectionHint} style={{ padding: 64 }} />;

  return (
    <Space direction="vertical" size={16} style={{ width: '100%' }}>
      <PageHeader
        title={t.navBugs}
        extra={
          <Button
            type="primary"
            icon={<PlusOutlined />}
            disabled={!productId}
            onClick={() => {
              form.resetFields();
              form.setFieldsValue({
                severity: 3,
                pri: 3,
                type: 'codeerror',
                openedBuild: ['trunk'],
                assignedTo: assigneeFilter || status?.profile?.account || undefined,
              });
              setCreateOpen(true);
            }}
          >
            {t.create} Bug
          </Button>
        }
      />
      {error && <Alert type="error" showIcon message={error} />}

      <FilterToolbar>
        <Select
          style={{ minWidth: 220 }}
          placeholder={t.product}
          value={productId || undefined}
          options={products.map((p) => ({ value: p.id, label: `#${p.id} ${p.name}` }))}
          onChange={(v) => {
            setProductId(v);
            void remember('lastProductId', v);
          }}
        />
        <Select
          style={{ width: 130 }}
          value={statusFilter}
          onChange={setStatusFilter}
          options={getStatusFilterOptions(['active', 'resolved', 'closed'], t.all, locale)}
        />
        <Select
          style={{ width: 140 }}
          value={severityFilter}
          onChange={setSeverityFilter}
          options={getBugSeverityOptions(locale, `${t.severity}: ${t.all}`)}
        />
        <Select
          allowClear
          showSearch
          filterOption={(input, option) =>
            String(option?.label ?? '').toLowerCase().includes(input.toLowerCase()) ||
            String(option?.value ?? '').toLowerCase().includes(input.toLowerCase())
          }
          style={{ width: 190 }}
          placeholder={t.assignee}
          value={assigneeFilter || undefined}
          options={assigneeOptions}
          onChange={(v) => setAssigneeFilter(v || '')}
        />
        <Input.Search
          allowClear
          style={{ width: 220 }}
          placeholder={t.search}
          onSearch={setKeyword}
          onChange={(e) => { if (!e.target.value) setKeyword(''); }}
        />
      </FilterToolbar>

      <Card bordered>
        <Table<Bug>
          rowKey="id"
          loading={loading}
          size="middle"
          dataSource={result.items}
          scroll={{ x: 980 }}
          pagination={{ pageSize: 20, showSizeChanger: true }}
          columns={[
            { title: 'ID', dataIndex: 'id', width: 92, sorter: (a, b) => compareNumber(a.id, b.id), render: (v) => <CopyableId id={v} /> },
            { title: t.severity, dataIndex: 'severity', width: 92, sorter: (a, b) => compareNumber(a.severity, b.severity), render: (v) => <SeverityTag severity={v} /> },
            { title: t.priority, dataIndex: 'pri', width: 84, sorter: (a, b) => compareNumber(a.pri, b.pri), render: (v) => <PriorityTag pri={v} /> },
            {
              title: t.title,
              dataIndex: 'title',
              ellipsis: true,
              sorter: (a, b) => compareText(a.title, b.title),
              render: (val, row) => <a onClick={() => void openDetail(row.id)}>{val}</a>,
            },
            { title: t.status, dataIndex: 'status', width: 104, sorter: (a, b) => compareText(a.status, b.status), render: (v) => <StatusTag status={v} locale={locale} /> },
            {
              title: t.type,
              dataIndex: 'type',
              width: 112,
              sorter: (a, b) => compareText(formatBugType(a.type, locale), formatBugType(b.type, locale)),
              render: (v) => formatBugType(v, locale),
            },
            {
              title: t.assignee,
              dataIndex: 'assignedName',
              width: 112,
              sorter: (a, b) => compareText(a.assignedName || a.assignedTo, b.assignedName || b.assignedTo),
              render: (v, r) => v || r.assignedTo || '-',
            },
            { title: t.deadline, dataIndex: 'deadline', width: 118, sorter: (a, b) => compareDate(a.deadline, b.deadline) },
            {
              title: t.actions,
              width: 84,
              fixed: 'right',
              render: (_, row) => {
                const bugPinned = isPinned('bug', row.id);
                return (
                  <TableActionGroup>
                    <TableActionButton
                      icon={bugPinned ? <PushpinFilled /> : <PushpinOutlined />}
                      tooltip={bugPinned ? t.unpinFromSidebar : t.pinToSidebar}
                      tone={bugPinned ? 'warning' : 'default'}
                      onClick={() => {
                        const nowPinned = togglePin({
                          kind: 'bug',
                          key: row.id,
                          label: row.title,
                          meta: { productId: row.product || productId || undefined },
                        });
                        message.success(
                          nowPinned
                            ? (locale === 'en' ? 'Pinned bug to sidebar' : '已将 Bug 置顶到侧栏')
                            : (locale === 'en' ? 'Unpinned bug' : '已取消置顶'),
                        );
                      }}
                    />
                  </TableActionGroup>
                );
              },
            },
          ]}
        />
      </Card>

      <Modal open={createOpen} title={`${t.create} Bug`} onCancel={() => setCreateOpen(false)} onOk={() => void handleCreate()} width={620}>
        <Form form={form} layout="vertical" initialValues={{ severity: 3, pri: 3, type: 'codeerror', openedBuild: ['trunk'] }}>
          <Form.Item name="title" label={t.title} rules={[{ required: true }]}><Input /></Form.Item>
          <Row gutter={12}>
            <Col span={6}><Form.Item name="severity" label={t.severity}><Select options={getBugSeverityOptions(locale)} /></Form.Item></Col>
            <Col span={6}><Form.Item name="pri" label={t.priority}><Select options={getPriorityOptions(locale)} /></Form.Item></Col>
            <Col span={12}><Form.Item name="type" label={t.type}><Select options={getBugTypeOptions(locale)} /></Form.Item></Col>
          </Row>
          <Row gutter={12}>
            <Col span={8}><Form.Item name="openedBuild" label={locale === 'en' ? 'Affected Build' : '影响版本'}><Select mode="multiple" options={buildOptions} /></Form.Item></Col>
            <Col span={8}><Form.Item name="assignedTo" label={t.assignee}><Select allowClear showSearch optionFilterProp="label" options={assigneeOptions} /></Form.Item></Col>
            <Col span={8}>
              <Form.Item name="deadline" label={t.deadline}>
                <StringDatePicker placeholder={locale === 'en' ? 'Select deadline' : '选择截止日期'} />
              </Form.Item>
            </Col>
          </Row>
          <Form.Item name="steps" label={locale === 'en' ? 'Reproduction Steps' : '重现步骤'}><Input.TextArea rows={4} /></Form.Item>
        </Form>
      </Modal>

      <Drawer
        open={Boolean(detail)}
        width="min(920px, 88vw)"
        onClose={() => setDetail(null)}
        title={detail ? `#${detail.id} ${detail.title}` : ''}
        extra={
          detail && (
            <Space size={6}>
              <Button
                size="small"
                icon={isPinned('bug', detail.id) ? <PushpinFilled style={{ color: '#d97706' }} /> : <PushpinOutlined />}
                onClick={() => {
                  const nowPinned = togglePin({
                    kind: 'bug',
                    key: detail.id,
                    label: detail.title,
                    meta: { productId: detail.product || productId || undefined },
                  });
                  message.success(
                    nowPinned
                      ? (locale === 'en' ? 'Pinned bug to sidebar' : '已将 Bug 置顶到侧栏')
                      : (locale === 'en' ? 'Unpinned bug' : '已取消置顶'),
                  );
                }}
              >
                {isPinned('bug', detail.id) ? t.pinned : t.pin}
              </Button>
              <Popconfirm title={t.confirmDelete} onConfirm={() => void handleDelete(detail.id)}>
                <Button danger size="small" icon={<DeleteOutlined />}>{t.delete}</Button>
              </Popconfirm>
            </Space>
          )
        }
      >
        {detail && (
          <Space direction="vertical" size={16} style={{ width: '100%' }}>
            <Descriptions bordered size="small" column={2}>
              <Descriptions.Item label={t.status}><StatusTag status={detail.status} locale={locale} /></Descriptions.Item>
              <Descriptions.Item label={t.severity}><SeverityTag severity={detail.severity} /> <PriorityTag pri={detail.pri} /></Descriptions.Item>
              <Descriptions.Item label={t.assignee}>{detail.assignedName || detail.assignedTo || '-'}</Descriptions.Item>
              <Descriptions.Item label={t.type}>{formatBugType(detail.type, locale)}</Descriptions.Item>
              <Descriptions.Item label={locale === 'en' ? 'Resolution' : '解决方案'}>{formatBugResolution(detail.resolution, locale)}</Descriptions.Item>
              <Descriptions.Item label={locale === 'en' ? 'Opened Build' : '影响版本'}>{formatBuildLabel(detail.openedBuild, locale)}</Descriptions.Item>
              <Descriptions.Item label={locale === 'en' ? 'Resolved Build' : '解决版本'}>{formatBuildLabel(detail.resolvedBuild, locale)}</Descriptions.Item>
            </Descriptions>

            <Card size="small" title={locale === 'en' ? 'Reproduction Steps' : '重现步骤'}>
              <SafeHtml html={detail.steps} emptyText={t.noData} />
            </Card>

            <Card size="small" title={t.actions}>
              <Form form={transForm} layout="vertical">
                <Row gutter={12}>
                  <Col span={8}>
                    <Form.Item name="action" label={t.actions}>
                      <Select options={[
                        { value: 'confirm', label: t.confirm },
                        { value: 'assign', label: t.assign },
                        { value: 'resolve', label: t.resolve },
                        { value: 'close', label: t.close },
                        { value: 'activate', label: t.activate },
                        { value: 'comment', label: t.comment },
                      ]} />
                    </Form.Item>
                  </Col>
                  <Col span={8}>
                    <Form.Item name="resolution" label={locale === 'en' ? 'Resolution' : '解决方案'}>
                      <Select options={getBugResolutionOptions(locale)} />
                    </Form.Item>
                  </Col>
                  <Col span={8}>
                    <Form.Item name="resolvedBuild" label={locale === 'en' ? 'Resolved Build' : '解决版本'}>
                      <Select options={buildOptions} />
                    </Form.Item>
                  </Col>
                </Row>
                <Form.Item name="assignedTo" label={t.assignee}>
                  <Select allowClear showSearch optionFilterProp="label" options={assigneeOptions} />
                </Form.Item>
                <Form.Item name="comment" label={t.comment}><Input.TextArea rows={2} /></Form.Item>
                <Button type="primary" onClick={() => void handleTransition()}>{t.submit}</Button>
              </Form>
            </Card>

            <Divider style={{ margin: '4px 0' }} />
            <Card size="small" title={t.history}>
              <ActionHistoryList actions={detail.actions} emptyText={t.noData} />
            </Card>
          </Space>
        )}
      </Drawer>
    </Space>
  );
};

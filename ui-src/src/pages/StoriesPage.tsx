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
import { FilterToolbar } from '../components/FilterToolbar';
import { PageHeader } from '../components/PageHeader';
import { SafeHtml } from '../components/SafeHtml';
import { PriorityTag, StatusTag } from '../components/StatusTag';
import { TableActionButton, TableActionGroup } from '../components/TableActionButton';
import { compareNumber, compareText } from '../utils/sort';
import {
  formatStoryCategory,
  formatStoryStage,
  getPriorityOptions,
  getStatusFilterOptions,
  getStoryCategoryOptions,
  getStoryReviewResultOptions,
} from '../utils/zentaoEnums';
import { useWorkbench } from '../context/WorkbenchContext';
import type { PagedResult, Story } from '../types/zentao';

export const StoriesPage: React.FC = () => {
  const {
    connectionId,
    locale,
    t,
    refreshTick,
    status,
    products,
    users,
    remember,
    recall,
    pendingStoryNav,
    setPendingStoryNav,
    isPinned,
    togglePin,
  } = useWorkbench();
  const currentAccount = status?.profile?.account || '';
  const assigneeInitRef = useRef(Boolean(currentAccount));
  const [productId, setProductId] = useState<number>(0);
  const [statusFilter, setStatusFilter] = useState('all');
  const [assigneeFilter, setAssigneeFilter] = useState(currentAccount);
  const [keyword, setKeyword] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [result, setResult] = useState<PagedResult<Story>>({ items: [], total: 0, page: 1, limit: 50 });
  const [detail, setDetail] = useState<Story | null>(null);
  const [createOpen, setCreateOpen] = useState(false);
  const [form] = Form.useForm();
  const [transForm] = Form.useForm();

  useEffect(() => {
    if (currentAccount && !assigneeInitRef.current) {
      assigneeInitRef.current = true;
      setAssigneeFilter(currentAccount);
    }
  }, [currentAccount]);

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

  const load = useCallback(async () => {
    if (!connectionId || !productId) return;
    setLoading(true);
    setError('');
    try {
      const res = await invokeRPC<PagedResult<Story>>('zentao/stories/list', {
        connectionId,
        productId,
        status: statusFilter,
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
  }, [connectionId, productId, statusFilter, assigneeFilter, keyword]);

  useEffect(() => {
    void load();
  }, [load, refreshTick]);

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
      const st = await invokeRPC<Story>('zentao/stories/get', { connectionId, id });
      setDetail(st);
      transForm.resetFields();
      transForm.setFieldsValue({
        action: 'review',
        result: 'pass',
        assignedTo: (st.assignedTo && st.assignedTo !== 'closed' ? st.assignedTo : undefined) || status?.profile?.account,
      });
    } catch (err) {
      message.error(err instanceof Error ? err.message : String(err));
    }
  }, [connectionId, transForm, status?.profile?.account]);

  useEffect(() => {
    if (!connectionId || !pendingStoryNav) return;
    if (pendingStoryNav.productId && pendingStoryNav.productId > 0) {
      setProductId(pendingStoryNav.productId);
      void remember('lastProductId', pendingStoryNav.productId);
    }
    const targetId = pendingStoryNav.storyId;
    setPendingStoryNav(null);
    if (targetId > 0) {
      void openDetail(targetId);
    }
  }, [connectionId, pendingStoryNav, setPendingStoryNav, remember, openDetail]);

  const handleCreate = async () => {
    try {
      const vals = await form.validateFields();
      await invokeRPC('zentao/stories/create', { connectionId, product: productId, ...vals });
      message.success(locale === 'en' ? 'Story created' : '需求已创建');
      setCreateOpen(false);
      form.resetFields();
      void load();
    } catch (err) {
      if (err instanceof Error) message.error(err.message);
    }
  };

  const handleTransition = async () => {
    if (!detail) return;
    try {
      const vals = await transForm.validateFields();
      await invokeRPC('zentao/stories/transition', { connectionId, id: detail.id, ...vals });
      message.success(locale === 'en' ? 'Updated' : '操作成功');
      void openDetail(detail.id);
      void load();
    } catch (err) {
      if (err instanceof Error) message.error(err.message);
    }
  };

  const handleDelete = async (id: number) => {
    try {
      await invokeRPC('zentao/stories/delete', { connectionId, id });
      message.success(locale === 'en' ? 'Story deleted' : '需求已删除');
      setDetail(null);
      void load();
    } catch (err) {
      message.error(err instanceof Error ? err.message : String(err));
    }
  };

  if (!connectionId) return <Empty description={t.noConnectionHint} style={{ padding: 64 }} />;

  return (
    <Space direction="vertical" size={16} style={{ width: '100%' }}>
      <PageHeader
        title={t.navStories}
        extra={
          <Button type="primary" icon={<PlusOutlined />} disabled={!productId} onClick={() => setCreateOpen(true)}>
            {t.create}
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
          style={{ width: 140 }}
          value={statusFilter}
          onChange={setStatusFilter}
          options={getStatusFilterOptions(['draft', 'active', 'reviewing', 'changed', 'closed'], t.all, locale)}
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
          style={{ width: 240 }}
          placeholder={t.search}
          onSearch={setKeyword}
          onChange={(e) => { if (!e.target.value) setKeyword(''); }}
        />
      </FilterToolbar>

      <Card bordered>
        <Table<Story>
          rowKey="id"
          loading={loading}
          size="middle"
          dataSource={result.items}
          scroll={{ x: 860 }}
          pagination={{ pageSize: 20, showSizeChanger: true }}
          columns={[
            { title: 'ID', dataIndex: 'id', width: 92, sorter: (a, b) => compareNumber(a.id, b.id), render: (v) => <CopyableId id={v} /> },
            { title: t.priority, dataIndex: 'pri', width: 84, sorter: (a, b) => compareNumber(a.pri, b.pri), render: (v) => <PriorityTag pri={v} /> },
            {
              title: t.title,
              dataIndex: 'title',
              ellipsis: true,
              sorter: (a, b) => compareText(a.title, b.title),
              render: (val, row) => <a onClick={() => void openDetail(row.id)}>{val}</a>,
            },
            { title: t.status, dataIndex: 'status', width: 108, sorter: (a, b) => compareText(a.status, b.status), render: (v) => <StatusTag status={v} locale={locale} /> },
            {
              title: locale === 'en' ? 'Stage' : '阶段',
              dataIndex: 'stage',
              width: 118,
              sorter: (a, b) => compareText(formatStoryStage(a.stage, locale), formatStoryStage(b.stage, locale)),
              render: (v) => formatStoryStage(v, locale),
            },
            {
              title: t.assignee,
              dataIndex: 'assignedName',
              width: 118,
              sorter: (a, b) => compareText(a.assignedName || a.assignedTo, b.assignedName || b.assignedTo),
              render: (v, r) => v || r.assignedTo || '-',
            },
            { title: t.estimate, dataIndex: 'estimate', width: 96, sorter: (a, b) => compareNumber(a.estimate, b.estimate) },
            {
              title: t.actions,
              width: 84,
              fixed: 'right',
              render: (_, row) => {
                const storyPinned = isPinned('story', row.id);
                return (
                  <TableActionGroup>
                    <TableActionButton
                      icon={storyPinned ? <PushpinFilled /> : <PushpinOutlined />}
                      tooltip={storyPinned ? t.unpinFromSidebar : t.pinToSidebar}
                      tone={storyPinned ? 'warning' : 'default'}
                      onClick={() => {
                        const nowPinned = togglePin({
                          kind: 'story',
                          key: row.id,
                          label: row.title,
                          meta: { productId: row.product || productId || undefined },
                        });
                        message.success(
                          nowPinned
                            ? (locale === 'en' ? 'Pinned story to sidebar' : '已将需求置顶到侧栏')
                            : (locale === 'en' ? 'Unpinned story' : '已取消置顶'),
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

      <Modal open={createOpen} title={`${t.create}${locale === 'en' ? ' Story' : '需求'}`} onCancel={() => setCreateOpen(false)} onOk={() => void handleCreate()} width={600}>
        <Form form={form} layout="vertical" initialValues={{ pri: 3, category: 'feature' }}>
          <Form.Item name="title" label={t.title} rules={[{ required: true }]}><Input /></Form.Item>
          <Row gutter={12}>
            <Col span={8}><Form.Item name="pri" label={t.priority}><Select options={getPriorityOptions(locale)} /></Form.Item></Col>
            <Col span={8}><Form.Item name="category" label={t.type}><Select options={getStoryCategoryOptions(locale)} /></Form.Item></Col>
            <Col span={8}><Form.Item name="estimate" label={t.estimate}><InputNumber min={0} step={0.5} style={{ width: '100%' }} /></Form.Item></Col>
          </Row>
          <Form.Item name="spec" label={locale === 'en' ? 'Specification' : '需求描述'}><Input.TextArea rows={3} /></Form.Item>
          <Form.Item name="verify" label={locale === 'en' ? 'Acceptance Criteria' : '验收标准'}><Input.TextArea rows={3} /></Form.Item>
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
                icon={isPinned('story', detail.id) ? <PushpinFilled style={{ color: '#d97706' }} /> : <PushpinOutlined />}
                onClick={() => {
                  const nowPinned = togglePin({
                    kind: 'story',
                    key: detail.id,
                    label: detail.title,
                    meta: { productId: detail.product || productId || undefined },
                  });
                  message.success(
                    nowPinned
                      ? (locale === 'en' ? 'Pinned story to sidebar' : '已将需求置顶到侧栏')
                      : (locale === 'en' ? 'Unpinned story' : '已取消置顶'),
                  );
                }}
              >
                {isPinned('story', detail.id) ? t.pinned : t.pin}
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
              <Descriptions.Item label={t.priority}><PriorityTag pri={detail.pri} /></Descriptions.Item>
              <Descriptions.Item label={locale === 'en' ? 'Stage' : '阶段'}>{formatStoryStage(detail.stage, locale)}</Descriptions.Item>
              <Descriptions.Item label={t.assignee}>{detail.assignedName || detail.assignedTo || '-'}</Descriptions.Item>
              <Descriptions.Item label={t.estimate}>{detail.estimate}</Descriptions.Item>
              <Descriptions.Item label={t.type}>{formatStoryCategory(detail.category, locale)}</Descriptions.Item>
            </Descriptions>

            <Card size="small" title={locale === 'en' ? 'Specification' : '需求描述'}>
              <SafeHtml html={detail.spec} emptyText={t.noData} />
            </Card>
            <Card size="small" title={locale === 'en' ? 'Acceptance Criteria' : '验收标准'}>
              <SafeHtml html={detail.verify} emptyText={t.noData} />
            </Card>

            <Divider style={{ margin: '4px 0' }} />
            <Form form={transForm} layout="vertical">
              <Row gutter={12}>
                <Col span={8}>
                  <Form.Item name="action" label={t.actions}>
                    <Select options={[
                      { value: 'review', label: t.review },
                      { value: 'assign', label: t.assign },
                      { value: 'close', label: t.close },
                      { value: 'activate', label: t.activate },
                      { value: 'comment', label: t.comment },
                    ]} />
                  </Form.Item>
                </Col>
                <Col span={8}>
                  <Form.Item name="result" label={locale === 'en' ? 'Review Result' : '评审结果'}>
                    <Select allowClear options={getStoryReviewResultOptions(locale)} />
                  </Form.Item>
                </Col>
                <Col span={8}>
                  <Form.Item name="assignedTo" label={t.assignee}>
                    <Select
                      allowClear
                      showSearch
                      optionFilterProp="label"
                      options={assigneeOptions}
                    />
                  </Form.Item>
                </Col>
              </Row>
              <Form.Item name="comment" label={t.comment}><Input.TextArea rows={2} /></Form.Item>
              <Button type="primary" onClick={() => void handleTransition()}>{t.submit}</Button>
            </Form>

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

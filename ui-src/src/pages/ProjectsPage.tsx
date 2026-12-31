import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Alert, Button, Card, Empty, Flex, Progress, Space, Table, Tag, Tooltip, Typography, message } from 'antd';
import {
  CalendarOutlined,
  CheckCircleFilled,
  ExportOutlined,
  LeftOutlined,
  PushpinFilled,
  PushpinOutlined,
  RightOutlined,
  UserOutlined,
} from '@ant-design/icons';
import { useNavigate } from 'react-router-dom';
import { invokeRPC } from '../bridge/dbx';
import { CopyableId } from '../components/CopyableId';
import { PageHeader } from '../components/PageHeader';
import { StatusTag } from '../components/StatusTag';
import { TableActionButton, TableActionGroup } from '../components/TableActionButton';
import { compareDate, compareNumber, compareText } from '../utils/sort';
import { formatProjectModel } from '../utils/zentaoEnums';
import { useWorkbench } from '../context/WorkbenchContext';
import type { Execution, Project } from '../types/zentao';

export const ProjectsPage: React.FC = () => {
  const navigate = useNavigate();
  const { connectionId, locale, t, projects, refreshTick, setPendingExecutionNav, remember, isPinned, togglePin } = useWorkbench();
  const isEn = locale === 'en';
  const [selectedProjectId, setSelectedProjectId] = useState<number>(0);
  const [executions, setExecutions] = useState<Execution[]>([]);
  const [loadingExec, setLoadingExec] = useState(false);
  const [error, setError] = useState('');
  const [canScrollLeft, setCanScrollLeft] = useState(false);
  const [canScrollRight, setCanScrollRight] = useState(false);
  const railRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (projects.length > 0 && selectedProjectId === 0) {
      setSelectedProjectId(projects[0].id);
    }
  }, [projects, selectedProjectId]);

  const selectedProject = useMemo(
    () => projects.find((p) => p.id === selectedProjectId) || null,
    [projects, selectedProjectId],
  );

  const updateScrollState = useCallback(() => {
    const el = railRef.current;
    if (!el) {
      setCanScrollLeft(false);
      setCanScrollRight(false);
      return;
    }
    setCanScrollLeft(el.scrollLeft > 2);
    setCanScrollRight(el.scrollLeft + el.clientWidth < el.scrollWidth - 2);
  }, []);

  useEffect(() => {
    updateScrollState();
    const el = railRef.current;
    if (!el) return;
    const onResize = () => updateScrollState();
    const observer = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(onResize) : null;
    observer?.observe(el);
    window.addEventListener('resize', onResize);
    return () => {
      observer?.disconnect();
      window.removeEventListener('resize', onResize);
    };
  }, [projects.length, updateScrollState]);

  const scrollRail = (direction: 'left' | 'right') => {
    const el = railRef.current;
    if (!el) return;
    el.scrollBy({ left: direction === 'left' ? -304 : 304, behavior: 'smooth' });
  };

  const handleRailWheel = (e: React.WheelEvent<HTMLDivElement>) => {
    const el = railRef.current;
    if (!el || el.scrollWidth <= el.clientWidth) return;
    if (Math.abs(e.deltaY) > Math.abs(e.deltaX)) {
      e.preventDefault();
      el.scrollLeft += e.deltaY;
    }
  };

  const handleSelectProject = (project: Project, targetEl?: HTMLElement | null) => {
    setSelectedProjectId(project.id);
    void remember('lastProjectId', project.id);
    targetEl?.scrollIntoView({ behavior: 'smooth', inline: 'nearest', block: 'nearest' });
  };

  const loadExecutions = useCallback(async () => {
    if (!connectionId || !selectedProjectId) return;
    setLoadingExec(true);
    setError('');
    try {
      const res = await invokeRPC<{ items: Execution[] }>('zentao/executions/list', {
        connectionId,
        projectId: selectedProjectId,
      });
      setExecutions(res.items || []);
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setLoadingExec(false);
    }
  }, [connectionId, selectedProjectId]);

  useEffect(() => {
    void loadExecutions();
  }, [loadExecutions, refreshTick]);

  if (!connectionId) return <Empty description={t.noConnectionHint} style={{ padding: 64 }} />;

  return (
    <Space direction="vertical" size={16} style={{ width: '100%' }}>
      <PageHeader title={t.navProjects} />
      {error && <Alert type="error" showIcon message={error} />}

      <Card
        bordered
        title={
          <Space size={8}>
            <span>{isEn ? 'Projects' : '项目列表'}</span>
            <Typography.Text type="secondary" style={{ fontSize: 12, fontWeight: 400 }}>
              {isEn ? `${projects.length} total` : `共 ${projects.length} 个`}
            </Typography.Text>
          </Space>
        }
        extra={
          projects.length > 0 && (
            <Space size={6}>
              <Tooltip title={isEn ? 'Scroll left' : '向左滑动'}>
                <Button
                  shape="circle"
                  size="small"
                  icon={<LeftOutlined />}
                  disabled={!canScrollLeft}
                  onClick={() => scrollRail('left')}
                  aria-label={isEn ? 'Scroll projects left' : '向左滑动项目列表'}
                />
              </Tooltip>
              <Tooltip title={isEn ? 'Scroll right' : '向右滑动'}>
                <Button
                  shape="circle"
                  size="small"
                  icon={<RightOutlined />}
                  disabled={!canScrollRight}
                  onClick={() => scrollRail('right')}
                  aria-label={isEn ? 'Scroll projects right' : '向右滑动项目列表'}
                />
              </Tooltip>
            </Space>
          )
        }
        styles={{ body: { padding: '14px 16px' } }}
      >
        {projects.length === 0 ? (
          <Empty description={t.noData} />
        ) : (
          <div className="zt-project-rail-wrap">
            <div
              ref={railRef}
              className="zt-project-rail"
              onScroll={updateScrollState}
              onWheel={handleRailWheel}
            >
              {projects.map((p) => {
                const isSelected = p.id === selectedProjectId;
                return (
                  <div
                    key={p.id}
                    role="button"
                    tabIndex={0}
                    aria-pressed={isSelected}
                    className={`zt-project-card${isSelected ? ' zt-project-card--active' : ''}`}
                    onClick={(e) => handleSelectProject(p, e.currentTarget)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' || e.key === ' ') {
                        e.preventDefault();
                        handleSelectProject(p, e.currentTarget);
                      }
                    }}
                  >
                    <Flex justify="space-between" align="center" gap={8}>
                      <Space size={6}>
                        <CopyableId id={p.id} prefix="#" asTag />
                        {p.model && (
                          <Tag style={{ margin: 0 }}>{formatProjectModel(p.model, locale)}</Tag>
                        )}
                      </Space>
                      <StatusTag status={p.status} locale={locale} />
                    </Flex>

                    <div style={{ minWidth: 0 }}>
                      <Tooltip title={p.name}>
                        <div className="zt-project-card-title">{p.name}</div>
                      </Tooltip>
                      {p.code && (
                        <Typography.Text
                          type="secondary"
                          className="mono-text"
                          style={{ fontSize: 12, display: 'block', marginTop: 2 }}
                        >
                          {p.code}
                        </Typography.Text>
                      )}
                    </div>

                    <div className="zt-project-card-meta">
                      <Space size={5} style={{ minWidth: 0 }}>
                        <CalendarOutlined style={{ fontSize: 11 }} />
                        <span className="tabular-nums" style={{ whiteSpace: 'nowrap' }}>
                          {`${p.begin || '-'} ~ ${p.end || '-'}`}
                        </span>
                      </Space>
                      <Space size={6} style={{ flexShrink: 0 }}>
                        {p.pm && (
                          <Space size={4}>
                            <UserOutlined style={{ fontSize: 11 }} />
                            <span>{p.pm}</span>
                          </Space>
                        )}
                        {isSelected && (
                          <CheckCircleFilled style={{ color: 'var(--zt-primary)', fontSize: 14 }} />
                        )}
                      </Space>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        )}
      </Card>

      <Card
        bordered
        title={
          <Space size={8} wrap>
            <span>{isEn ? 'Executions (Iterations / Stages)' : '所属执行 / 迭代'}</span>
            {selectedProject && (
              <Tag color="processing" style={{ margin: 0 }}>
                {`#${selectedProject.id} ${selectedProject.name}`}
              </Tag>
            )}
            <Typography.Text type="secondary" style={{ fontSize: 12, fontWeight: 400 }}>
              {isEn ? `${executions.length} iterations` : `${executions.length} 个迭代`}
            </Typography.Text>
          </Space>
        }
      >
        <Table<Execution>
          rowKey="id"
          loading={loadingExec}
          size="middle"
          dataSource={executions}
          scroll={{ x: 980 }}
          pagination={{ pageSize: 12 }}
          columns={[
            { title: 'ID', dataIndex: 'id', width: 92, sorter: (a, b) => compareNumber(a.id, b.id), render: (v) => <CopyableId id={v} /> },
            { title: isEn ? 'Name' : '执行名称', dataIndex: 'name', ellipsis: true, sorter: (a, b) => compareText(a.name, b.name) },
            { title: t.status, dataIndex: 'status', width: 108, sorter: (a, b) => compareText(a.status, b.status), render: (v) => <StatusTag status={v} locale={locale} /> },
            { title: isEn ? 'PM' : '负责人', dataIndex: 'pm', width: 100, sorter: (a, b) => compareText(a.pm, b.pm), render: (v) => v || '-' },
            { title: isEn ? 'Timeline' : '周期', width: 198, sorter: (a, b) => compareDate(a.begin, b.begin), render: (_, r) => `${r.begin || '-'} ~ ${r.end || '-'}` },
            {
              title: isEn ? 'Progress' : '工时进度',
              width: 188,
              sorter: (a, b) => compareNumber(a.progress, b.progress),
              render: (_, r) => (
                <Space direction="vertical" size={2} style={{ width: '100%' }}>
                  <Progress percent={Math.round(r.progress || 0)} size="small" />
                  <span style={{ fontSize: 11, color: 'var(--zt-text-tertiary)' }} className="tabular-nums">
                    {r.totalConsumed || 0}h / {r.totalLeft || 0}h
                  </span>
                </Space>
              ),
            },
            {
              title: t.actions,
              width: 156,
              fixed: 'right',
              render: (_, r) => {
                const execPinned = isPinned('execution', r.id);
                return (
                  <TableActionGroup>
                    <TableActionButton
                      icon={execPinned ? <PushpinFilled /> : <PushpinOutlined />}
                      tooltip={execPinned ? t.unpinFromSidebar : t.pinToSidebar}
                      tone={execPinned ? 'warning' : 'default'}
                      onClick={() => {
                        const nowPinned = togglePin({
                          kind: 'execution',
                          key: r.id,
                          label: r.name,
                          meta: { projectId: r.project || selectedProjectId, executionId: r.id },
                        });
                        message.success(
                          nowPinned
                            ? (isEn ? `Pinned "${r.name}" to sidebar` : `已置顶执行「${r.name}」`)
                            : (isEn ? 'Unpinned execution' : '已取消置顶'),
                        );
                      }}
                    />
                    <TableActionButton
                      icon={<ExportOutlined />}
                      label={isEn ? 'View Tasks' : '查看任务'}
                      tone="primary"
                      onClick={() => {
                        setPendingExecutionNav({ projectId: r.project || selectedProjectId, executionId: r.id });
                        navigate('/tasks');
                      }}
                    />
                  </TableActionGroup>
                );
              },
            },
          ]}
        />
      </Card>
    </Space>
  );
};

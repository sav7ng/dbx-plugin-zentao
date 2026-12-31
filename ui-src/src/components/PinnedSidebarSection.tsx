import React, { useMemo, useState } from 'react';
import { Badge, Tooltip } from 'antd';
import {
  BugOutlined,
  CheckSquareOutlined,
  CloseOutlined,
  DownOutlined,
  EditOutlined,
  FileTextOutlined,
  ProjectOutlined,
  PushpinFilled,
  RightOutlined,
} from '@ant-design/icons';
import { useNavigate } from 'react-router-dom';
import { useWorkbench } from '../context/WorkbenchContext';

interface PinnedSidebarSectionProps {
  collapsed: boolean;
  onExpandSidebar?: () => void;
}

export const PinnedSidebarSection: React.FC<PinnedSidebarSectionProps> = ({
  collapsed,
  onExpandSidebar,
}) => {
  const {
    locale,
    t,
    pinnedItems,
    unpinItem,
    setPendingExecutionNav,
    setPendingBugNav,
    setPendingStoryNav,
    openGlobalTaskDetail,
    openGlobalTaskEdit,
  } = useWorkbench();
  const isEn = locale === 'en';
  const navigate = useNavigate();

  const [open, setOpen] = useState<boolean>(() => {
    try {
      const saved = window.localStorage.getItem('zt:pinnedPanelOpen');
      return saved === null ? true : saved === 'true';
    } catch {
      return true;
    }
  });

  const toggleOpen = () => {
    setOpen((prev) => {
      const next = !prev;
      try {
        window.localStorage.setItem('zt:pinnedPanelOpen', String(next));
      } catch {
        // ignore storage errors
      }
      return next;
    });
  };

  const { executions, tasks, bugs, stories } = useMemo(() => {
    return {
      executions: pinnedItems.filter((it) => it.kind === 'execution'),
      tasks: pinnedItems.filter((it) => it.kind === 'task'),
      bugs: pinnedItems.filter((it) => it.kind === 'bug'),
      stories: pinnedItems.filter((it) => it.kind === 'story'),
    };
  }, [pinnedItems]);

  if (pinnedItems.length === 0) return null;

  if (collapsed) {
    return (
      <div style={{ padding: '6px 0', display: 'flex', justifyContent: 'center' }}>
        <Tooltip
          placement="right"
          title={isEn ? `Pinned (${pinnedItems.length})` : `已置顶（${pinnedItems.length}）`}
        >
          <button
            type="button"
            className="zt-pin-collapsed-btn"
            onClick={() => {
              setOpen(true);
              onExpandSidebar?.();
            }}
            aria-label={isEn ? 'Expand Pinned items' : '展开已置顶项'}
          >
            <Badge count={pinnedItems.length} size="small" color="#f59e0b" offset={[2, -2]}>
              <PushpinFilled style={{ fontSize: 14, color: 'var(--zt-text-secondary)' }} />
            </Badge>
          </button>
        </Tooltip>
      </div>
    );
  }

  return (
    <section className="zt-pin-section" aria-label={t.pinned}>
      <button
        type="button"
        className="zt-pin-header"
        onClick={toggleOpen}
        aria-expanded={open}
      >
        <span className="zt-pin-title">
          <span>{isEn ? 'PINNED' : '已置顶'}</span>
          <span className="zt-pin-count-pill tabular-nums">{pinnedItems.length}</span>
        </span>
        {open ? (
          <DownOutlined style={{ fontSize: 9, color: 'var(--zt-text-tertiary)' }} />
        ) : (
          <RightOutlined style={{ fontSize: 9, color: 'var(--zt-text-tertiary)' }} />
        )}
      </button>

      {open && (
        <div className="zt-pin-body">
          {executions.map((item) => {
            const execId = Number(item.key);
            return (
              <div key={`execution:${item.key}`} className="zt-pin-row">
                <button
                  type="button"
                  className="zt-pin-link"
                  title={`#${item.key} ${item.label}`}
                  onClick={() => {
                    if (Number.isFinite(execId) && execId > 0) {
                      setPendingExecutionNav({
                        projectId: item.meta?.projectId || 0,
                        executionId: execId,
                      });
                    }
                    navigate('/tasks');
                  }}
                >
                  <ProjectOutlined className="zt-pin-icon zt-pin-icon--execution" />
                  <span className="zt-pin-label">{item.label}</span>
                </button>
                <span className="zt-pin-actions">
                  <Tooltip title={t.unpin}>
                    <button
                      type="button"
                      className="zt-pin-micro-btn zt-pin-micro-btn--danger"
                      aria-label={`${t.unpin} ${item.label}`}
                      onClick={() => unpinItem('execution', item.key)}
                    >
                      <CloseOutlined />
                    </button>
                  </Tooltip>
                </span>
              </div>
            );
          })}

          {tasks.map((item) => {
            const taskId = Number(item.key);
            return (
              <div key={`task:${item.key}`} className="zt-pin-row">
                <button
                  type="button"
                  className="zt-pin-link"
                  title={`#${item.key} ${item.label}`}
                  onClick={() => {
                    if (Number.isFinite(taskId) && taskId > 0) {
                      openGlobalTaskDetail(taskId);
                    }
                  }}
                >
                  <CheckSquareOutlined className="zt-pin-icon zt-pin-icon--task" />
                  <span className="zt-pin-id mono-text tabular-nums">{`#${item.key}`}</span>
                  <span className="zt-pin-label">{item.label}</span>
                </button>
                <span className="zt-pin-actions">
                  <Tooltip title={t.edit}>
                    <button
                      type="button"
                      className="zt-pin-micro-btn zt-pin-micro-btn--edit"
                      aria-label={`${t.edit} #${item.key}`}
                      onClick={() => {
                        if (Number.isFinite(taskId) && taskId > 0) {
                          openGlobalTaskEdit(taskId);
                        }
                      }}
                    >
                      <EditOutlined />
                    </button>
                  </Tooltip>
                  <Tooltip title={t.unpin}>
                    <button
                      type="button"
                      className="zt-pin-micro-btn zt-pin-micro-btn--danger"
                      aria-label={`${t.unpin} ${item.label}`}
                      onClick={() => unpinItem('task', item.key)}
                    >
                      <CloseOutlined />
                    </button>
                  </Tooltip>
                </span>
              </div>
            );
          })}

          {bugs.map((item) => {
            const bugId = Number(item.key);
            return (
              <div key={`bug:${item.key}`} className="zt-pin-row">
                <button
                  type="button"
                  className="zt-pin-link"
                  title={`#${item.key} ${item.label}`}
                  onClick={() => {
                    if (Number.isFinite(bugId) && bugId > 0) {
                      setPendingBugNav({ productId: item.meta?.productId, bugId });
                    }
                    navigate('/bugs');
                  }}
                >
                  <BugOutlined className="zt-pin-icon zt-pin-icon--bug" />
                  <span className="zt-pin-id mono-text tabular-nums">{`#${item.key}`}</span>
                  <span className="zt-pin-label">{item.label}</span>
                </button>
                <span className="zt-pin-actions">
                  <Tooltip title={t.unpin}>
                    <button
                      type="button"
                      className="zt-pin-micro-btn zt-pin-micro-btn--danger"
                      aria-label={`${t.unpin} ${item.label}`}
                      onClick={() => unpinItem('bug', item.key)}
                    >
                      <CloseOutlined />
                    </button>
                  </Tooltip>
                </span>
              </div>
            );
          })}

          {stories.map((item) => {
            const storyId = Number(item.key);
            return (
              <div key={`story:${item.key}`} className="zt-pin-row">
                <button
                  type="button"
                  className="zt-pin-link"
                  title={`#${item.key} ${item.label}`}
                  onClick={() => {
                    if (Number.isFinite(storyId) && storyId > 0) {
                      setPendingStoryNav({ productId: item.meta?.productId, storyId });
                    }
                    navigate('/stories');
                  }}
                >
                  <FileTextOutlined className="zt-pin-icon zt-pin-icon--story" />
                  <span className="zt-pin-id mono-text tabular-nums">{`#${item.key}`}</span>
                  <span className="zt-pin-label">{item.label}</span>
                </button>
                <span className="zt-pin-actions">
                  <Tooltip title={t.unpin}>
                    <button
                      type="button"
                      className="zt-pin-micro-btn zt-pin-micro-btn--danger"
                      aria-label={`${t.unpin} ${item.label}`}
                      onClick={() => unpinItem('story', item.key)}
                    >
                      <CloseOutlined />
                    </button>
                  </Tooltip>
                </span>
              </div>
            );
          })}
        </div>
      )}
    </section>
  );
};

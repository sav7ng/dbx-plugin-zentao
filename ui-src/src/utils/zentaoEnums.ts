export type EnumEntry = { zh: string; en: string };

const TASK_TYPE_KEYS = [
  'devel',
  'design',
  'test',
  'request',
  'study',
  'discuss',
  'ui',
  'affair',
  'misc',
] as const;

const TASK_TYPE_MAP: Record<string, EnumEntry> = {
  devel: { zh: '开发', en: 'Development' },
  design: { zh: '设计', en: 'Design' },
  test: { zh: '测试', en: 'Test' },
  request: { zh: '需求', en: 'Request' },
  study: { zh: '研究', en: 'Study' },
  discuss: { zh: '讨论', en: 'Discuss' },
  ui: { zh: '界面', en: 'UI' },
  affair: { zh: '事务', en: 'Affair' },
  misc: { zh: '其他', en: 'Misc' },
};

const STORY_CATEGORY_KEYS = [
  'feature',
  'interface',
  'performance',
  'safe',
  'experience',
  'improve',
  'other',
] as const;

const STORY_CATEGORY_MAP: Record<string, EnumEntry> = {
  feature: { zh: '功能', en: 'Feature' },
  interface: { zh: '接口', en: 'Interface' },
  performance: { zh: '性能', en: 'Performance' },
  safe: { zh: '安全', en: 'Security' },
  experience: { zh: '体验', en: 'Experience' },
  improve: { zh: '改进', en: 'Improvement' },
  other: { zh: '其他', en: 'Other' },
};

const STORY_STAGE_MAP: Record<string, EnumEntry> = {
  wait: { zh: '未开始', en: 'Wait' },
  planned: { zh: '已计划', en: 'Planned' },
  projected: { zh: '已立项', en: 'Projected' },
  developing: { zh: '研发中', en: 'Developing' },
  developed: { zh: '研发完毕', en: 'Developed' },
  testing: { zh: '测试中', en: 'Testing' },
  tested: { zh: '测试完毕', en: 'Tested' },
  verified: { zh: '已验收', en: 'Verified' },
  released: { zh: '已发布', en: 'Released' },
  closed: { zh: '已关闭', en: 'Closed' },
};

const STORY_REVIEW_RESULT_KEYS = ['pass', 'revert', 'clarify', 'reject'] as const;

const STORY_REVIEW_RESULT_MAP: Record<string, EnumEntry> = {
  pass: { zh: '确认通过', en: 'Pass' },
  revert: { zh: '撤销变更', en: 'Revert' },
  clarify: { zh: '有待明确', en: 'Clarify' },
  reject: { zh: '拒绝', en: 'Reject' },
};

const BUG_TYPE_KEYS = [
  'codeerror',
  'config',
  'install',
  'security',
  'performance',
  'standard',
  'automation',
  'designdefect',
  'others',
] as const;

const BUG_TYPE_MAP: Record<string, EnumEntry> = {
  codeerror: { zh: '代码错误', en: 'Code Error' },
  config: { zh: '配置相关', en: 'Configuration' },
  install: { zh: '安装部署', en: 'Install & Deploy' },
  security: { zh: '安全相关', en: 'Security' },
  performance: { zh: '性能问题', en: 'Performance' },
  standard: { zh: '标准规范', en: 'Standard' },
  automation: { zh: '测试脚本', en: 'Automation' },
  designdefect: { zh: '设计缺陷', en: 'Design Defect' },
  others: { zh: '其他', en: 'Others' },
  interface: { zh: '界面优化', en: 'Interface' },
  other: { zh: '其他', en: 'Other' },
};

const BUG_RESOLUTION_KEYS = [
  'fixed',
  'bydesign',
  'duplicate',
  'external',
  'notrepro',
  'postponed',
  'willnotfix',
  'tostory',
] as const;

const BUG_RESOLUTION_MAP: Record<string, EnumEntry> = {
  fixed: { zh: '已解决', en: 'Fixed' },
  bydesign: { zh: '设计如此', en: 'As Designed' },
  duplicate: { zh: '重复 Bug', en: 'Duplicate' },
  external: { zh: '外部原因', en: 'External' },
  notrepro: { zh: '无法重现', en: 'Cannot Reproduce' },
  postponed: { zh: '延期处理', en: 'Postponed' },
  willnotfix: { zh: '不予解决', en: "Won't Fix" },
  tostory: { zh: '转为研发需求', en: 'Converted to Story' },
};

const STATUS_LABEL_MAP: Record<string, EnumEntry> = {
  wait: { zh: '未开始', en: 'Wait' },
  doing: { zh: '进行中', en: 'Doing' },
  done: { zh: '已完成', en: 'Done' },
  pause: { zh: '已暂停', en: 'Paused' },
  cancel: { zh: '已取消', en: 'Cancelled' },
  closed: { zh: '已关闭', en: 'Closed' },
  active: { zh: '激活', en: 'Active' },
  draft: { zh: '草稿', en: 'Draft' },
  reviewing: { zh: '评审中', en: 'Reviewing' },
  changed: { zh: '已变更', en: 'Changed' },
  resolved: { zh: '已解决', en: 'Resolved' },
  normal: { zh: '正常', en: 'Normal' },
  suspended: { zh: '已挂起', en: 'Suspended' },
};

const PROJECT_MODEL_MAP: Record<string, EnumEntry> = {
  scrum: { zh: '敏捷', en: 'Scrum' },
  waterfall: { zh: '瀑布', en: 'Waterfall' },
  kanban: { zh: '看板', en: 'Kanban' },
  agileplus: { zh: '融合敏捷', en: 'Agile Plus' },
  waterfallplus: { zh: '融合瀑布', en: 'Waterfall Plus' },
};

const ACTION_LABEL_MAP: Record<string, EnumEntry> = {
  opened: { zh: '创建', en: 'Opened' },
  created: { zh: '创建', en: 'Created' },
  started: { zh: '开始', en: 'Started' },
  paused: { zh: '暂停', en: 'Paused' },
  restarted: { zh: '继续', en: 'Restarted' },
  finished: { zh: '完成', en: 'Finished' },
  closed: { zh: '关闭', en: 'Closed' },
  activated: { zh: '激活', en: 'Activated' },
  canceled: { zh: '取消', en: 'Cancelled' },
  assigned: { zh: '指派', en: 'Assigned' },
  edited: { zh: '编辑', en: 'Edited' },
  commented: { zh: '备注', en: 'Commented' },
  resolved: { zh: '解决', en: 'Resolved' },
  bugconfirmed: { zh: '确认 Bug', en: 'Confirmed' },
  reviewed: { zh: '评审', en: 'Reviewed' },
  changed: { zh: '变更', en: 'Changed' },
  deleted: { zh: '删除', en: 'Deleted' },
  recordestimate: { zh: '登记工时', en: 'Logged Workhour' },
  linked2execution: { zh: '关联执行', en: 'Linked to Execution' },
  linked2plan: { zh: '关联计划', en: 'Linked to Plan' },
  linked2project: { zh: '关联项目', en: 'Linked to Project' },
  unlinkedfromexecution: { zh: '移除执行', en: 'Unlinked from Execution' },
  svncommited: { zh: '提交代码', en: 'SVN Commit' },
  gitcommited: { zh: '提交代码', en: 'Git Commit' },
  login: { zh: '登录', en: 'Login' },
  logout: { zh: '退出', en: 'Logout' },
};

const BUG_SEVERITY_MAP: Record<number, EnumEntry> = {
  1: { zh: 'S1 致命', en: 'S1 Critical' },
  2: { zh: 'S2 严重', en: 'S2 Major' },
  3: { zh: 'S3 一般', en: 'S3 Normal' },
  4: { zh: 'S4 轻微', en: 'S4 Minor' },
};

const PRIORITY_MAP: Record<number, EnumEntry> = {
  1: { zh: 'P1 紧急', en: 'P1 Urgent' },
  2: { zh: 'P2 高', en: 'P2 High' },
  3: { zh: 'P3 中', en: 'P3 Normal' },
  4: { zh: 'P4 低', en: 'P4 Low' },
};

const TODO_TYPE_KEYS = ['custom', 'task', 'bug', 'story'] as const;

const TODO_TYPE_MAP: Record<string, EnumEntry> = {
  custom: { zh: '自定义', en: 'Custom' },
  task: { zh: '关联任务', en: 'Task' },
  bug: { zh: '关联 Bug', en: 'Bug' },
  story: { zh: '关联需求', en: 'Story' },
};

const USER_ROLE_MAP: Record<string, EnumEntry> = {
  dev: { zh: '研发', en: 'Developer' },
  qa: { zh: '测试', en: 'QA' },
  pm: { zh: '项目经理', en: 'Project Manager' },
  po: { zh: '产品经理', en: 'Product Owner' },
  td: { zh: '研发主管', en: 'R&D Manager' },
  pd: { zh: '产品主管', en: 'Product Director' },
  qd: { zh: '测试主管', en: 'QA Manager' },
  top: { zh: '高层管理', en: 'Executive' },
  others: { zh: '其他', en: 'Others' },
};

const MCP_TOOLSET_MAP: Record<string, EnumEntry> = {
  my: { zh: '我的地盘', en: 'My' },
  products: { zh: '产品与需求', en: 'Products' },
  projects: { zh: '项目与执行', en: 'Projects' },
  tasks: { zh: '任务管理', en: 'Tasks' },
  bugs: { zh: 'Bug 跟踪', en: 'Bugs' },
  users: { zh: '用户与版本', en: 'Users' },
};

const MCP_ACCESS_MAP: Record<string, EnumEntry> = {
  read: { zh: '只读', en: 'Read' },
  write: { zh: '读写', en: 'Write' },
  full: { zh: '完全控制', en: 'Full' },
};

function isEnglish(locale?: string): boolean {
  return locale === 'en';
}

export function formatEnumLabel(
  map: Record<string, EnumEntry>,
  value?: string,
  locale?: string,
  fallback = '-',
): string {
  const raw = (value || '').trim();
  if (!raw) return fallback;
  const entry = map[raw.toLowerCase()];
  if (!entry) return raw;
  return isEnglish(locale) ? entry.en : entry.zh;
}

export function buildEnumOptions(
  keys: readonly string[],
  map: Record<string, EnumEntry>,
  locale?: string,
): Array<{ value: string; label: string }> {
  return keys.map((value) => ({
    value,
    label: formatEnumLabel(map, value, locale, value),
  }));
}

export function formatTaskType(value?: string, locale?: string): string {
  return formatEnumLabel(TASK_TYPE_MAP, value, locale);
}

export function getTaskTypeOptions(locale?: string): Array<{ value: string; label: string }> {
  return buildEnumOptions(TASK_TYPE_KEYS, TASK_TYPE_MAP, locale);
}

export function formatStoryCategory(value?: string, locale?: string): string {
  return formatEnumLabel(STORY_CATEGORY_MAP, value, locale);
}

export function getStoryCategoryOptions(locale?: string): Array<{ value: string; label: string }> {
  return buildEnumOptions(STORY_CATEGORY_KEYS, STORY_CATEGORY_MAP, locale);
}

export function formatStoryStage(value?: string, locale?: string): string {
  return formatEnumLabel(STORY_STAGE_MAP, value, locale);
}

export function getStoryReviewResultOptions(locale?: string): Array<{ value: string; label: string }> {
  return buildEnumOptions(STORY_REVIEW_RESULT_KEYS, STORY_REVIEW_RESULT_MAP, locale);
}

export function formatBugType(value?: string, locale?: string): string {
  return formatEnumLabel(BUG_TYPE_MAP, value, locale);
}

export function getBugTypeOptions(locale?: string): Array<{ value: string; label: string }> {
  return buildEnumOptions(BUG_TYPE_KEYS, BUG_TYPE_MAP, locale);
}

export function formatBugResolution(value?: string, locale?: string): string {
  return formatEnumLabel(BUG_RESOLUTION_MAP, value, locale);
}

export function getBugResolutionOptions(locale?: string): Array<{ value: string; label: string }> {
  return buildEnumOptions(BUG_RESOLUTION_KEYS, BUG_RESOLUTION_MAP, locale);
}

export function formatStatusLabel(value?: string, locale?: string): string {
  return formatEnumLabel(STATUS_LABEL_MAP, value, locale);
}

const TASK_STATUS_KEYS = ['wait', 'doing', 'done', 'pause', 'cancel', 'closed'] as const;

export function getTaskStatusOptions(locale?: string): Array<{ value: string; label: string }> {
  return buildEnumOptions(TASK_STATUS_KEYS, STATUS_LABEL_MAP, locale);
}

export function getStatusFilterOptions(
  keys: readonly string[],
  allLabel: string,
  locale?: string,
): Array<{ value: string; label: string }> {
  return [
    { value: 'all', label: allLabel },
    ...buildEnumOptions(keys, STATUS_LABEL_MAP, locale),
  ];
}

export function formatProjectModel(value?: string, locale?: string): string {
  return formatEnumLabel(PROJECT_MODEL_MAP, value, locale);
}

export function formatActionLabel(value?: string, locale?: string): string {
  return formatEnumLabel(ACTION_LABEL_MAP, value, locale);
}

export function formatBuildLabel(value?: string, locale?: string): string {
  const raw = (value || '').trim();
  if (!raw) return '-';
  if (raw.toLowerCase() === 'trunk') {
    return isEnglish(locale) ? 'Trunk (trunk)' : '主干 (trunk)';
  }
  return raw;
}

export function getBugSeverityOptions(
  locale?: string,
  includeAllLabel?: string,
): Array<{ value: number; label: string }> {
  const list = [1, 2, 3, 4].map((value) => ({
    value,
    label: isEnglish(locale) ? BUG_SEVERITY_MAP[value].en : BUG_SEVERITY_MAP[value].zh,
  }));
  if (includeAllLabel) {
    return [{ value: 0, label: includeAllLabel }, ...list];
  }
  return list;
}

export function getPriorityOptions(locale?: string): Array<{ value: number; label: string }> {
  return [1, 2, 3, 4].map((value) => ({
    value,
    label: isEnglish(locale) ? PRIORITY_MAP[value].en : PRIORITY_MAP[value].zh,
  }));
}

export function formatTodoType(value?: string, locale?: string): string {
  return formatEnumLabel(TODO_TYPE_MAP, value, locale);
}

export function getTodoTypeOptions(locale?: string): Array<{ value: string; label: string }> {
  return buildEnumOptions(TODO_TYPE_KEYS, TODO_TYPE_MAP, locale);
}

export function formatUserRole(value?: string, locale?: string): string {
  return formatEnumLabel(USER_ROLE_MAP, value, locale);
}

export function formatMcpToolset(value?: string, locale?: string): string {
  return formatEnumLabel(MCP_TOOLSET_MAP, value, locale);
}

export function formatMcpAccess(value?: string, locale?: string): string {
  return formatEnumLabel(MCP_ACCESS_MAP, value, locale);
}

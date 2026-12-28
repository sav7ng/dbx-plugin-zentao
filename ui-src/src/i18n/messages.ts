export type LocaleKey = 'zh-CN' | 'en';

export interface Messages {
  appName: string;
  appSubtitle: string;
  groupOverview: string;
  groupWorkflow: string;
  groupSystem: string;
  navMy: string;
  navDynamics: string;
  navMessages: string;
  navStories: string;
  navProjects: string;
  navTasks: string;
  navBugs: string;
  navMcp: string;
  readOnly: string;
  writeUnlocked: string;
  switchWritable: string;
  switchReadOnly: string;
  unlockTitle: string;
  unlockContent: string;
  unlockConfirm: string;
  unlockCancel: string;
  writeBanner: string;
  refresh: string;
  relogin: string;
  noConnection: string;
  noConnectionHint: string;
  pageApiDegradedTitle: string;
  pageApiDegradedDesc: string;
  create: string;
  edit: string;
  delete: string;
  confirmDelete: string;
  search: string;
  all: string;
  actions: string;
  save: string;
  cancel: string;
  close: string;
  submit: string;
  comment: string;
  history: string;
  efforts: string;
  noData: string;
  status: string;
  priority: string;
  severity: string;
  assignee: string;
  title: string;
  type: string;
  deadline: string;
  estimate: string;
  consumed: string;
  left: string;
  product: string;
  project: string;
  execution: string;
  start: string;
  pause: string;
  restart: string;
  finish: string;
  activate: string;
  assign: string;
  resolve: string;
  confirm: string;
  review: string;
  recordWorkhour: string;
}

const zhCN: Messages = {
  appName: '禅道控制台',
  appSubtitle: 'ZenTao 20.4 · DBX',
  groupOverview: '概览',
  groupWorkflow: '研发主流程',
  groupSystem: '系统与集成',
  navMy: '我的地盘',
  navDynamics: '我的动态',
  navMessages: '消息中心',
  navStories: '产品与需求',
  navProjects: '项目与执行',
  navTasks: '任务管理',
  navBugs: 'Bug 跟踪',
  navMcp: '连接与 MCP',
  readOnly: '只读保护中',
  writeUnlocked: '编辑已解锁',
  switchWritable: '可写',
  switchReadOnly: '只读',
  unlockTitle: '解除只读保护？',
  unlockContent: '开启编辑模式后，可以创建、编辑、流转待办/需求/任务/Bug、登记工时及删除记录。所有操作会实时写入当前禅道实例。',
  unlockConfirm: '确认开启编辑模式',
  unlockCancel: '保持只读',
  writeBanner: '当前已解除只读保护：所有新增、修改、状态流转、工时登记与删除操作都会实时生效于当前禅道实例。',
  refresh: '刷新',
  relogin: '重新登录',
  noConnection: '尚未绑定禅道连接',
  noConnectionHint: '请在 DBX 左侧连接树中打开一个禅道连接，即可进入工作台。',
  pageApiDegradedTitle: '内置页面 JSON 通道当前不可用（已优雅降级为 REST v1 模式）',
  pageApiDegradedDesc: '产品、需求、项目、执行、任务与 Bug 的基础 CRUD 仍可用；待办、我的地盘与状态流转/工时登记需要内置页面会话。请检查账号密码或在连接设置中填入浏览器 Cookie。',
  create: '新建',
  edit: '编辑',
  delete: '删除',
  confirmDelete: '确认永久删除该记录？此操作不可撤销。',
  search: '搜索关键字或 ID',
  all: '全部',
  actions: '操作',
  save: '保存',
  cancel: '取消',
  close: '关闭',
  submit: '提交',
  comment: '备注',
  history: '操作历史',
  efforts: '工时明细',
  noData: '暂无数据',
  status: '状态',
  priority: '优先级',
  severity: '严重程度',
  assignee: '指派给',
  title: '标题',
  type: '类型',
  deadline: '截止日期',
  estimate: '预计(h)',
  consumed: '消耗(h)',
  left: '剩余(h)',
  product: '产品',
  project: '项目',
  execution: '执行/迭代',
  start: '开始',
  pause: '暂停',
  restart: '继续',
  finish: '完成',
  activate: '激活',
  assign: '指派',
  resolve: '解决',
  confirm: '确认',
  review: '评审',
  recordWorkhour: '登记工时',
};

const en: Messages = {
  appName: 'ZenTao Console',
  appSubtitle: 'ZenTao 20.4 · DBX',
  groupOverview: 'Overview',
  groupWorkflow: 'Workflow',
  groupSystem: 'System',
  navMy: 'My Dashboard',
  navDynamics: 'My Dynamics',
  navMessages: 'Messages',
  navStories: 'Products & Stories',
  navProjects: 'Projects & Executions',
  navTasks: 'Tasks',
  navBugs: 'Bugs',
  navMcp: 'Connection & MCP',
  readOnly: 'Read-only',
  writeUnlocked: 'Write enabled',
  switchWritable: 'Write',
  switchReadOnly: 'RO',
  unlockTitle: 'Unlock write mode?',
  unlockContent: 'Enabling write mode allows creating, editing, transitioning todos/stories/tasks/bugs, logging workhours, and deleting records directly on the connected ZenTao instance.',
  unlockConfirm: 'Enable Write Mode',
  unlockCancel: 'Stay Read-only',
  writeBanner: 'Write mode is active: all mutations, transitions, workhour entries, and deletions apply immediately to the connected ZenTao instance.',
  refresh: 'Refresh',
  relogin: 'Re-login',
  noConnection: 'No ZenTao connection bound',
  noConnectionHint: 'Open a saved ZenTao connection from the DBX sidebar to launch the console.',
  pageApiDegradedTitle: 'Built-in JSON channel unavailable (degraded to REST v1 mode)',
  pageApiDegradedDesc: 'Core CRUD for products, stories, projects, executions, tasks, and bugs remains available. Todos, My Dashboard, transitions, and workhours require a built-in page session.',
  create: 'New',
  edit: 'Edit',
  delete: 'Delete',
  confirmDelete: 'Permanently delete this record? This cannot be undone.',
  search: 'Search keyword or ID',
  all: 'All',
  actions: 'Actions',
  save: 'Save',
  cancel: 'Cancel',
  close: 'Close',
  submit: 'Submit',
  comment: 'Comment',
  history: 'History',
  efforts: 'Workhours',
  noData: 'No data',
  status: 'Status',
  priority: 'Priority',
  severity: 'Severity',
  assignee: 'Assignee',
  title: 'Title',
  type: 'Type',
  deadline: 'Deadline',
  estimate: 'Est(h)',
  consumed: 'Used(h)',
  left: 'Left(h)',
  product: 'Product',
  project: 'Project',
  execution: 'Execution',
  start: 'Start',
  pause: 'Pause',
  restart: 'Resume',
  finish: 'Finish',
  activate: 'Activate',
  assign: 'Assign',
  resolve: 'Resolve',
  confirm: 'Confirm',
  review: 'Review',
  recordWorkhour: 'Log Workhour',
};

export function normalizeLocale(raw?: string): LocaleKey {
  if (raw && raw.toLowerCase().startsWith('en')) {
    return 'en';
  }
  return 'zh-CN';
}

export function getMessages(locale: LocaleKey): Messages {
  return locale === 'en' ? en : zhCN;
}

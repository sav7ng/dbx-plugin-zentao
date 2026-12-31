export interface UserProfile {
  id: number;
  account: string;
  realname: string;
  role?: string;
  dept?: number;
  email?: string;
  admin?: boolean;
  view?: Record<string, string>;
}

export interface UserSummary {
  id: number;
  account: string;
  realname: string;
  role?: string;
  dept?: number;
  email?: string;
}

export interface ChannelStatus {
  baseUrl: string;
  restApiAvailable: boolean;
  restApiError?: string;
  pageApiAvailable: boolean;
  pageApiError?: string;
  profile?: UserProfile;
}

export interface Product {
  id: number;
  name: string;
  code: string;
  status: string;
  type?: string;
  desc?: string;
  po?: string;
  qd?: string;
  rd?: string;
  activeStories?: number;
  activeBugs?: number;
}

export interface ActionRecord {
  id: number;
  actor: string;
  action: string;
  date: string;
  comment?: string;
}

export interface EffortRecord {
  id: number;
  date: string;
  consumed: number;
  left: number;
  work?: string;
  account?: string;
}

export interface Story {
  id: number;
  product: number;
  module?: number;
  plan?: string;
  title: string;
  spec?: string;
  verify?: string;
  status: string;
  stage?: string;
  category?: string;
  pri: number;
  estimate: number;
  source?: string;
  sourceNote?: string;
  keywords?: string;
  version?: number;
  openedBy?: string;
  openedDate?: string;
  assignedTo?: string;
  assignedName?: string;
  actions?: ActionRecord[];
}

export interface Project {
  id: number;
  name: string;
  code: string;
  model?: string;
  status: string;
  begin?: string;
  end?: string;
  pm?: string;
  desc?: string;
  progress?: number;
  totalEstimate?: number;
  totalConsumed?: number;
  totalLeft?: number;
}

export interface Execution {
  id: number;
  project: number;
  name: string;
  code?: string;
  type?: string;
  status: string;
  begin?: string;
  end?: string;
  days?: number;
  pm?: string;
  desc?: string;
  totalEstimate?: number;
  totalConsumed?: number;
  totalLeft?: number;
  progress?: number;
}

export interface Build {
  id: number;
  project?: number;
  execution?: number;
  product?: number;
  name: string;
  builder?: string;
  date?: string;
}

export interface Task {
  id: number;
  project?: number;
  execution: number;
  module?: number;
  story?: number;
  fromBug?: number;
  parent?: number;
  name: string;
  type: string;
  status: string;
  pri: number;
  estimate: number;
  consumed: number;
  left: number;
  deadline?: string;
  estStarted?: string;
  realStarted?: string;
  desc?: string;
  keywords?: string;
  mailto?: string[];
  mode?: string;
  progress?: number;
  openedBy?: string;
  openedDate?: string;
  assignedTo?: string;
  assignedName?: string;
  finishedBy?: string;
  finishedDate?: string;
  closedBy?: string;
  closedDate?: string;
  efforts?: EffortRecord[];
  actions?: ActionRecord[];
}

export interface Bug {
  id: number;
  product: number;
  project?: number;
  execution?: number;
  module?: number;
  story?: number;
  task?: number;
  title: string;
  severity: number;
  pri: number;
  type: string;
  status: string;
  confirmed?: boolean;
  os?: string;
  browser?: string;
  steps?: string;
  keywords?: string;
  deadline?: string;
  openedBuild?: string;
  resolvedBuild?: string;
  resolution?: string;
  openedBy?: string;
  openedDate?: string;
  assignedTo?: string;
  assignedName?: string;
  resolvedBy?: string;
  resolvedDate?: string;
  closedBy?: string;
  closedDate?: string;
  actions?: ActionRecord[];
}

export interface Todo {
  id: number;
  account?: string;
  date?: string;
  begin?: string;
  end?: string;
  type?: string;
  pri: number;
  name: string;
  desc?: string;
  status: string;
  private?: boolean;
  assignedTo?: string;
  assignedName?: string;
  idvalue?: number;
}

export interface PagedResult<T> {
  items: T[];
  total: number;
  page: number;
  limit: number;
}

export interface MyDashboardData {
  profile?: UserProfile;
  todoWaitCount: number;
  todoDoingCount: number;
  taskCount: number;
  bugCount: number;
  storyCount: number;
  todos: Todo[];
  assignedTasks: Task[];
  assignedBugs: Bug[];
  assignedStories: Story[];
  pageApiAvailable: boolean;
  pageApiError?: string;
}

export interface DynamicItem {
  id: number;
  objectType: string;
  objectID: number;
  product?: string;
  project?: number;
  execution?: number;
  actor: string;
  actorName: string;
  action: string;
  actionLabel?: string;
  objectLabel?: string;
  objectName?: string;
  objectLink?: string;
  date?: string;
  originalDate?: string;
  time?: string;
  comment?: string;
  extra?: string;
  major: boolean;
}

export interface DynamicDateGroup {
  date: string;
  items: DynamicItem[];
}

export interface MyDynamicsResult {
  type: string;
  recTotal: number;
  total: number;
  groups: DynamicDateGroup[];
}

export interface MessageItem {
  id: number;
  subject?: string;
  content: string;
  prefixText?: string;
  linkText?: string;
  objectType?: string;
  objectID?: number;
  actionID?: number;
  createdBy?: string;
  createdByName?: string;
  createdDate?: string;
  showTime?: string;
  status?: string;
  read: boolean;
}

export interface MessageDateGroup {
  date: string;
  items: MessageItem[];
}

export interface MessageListResult {
  active: 'unread' | 'all';
  unreadCount: number;
  allCount: number;
  total: number;
  groups: MessageDateGroup[];
}

export interface MessageUnreadCount {
  unreadCount: number;
  showCount: number;
}

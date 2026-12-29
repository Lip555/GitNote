/** 项目卡片的统一数据模型（与 PRD §6 xgit_projects 对齐） */
export interface RepoItem {
  id: number;
  full_name: string;
  /** 一句话简介：快照为编辑撰写中文，API 来源为仓库描述原文 */
  desc: string;
  html_url: string;
  topics: string[];
  stars: number;
  language: string;
  license: string;
  pushed_at: string;
  /** 仓库创建时间（新锐榜按「星数 ÷ 项目年龄」排序时要） */
  created_at?: string;
  cover_url: string;
  source: 'snapshot' | 'github';
}

/** 发现流筛选条件（F1） */
export interface FeedFilters {
  language: string;
  topic: string;
  /** 0 = 不限 */
  updatedDays: number;
  minStars: number;
  license: string;
}

/** F3 详情页信号 */
export interface RepoDetail {
  full_name: string;
  description: string | null;
  html_url: string;
  stars: number;
  forks: number;
  open_issues: number;
  language: string | null;
  license: string;
  pushed_at: string;
  default_branch: string;
  has_release: boolean;
  homepage: string;
}

/** 列表中复用的项目快照（从卡片写入，避免详情页二次请求） */
export interface ProjectRef {
  project_id: number;
  full_name: string;
  html_url: string;
  desc: string;
  language: string;
  stars: number;
}

export type TryStatus = 'pending' | 'trying' | 'done' | 'abandoned';
export type Priority = 'week' | 'later' | 'maybe';

/** xgit_trylist（F6） */
export interface TrylistEntry extends ProjectRef {
  id: string;
  priority: Priority;
  remark: string;
  status: TryStatus;
  added_at: number;
  updated_at: number;
  abandon_reason?: string;
}

/** F7 试用记录模板 */
export type Worked = 'yes' | 'partial' | 'no';
export type Verdict = 'useful' | 'case' | 'not';

export interface TryLog {
  id: string;
  trylist_id: string;
  project: ProjectRef;
  install_method: string;
  worked: Worked;
  blocker: string;
  minutes: number | null;
  verdict: Verdict;
  comment: string;
  rating: number;
  created_at: number;
}

/** xgit_collections（F5） */
export interface Collection extends ProjectRef {
  id: string;
  added_at: number;
  note: string;
}

/** xgit_blocks（F5） */
export interface Block {
  project_id: number;
  full_name: string;
  blocked_at: number;
}

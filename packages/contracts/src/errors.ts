export const systemErrors = {
  90001: { status: 400, message: "参数校验失败" },
  90002: { status: 409, message: "数据已被他人修改，请刷新" },
  90003: { status: 409, message: "重复提交" },
  90004: { status: 404, message: "数据不存在或无权查看" },
  90005: { status: 429, message: "请求过于频繁" },
  90006: { status: 413, message: "请求体过大" },
  90500: { status: 500, message: "系统错误" },
} as const;

export type SystemErrorCode = keyof typeof systemErrors;

export const authErrors = {
  10001: { status: 401, message: "账号或密码错误" },
  10002: { status: 401, message: "需要图形验证码 / 验证码错误" },
  10003: { status: 401, message: "账号已锁定，请稍后再试" },
  10004: { status: 401, message: "账号已停用" },
  10005: { status: 401, message: "登录已过期，请重新登录" },
  10006: { status: 400, message: "新密码不符合要求" },
  10007: { status: 400, message: "邮箱验证码错误或已过期" },
  10008: { status: 429, message: "验证码发送过于频繁" },
  10010: { status: 400, message: "绑定信息不正确" },
  10011: { status: 409, message: "该孩子已绑定满 4 位家长" },
  10012: { status: 409, message: "你已绑定该孩子" },
  10013: { status: 429, message: "绑定尝试过于频繁，请稍后再试" },
} as const;

export const identityErrors = {
  11001: { status: 404, message: "身份不存在或不属于当前账号" },
  11002: { status: 403, message: "身份已停用" },
  11003: { status: 403, message: "组织已停用" },
  11004: { status: 403, message: "该身份暂不支持登录后台" },
  11005: { status: 401, message: "已在其他页面切换身份，请刷新" },
} as const;

export const permissionErrors = {
  11101: { status: 403, message: "缺少权限" },
  11102: { status: 403, message: "分配的角色超出你的权限" },
  11103: { status: 403, message: "不能修改自己的角色" },
  11104: { status: 409, message: "组织至少保留一名管理员" },
  11105: { status: 403, message: "内置角色不可修改" },
  11106: { status: 409, message: "角色正在使用，不能删除" },
} as const;

export const organizationErrors = {
  12001: { status: 409, message: "部门名称在同级已存在" },
  12002: { status: 409, message: "部门下还有成员或子部门，不能删除" },
  12003: { status: 409, message: "不能把部门移到自己或自己的下级" },
  12004: { status: 422, message: "负责范围超出本组织可见范围" },
  12005: { status: 409, message: "学校标识码已存在" },
  12006: { status: 422, message: "学段与年限配置不合法" },
  12007: { status: 403, message: "预置部门不可删除" },
} as const;

export const classErrors = {
  20101: { status: 409, message: "班级已存在" },
  20106: { status: 409, message: "学院下仍有专业，或专业下仍有班级" },
  20102: { status: 409, message: "班级下仍有在读学生，不能删除" },
  20104: { status: 400, message: "学生不在本校或不在读" },
} as const;

export const teacherErrors = {
  20105: { status: 409, message: "教师账号已存在，请确认追加本校教师身份" },
} as const;

export const studentErrors = {
  20103: { status: 409, message: "学号或证件号在本校已存在" },
} as const;

export const transferErrors = {
  20201: { status: 409, message: "该学生在其他学校在读，需发起转学" },
  20202: { status: 409, message: "转学申请已存在" },
  20203: { status: 409, message: "转学申请已处理" },
  20204: { status: 409, message: "该学生不在其他学校在读，无需发起转学" },
} as const;

/** 毕业升学转入与普通转学同号段：已处理 20203、学号冲突 20103 复用，不另设码。 */
export const promotionTransferErrors = {
  20205: { status: 409, message: "该毕业生的升学转入已存在" },
  20206: { status: 409, message: "升学转入已被目标学校确认，无法操作" },
} as const;

export const sportTaskErrors = {
  20501: { status: 409, message: "任务已截止，不能再提交" },
  20502: { status: 409, message: "任务已关闭，不能再提交" },
  20503: { status: 400, message: "今天已完成打卡，如需修改请联系教师" },
  20504: { status: 400, message: "任务不属于你任教的班级或不可见" },
} as const;

export const scoreErrors = {
  20601: { status: 400, message: "该项目还没有评分标准，暂时无法算分" },
  20602: { status: 409, message: "该学生本学年已录入同项目成绩" },
  20603: { status: 400, message: "成绩不属于你任教的班级或不可见" },
  20604: { status: 409, message: "成绩已发布，如需修改请先撤回发布" },
} as const;

/** 智能跳绳（spec 20 第 5 节，T-230 落地）。 */
export const ropeErrors = {
  20701: {
    status: 409,
    message: "该跳绳正在被其他学生使用，请先解绑或更换设备",
  },
  20702: { status: 409, message: "跳绳正在计时中，当前不能解绑或换人" },
  20703: { status: 400, message: "跳绳处于离线或故障报修状态，不可领用" },
  20704: { status: 409, message: "场次当前状态不允许执行该控场操作" },
  20705: {
    status: 400,
    message: "投屏码或 PK 邀请码无效或已过期，请刷新后重试",
  },
  20706: { status: 409, message: "该场次成绩已转存过体测草稿，请勿重复操作" },
  20707: { status: 400, message: "该场次不属于你任教的班级或不可见" },
  20708: { status: 409, message: "PK 房间人数已满或已开赛，不能再加入" },
} as const;

export const importErrors = {
  20301: { status: 409, message: "已超过批次可撤销时间" },
  20302: { status: 409, message: "该批次已撤销或正在撤销" },
} as const;

export const todoErrors = {
  20401: { status: 409, message: "待办已被其他人处理" },
  20402: { status: 409, message: "待办已过期，不能处理" },
} as const;

export const academicErrors = {
  20001: { status: 409, message: "学年已存在" },
  20002: { status: 409, message: "学年已关闭，不能修改" },
  20003: { status: 409, message: "本校学年切换正在执行" },
  20004: { status: 409, message: "已超过可撤回时间" },
  20005: { status: 409, message: "新学年已有不能回退的数据，无法撤回" },
} as const;

export const numberErrors = {
  30001: { status: 409, message: "编号流水已用尽，请增加流水号位数" },
  30002: { status: 409, message: "编号前缀已被其他规则使用" },
  30003: { status: 503, message: "系统时间早于编号年度，请联系管理员检查" },
} as const;

export const dictErrors = {
  30010: { status: 403, message: "系统内置字典选项只读" },
  30011: { status: 403, message: "该字典不允许新增自定义选项" },
  30012: { status: 409, message: "选项已被使用，只能停用，不能删除" },
  30013: { status: 409, message: "该字典下已存在同名选项" },
  30014: { status: 409, message: "字典选项已停用，不能用于新业务" },
} as const;

export const taskErrors = {
  30020: { status: 409, message: "当前任务状态不允许此操作" },
  30021: { status: 409, message: "此任务开始执行后不允许取消" },
} as const;

export const subscriptionErrors = {
  13001: { status: 403, message: "学校未开通该应用或已到期" },
  13002: { status: 403, message: "学校服务处于宽限期，仅可查看与导出" },
  13003: { status: 403, message: "学校服务已停用" },
  13004: { status: 403, message: "不能审核自己提交的申请" },
  13005: { status: 409, message: "销毁前缺少已确认的全量导出交付" },
  13006: { status: 409, message: "学校库当前状态不允许此操作" },
  13007: { status: 403, message: "该功能已关闭" },
} as const;

export const apiErrors = {
  ...subscriptionErrors,
  ...taskErrors,
  ...systemErrors,
  ...authErrors,
  ...identityErrors,
  ...permissionErrors,
  ...organizationErrors,
  ...academicErrors,
  ...classErrors,
  ...teacherErrors,
  ...studentErrors,
  ...transferErrors,
  ...promotionTransferErrors,
  ...importErrors,
  ...todoErrors,
  ...sportTaskErrors,
  ...scoreErrors,
  ...ropeErrors,
  ...numberErrors,
  ...dictErrors,
  12008: { status: 409, message: "账号信息已存在，请使用追加身份" },
  12009: { status: 409, message: "该账号已拥有此组织身份" },
} as const;
export type ApiErrorCode = keyof typeof apiErrors;

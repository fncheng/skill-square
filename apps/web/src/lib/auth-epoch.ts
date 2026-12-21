// 会话切换后，旧请求及旧会话查询结果不能推翻新的认证状态。
let epoch = 0;
export const getAuthEpoch = () => epoch;
export const advanceAuthEpoch = () => ++epoch;

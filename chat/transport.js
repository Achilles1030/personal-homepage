// 无框架的请求层；浏览器和 Node 测试共用。
(function () {
  const messages = {
    SERVICE_UNAVAILABLE: '聊天服务尚未启用，请稍后再来。',
    RATE_LIMITED: '提问有点频繁，请稍后再试。',
    DAILY_LIMIT: '最近 24 小时的聊天额度已用完，请稍后再来。',
    UPSTREAM_BUSY: '数字分身暂时繁忙，请稍后再试。',
    UPSTREAM_TIMEOUT: '回答等待超时，请稍后重试。',
    INVALID_REQUEST: '问题应为 1–500 个字符，请检查后再发送。',
    ORIGIN_NOT_ALLOWED: '当前页面尚未获准连接聊天服务。',
  };
  async function requestAnswer({ apiUrl, question, history, signal, timeoutMs = 35000, fetchImpl = globalThis.fetch }) {
    if (!apiUrl) throw new Error(messages.SERVICE_UNAVAILABLE);
    const controller = new AbortController();
    let timedOut = false;
    const cancel = () => controller.abort();
    if (signal?.aborted) cancel();
    signal?.addEventListener('abort', cancel, { once: true });
    const timer = setTimeout(() => { timedOut = true; controller.abort(); }, timeoutMs);
    try {
      const response = await fetchImpl(apiUrl, {
        method: 'POST', credentials: 'omit', cache: 'no-store',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ question, history }), signal: controller.signal,
      });
      const data = await response.json().catch(() => ({}));
      if (!response.ok) {
        const error = new Error(messages[data.code] || (response.status === 429 ? messages.RATE_LIMITED : messages.UPSTREAM_BUSY));
        error.retryAfter = Number(response.headers.get('Retry-After')) || 0;
        throw error;
      }
      if (typeof data.answer !== 'string' || !data.answer.trim()) throw new Error(messages.UPSTREAM_BUSY);
      return data.answer;
    } catch (error) {
      if (timedOut) throw new Error(messages.UPSTREAM_TIMEOUT);
      if (signal?.aborted) throw error;
      if (error instanceof TypeError) throw new Error('网络连接失败，请检查网络后重试。');
      throw error;
    } finally {
      clearTimeout(timer);
      signal?.removeEventListener('abort', cancel);
    }
  }
  globalThis.TwinTransport = Object.freeze({ requestAnswer });
})();

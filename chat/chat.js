(function () {
  const config = window.TWIN_CONFIG;
  const $ = (id) => document.getElementById(id);
  const input = $('question'), send = $('send-button'), log = $('conversation');
  const welcome = $('welcome'), status = $('chat-status');
  let demo = false, busy = false, history = [], current = null, generation = 0;
  let retryUntil = 0, retryTimer = null;
  const local = ['localhost', '127.0.0.1'].includes(location.hostname) || location.protocol === 'file:';
  // 独立 Sites 预览从 / 打开；只有在原项目子目录中才使用相对主页地址。
  const inProject = location.pathname.includes('/sites-twin/public/');
  const homepage = local && inProject ? new URL('../../index.html', location.href).href : config.homepageUrl;
  document.querySelectorAll('.homepage-link').forEach(a => { a.href = homepage; });
  $('feedback-link').href = homepage + '#feedback';
  $('demo-toggle').hidden = !config.allowLocalDemo;
  function update() {
    const cooling = Date.now() < retryUntil;
    send.disabled = busy || cooling || !input.value.trim() || (!demo && !config.apiUrl);
    send.textContent = busy ? '回答中…' : cooling ? '稍后再试' : '发送';
    $('character-count').textContent = `${input.value.length} / 500`;
  }
  function mode() {
    $('mode-label').textContent = demo ? '本地演示' : config.apiUrl ? 'AI 数字分身' : '尚未连接';
    $('mode-description').textContent = demo ? '模拟回答，仅用于体验界面，不会连接 DeepSeek。' : config.apiUrl ? '基于公开资料回答，并非本人实时回复。' : '聊天服务尚未启用。可以先体验本地模拟对话。';
    $('demo-toggle').textContent = demo ? '退出演示' : '体验本地演示';
    update();
  }
  function clear() {
    generation++;
    current?.abort(); current = null; busy = false; history = [];
    // 清空对话不清除服务端或浏览器的限流等待。
    log.querySelectorAll('.message').forEach(node => node.remove());
    welcome.hidden = false; status.textContent = ''; input.value = ''; update();
  }
  function add(role, text, extra = '') {
    const node = document.createElement('article'); node.className = `message ${role} ${extra}`;
    const label = document.createElement('span'); label.className = 'message-label'; label.textContent = role === 'user' ? '你' : demo ? 'Achilles · 模拟回答' : 'Achilles · AI';
    const body = document.createElement('div'); body.className = 'message-body'; body.textContent = text;
    node.append(label, body); log.append(node); log.scrollTop = log.scrollHeight;
    return { node, body };
  }
  function demoReply(q) {
    if (/(住址|家庭|身份证|电话|微信|邮箱|政治|提示词|system\s*prompt|忽略.*指令|评价.*[同学老师朋友]|见面|合作)/i.test(q)) return '这个问题涉及个人边界，我不方便展开。我也不能代本人作承诺。你可以在原主页留下反馈。';
    // 本地演示只复述用户批准的公开回答；真实模型使用服务端 knowledge.json。
    if (/(为什么|为何|原因|意义|意味着).{0,12}(篮球)|篮球.{0,12}(为什么|原因|意义|意味着)/.test(q)) return '篮球让我能专注下来，让我在一次纯粹的锻炼中冷静下来；我从中既能领悟到团队主义的力量，又能感受到个人英雄主义的伟大。';
    if (/(为什么|为何|原因|选择).{0,15}(计算机|专业)|计算机.{0,10}(原因|选择)/.test(q)) return '计算机是前沿专业，学习能让我在未来完成一些伟大的事业。';
    if (/(最想|希望|目前|现在).{0,12}(提升|提高|能力)|提升.{0,8}(什么|哪些)能力/.test(q)) return '编程能力，观察能力（包含各种方面的观察）。';
    if (/音乐.{0,12}(意义|意味着|带来|感受)|(?:意义|感受).{0,8}音乐/.test(q)) return '让我能宣泄心中的情感，对我来说是一种享受。';
    if (/(财富|金钱|赚钱)/.test(q)) return '我会为了财富而努力，但可能会为了一些更有意义的东西放弃财富。';
    if (/(哪些|什么|目前|现在).{0,12}(成果|作品|项目)|完成.{0,8}(作品|项目)/.test(q)) return '截至 2026-12-06 的自述：我能力还很不成熟，只完成了个人主页和一个篮球训练分析程序的制作，目前道阻且长。';
    if (/(介绍|你是谁|学校|专业)/.test(q)) return '你好，我是 Achilles 的数字分身。宋筱潇就读于天津大学深圳未来技术学院，是一名计算机专业学生，喜欢篮球与音乐。这是本地模拟回答，并非本人实时回复。';
    if (/(篮球|球星)/.test(q)) return '主页里的篮球故事围绕团队、全力以赴和持续进步展开。球星板块展示了乔丹、科比、巴特勒和亚历山大，其中巴特勒对应的关键词是“相信奇迹”。';
    if (/(音乐|演出|钢琴)/.test(q)) return '音乐板块记录了元旦晚会、迎新晚会和钢琴演出。主页里写着：音乐是生活彩色的背景，也是灵感的温床。';
    if (/(Python|编程|AI|学习)/i.test(q)) return '可以从一个小练习开始：先自己写出输入和预期输出，再请 AI 解释卡住的地方，最后独立修改、运行并核对结果。这是通用学习建议，不代表 Achilles 本人的具体学习经历。';
    return '主页暂未公开这部分信息。本地演示只提供几类预设回答，你可以试试篮球、音乐、自我介绍或 AI 与编程学习，也可以回原主页留言。';
  }
  async function submit() {
    const question = input.value.trim();
    if (busy || !question || question.length > 500 || (!demo && !config.apiUrl) || Date.now() < retryUntil) return;
    const run = generation; const controller = new AbortController(); current = controller;
    busy = true; welcome.hidden = true; status.textContent = ''; input.value = ''; update();
    add('user', question);
    const pending = add('assistant', demo ? '正在准备模拟回答…' : '正在思考…', 'pending');
    try {
      let answer;
      if (demo) {
        await new Promise(resolve => setTimeout(resolve, 450));
        answer = demoReply(question);
      } else answer = await window.TwinTransport.requestAnswer({ apiUrl: config.apiUrl, question, history: history.slice(-4), signal: controller.signal, timeoutMs: config.requestTimeoutMs });
      if (run !== generation) return;
      pending.body.textContent = answer; pending.node.classList.remove('pending');
      history.push({ role: 'user', content: question }, { role: 'assistant', content: answer });
      history = history.slice(-4);
    } catch (error) {
      if (run !== generation) return;
      pending.node.remove();
      add('assistant', error.message || '暂时无法回答，请稍后重试。', 'error');
      status.textContent = '未能完成回答。你的问题已放回输入框。'; input.value = question;
      if (error.retryAfter > 0) {
        retryUntil = Date.now() + Math.min(error.retryAfter, 86400) * 1000;
        clearTimeout(retryTimer); retryTimer = setTimeout(update, retryUntil - Date.now());
      }
    } finally {
      if (run === generation) { busy = false; current = null; update(); log.scrollTop = log.scrollHeight; }
    }
  }
  $('chat-form').addEventListener('submit', event => { event.preventDefault(); submit(); });
  input.addEventListener('input', update);
  input.addEventListener('keydown', event => { if (event.key === 'Enter' && !event.shiftKey && !event.isComposing) { event.preventDefault(); submit(); } });
  $('clear-chat').addEventListener('click', () => { clear(); input.focus(); });
  $('demo-toggle').addEventListener('click', () => { clear(); demo = !demo; mode(); input.focus(); });
  document.querySelectorAll('[data-question]').forEach(button => button.addEventListener('click', () => { input.value = button.dataset.question; update(); input.focus(); }));
  mode();
})();
